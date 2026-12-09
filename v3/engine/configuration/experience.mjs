// Capacity-only configuration: official product facts + user-defined illustrative demand.
// Existing DES, frame engine, evidence records and purchase gates are not modified.
import { validWorkspace } from "./validation.mjs";
import { memoryComparison } from "../service/memory.mjs";
import { storageUsage, fileSize, capacityUnits } from "../service/storage.mjs";
import { experienceSummary } from "../service/summary.mjs";
import { paretoMinimal } from "../solver.mjs";
import { makeMacModel, normalizeMacPicks } from "./catalog.mjs";
export const CONFIGURATION_VERSION = "simbly-configuration-1";
export const FILE_CATEGORIES = Object.freeze({
  documents: "문서",
  photos: "사진",
  video: "영상",
  games: "게임",
  development: "개발 프로젝트",
  other: "기타 파일",
});
const round = (x) => Math.round(x * 100) / 100;
const amount = (x, label) => {
  if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1000000)
    throw Error(`${label}: 0–1,000,000GB 범위의 숫자를 입력하세요.`);
  return round(x);
};
export function preferences(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("작업 조건 형식을 확인하세요.");
  for (const [key, max] of [
    ["purpose", 120],
    ["reason", 600],
  ])
    if (
      input[key] !== undefined &&
      (typeof input[key] !== "string" || input[key].length > max)
    )
      throw Error("목적과 선택 이유의 형식을 확인하세요.");
  const storage = input.storage ?? {};
  if (
    !storage ||
    typeof storage !== "object" ||
    Array.isArray(storage) ||
    (storage.customGb != null &&
      (typeof storage.customGb !== "object" ||
        Array.isArray(storage.customGb))) ||
    (storage.includeLibrary !== undefined &&
      typeof storage.includeLibrary !== "boolean")
  )
    throw Error("파일 조건 형식을 확인하세요.");
  const extras = {};
  for (const id of Object.keys(FILE_CATEGORIES))
    extras[id] = amount(storage.customGb?.[id] ?? 0, id);
  const scenarios = input.scenarios ?? [];
  if (
    !Array.isArray(scenarios) ||
    scenarios.length > 8 ||
    !scenarios.every(
      (s) => s && typeof s.label === "string" && validWorkspace(s.workspace),
    )
  )
    throw Error("작업 환경은 최대 8개까지 비교할 수 있습니다.");
  return {
    purpose:
      typeof input.purpose === "string" ? input.purpose.slice(0, 120) : "",
    reason: typeof input.reason === "string" ? input.reason.slice(0, 600) : "",
    memoryHeadroomGb: amount(input.memoryHeadroomGb ?? 0, "메모리 여유"),
    storageHeadroomGb: amount(input.storageHeadroomGb ?? 0, "저장 공간 여유"),
    storage: {
      reserveGb:
        storage.reserveGb == null
          ? null
          : amount(storage.reserveGb, "시스템 공간"),
      includeLibrary: storage.includeLibrary !== false,
      customGb: extras,
    },
    scenarios: structuredClone(scenarios),
  };
}
export function configurationDemand(config, service) {
  const p = preferences(service.configuration?.preferences);
  const workloads = [
    { label: "현재 작업", workspace: service.memory.workspace },
    ...p.scenarios,
  ];
  const memory = workloads.map((w) => {
    if (typeof w.label !== "string" || !w.workspace)
      throw Error("작업 환경을 확인하세요.");
    const c = memoryComparison(config, w.workspace, [1]);
    return { label: w.label, totalGb: c.totalGb, items: c.items };
  });
  const library = p.storage.includeLibrary ? [...service.storage.lib] : [];
  const extraFiles = Object.entries(p.storage.customGb)
    .filter(([, gb]) => gb > 0)
    .map(([id, gb]) => ({ id: `user-${id}`, label: FILE_CATEGORIES[id], gb }));
  const extended = {
    ...config,
    storage: {
      ...config.storage,
      systemReserveGb: p.storage.reserveGb ?? 0,
      files: [...config.storage.files, ...extraFiles],
    },
  };
  const lib = [...library, ...extraFiles.map((f) => f.id)];
  const filesGb = round(
    lib.reduce((sum, id) => sum + fileSize(extended, id), 0),
  );
  return {
    preferences: p,
    memory,
    peakMemoryGb: Math.max(...memory.map((w) => w.totalGb)),
    filesGb,
    storageConfig: extended,
    library: lib,
    reserveGb: p.storage.reserveGb,
    storageDemandGb:
      p.storage.reserveGb === null
        ? null
        : round(filesGb + p.storage.reserveGb),
  };
}
export function evaluateConfiguration({
  config,
  service,
  catalog,
  template,
  selection,
}) {
  const entry = catalog.models.find((m) => m.id === selection?.modelId);
  if (!entry)
    return {
      status: "unknown",
      class: "Unknown",
      reason: "지원 목록에서 모델을 확인할 수 없습니다.",
      purchaseRecommendation: null,
      actualPerformance: {
        class: "Unknown",
        cpuSeconds: null,
        gpuFps: null,
        ssdSpeedMBps: null,
      },
    };
  const mac = makeMacModel(template, entry),
    picks = normalizeMacPicks(mac, selection.picks);
  const valid =
    mac.groups.every((g) =>
      g.options.some((o) => o.id === selection.picks?.[g.id]),
    ) && Object.entries(picks).every(([k, v]) => selection.picks?.[k] === v);
  if (!valid)
    return {
      status: "invalid",
      class: "Unknown",
      reason: "이 모델에서 지원하지 않는 옵션 조합입니다.",
      purchaseRecommendation: null,
    };
  const memoryGb = mac.groups[1].options.find((o) => o.id === picks.memory).gb,
    storageGb = mac.groups[2].options.find((o) => o.id === picks.storage).gb;
  const demand = configurationDemand(config, service),
    p = demand.preferences;
  const requiredMemoryGb = round(demand.peakMemoryGb + p.memoryHeadroomGb),
    knownStorageGb = round(demand.filesGb + (demand.reserveGb ?? 0)),
    requiredStorageGb = round(knownStorageGb + p.storageHeadroomGb);
  const memoryFits = requiredMemoryGb <= memoryGb;
  const storageStatus =
    requiredStorageGb > storageGb
      ? "insufficient"
      : demand.reserveGb === null
        ? "unknown"
        : "fits";
  const library = storageUsage(demand.storageConfig, demand.library, storageGb);
  return {
    status:
      !memoryFits || storageStatus === "insufficient"
        ? "insufficient"
        : storageStatus === "unknown"
          ? "unknown"
          : "capacity-only",
    class: "Illustrative",
    entry,
    picks,
    memoryGb,
    storageGb,
    demand,
    memory: {
      fits: demand.peakMemoryGb <= memoryGb,
      meetsGoal: memoryFits,
      overGb: round(Math.max(0, demand.peakMemoryGb - memoryGb)),
      usedGb: demand.peakMemoryGb,
      requiredGb: requiredMemoryGb,
      remainingGb: round(Math.max(0, memoryGb - demand.peakMemoryGb)),
      shortfallGb: round(Math.max(0, requiredMemoryGb - memoryGb)),
      workloads: demand.memory,
    },
    storage: {
      status: storageStatus,
      filesGb: demand.filesGb,
      reserveGb: demand.reserveGb,
      usedGb: knownStorageGb,
      requiredGb: demand.reserveGb === null ? null : requiredStorageGb,
      remainingGb: round(Math.max(0, storageGb - knownStorageGb)),
      shortfallGb: round(Math.max(0, requiredStorageGb - storageGb)),
      overGb: round(Math.max(0, knownStorageGb - storageGb)),
      lowerBoundOnly: demand.reserveGb === null,
      library,
      units: capacityUnits(demand.storageConfig, storageGb),
    },
    officialSource: entry.source,
    availability: {
      class: "Unknown",
      reason:
        "공식 기술 사양이며 현재 판매 여부와 지역별 판매 구성은 확인되지 않았습니다.",
    },
    actualPerformance: {
      class: "Unknown",
      cpuSeconds: null,
      gpuFps: null,
      ssdSpeedMBps: null,
      reason:
        "공식 코어 수·용량은 이 제품의 실제 작업 시간이나 FPS 근거가 아닙니다.",
    },
    purchaseRecommendation: null,
  };
}
export function findCapacityConfigurations(args) {
  const models = args.modelId
    ? args.catalog.models.filter((m) => m.id === args.modelId)
    : args.catalog.models;
  const rows = [];
  for (const entry of models) {
    const mac = makeMacModel(args.template, entry);
    for (const memory of mac.groups[1].options)
      for (const storage of mac.groups[2].options) {
        const picks = normalizeMacPicks(mac, {
          memory: memory.id,
          storage: storage.id,
        });
        rows.push(
          evaluateConfiguration({
            ...args,
            selection: { modelId: entry.id, picks },
          }),
        );
      }
  }
  const matches = rows.filter((r) => r.status === "capacity-only");
  const minimal = paretoMinimal(matches, ["memoryGb", "storageGb"]);
  return {
    mode: "capacity-only",
    matches,
    minimal,
    insufficientCount: rows.filter((r) => r.status === "insufficient").length,
    unknownCount: rows.filter((r) => r.status === "unknown").length,
    purchaseRecommendation: null,
    reason: matches.length
      ? "설정한 가상 용량 조건만 충족합니다. 실제 실행 성능과 구매 적합성은 미확인입니다."
      : "조건을 충족하는 용량 구성이 없거나 시스템 공간이 미설정입니다.",
  };
}
export function compareConfigurations(args, selections) {
  const rows = selections.map((selection) =>
    evaluateConfiguration({ ...args, selection }),
  );
  const keys = ["modelId", "chip", "memory", "storage"];
  const changed = Object.fromEntries(
    keys.map((key) => [
      key,
      new Set(
        selections.map((s) => (key === "modelId" ? s.modelId : s.picks?.[key])),
      ).size > 1,
    ]),
  );
  return {
    rows,
    changed,
    sameWorkload: true,
    actualSpeedComparable: false,
    purchaseRecommendation: null,
  };
}
export function personalSpecification(config, service, selected) {
  const demand = configurationDemand(config, service);
  return {
    schema: CONFIGURATION_VERSION,
    kind: "personal-performance-target",
    purpose: demand.preferences.purpose,
    reason: demand.preferences.reason,
    workloads: demand.memory,
    capacity: {
      memoryDemandGb: demand.peakMemoryGb,
      memoryHeadroomGb: demand.preferences.memoryHeadroomGb,
      filesGb: demand.filesGb,
      reserveGb: demand.reserveGb,
      storageHeadroomGb: demand.preferences.storageHeadroomGb,
    },
    preferences: experienceSummary(config, service.choices),
    officialSelection: selected
      ? { modelId: selected.modelId, picks: structuredClone(selected.picks) }
      : null,
    directMeasurements: [],
    unknown: [
      "선택한 MacBook의 실제 처리 시간",
      "선택한 MacBook의 실제 FPS와 입력 지연",
      "SSD의 실제 전송 속도",
      ...(demand.reserveGb === null
        ? ["운영체제·시스템이 차지할 저장 공간"]
        : []),
    ],
    purchaseRecommendation: null,
  };
}
