// 작업과 기준 화면이 쓰는 개인 작업 조건(메모리·파일 용량) 계산. MacBook 구성 계산(experience.mjs)과 solver는 불러오지 않는다.
import { validWorkspace } from "./validation.mjs";
import { memoryComparison } from "../service/memory.mjs";
import { fileSize } from "../service/storage.mjs";
import { experienceSummary } from "../service/summary.mjs";
export const CONFIGURATION_VERSION = "simbly-configuration-1";
export const FILE_CATEGORIES = Object.freeze({
  documents: "문서",
  photos: "사진",
  video: "영상",
  games: "게임",
  development: "개발 프로젝트",
  other: "기타 파일",
});
/** @param {number} x */
export const round = (x) => Math.round(x * 100) / 100;
/** @param {unknown} x @param {string} label */
const amount = (x, label) => {
  if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1000000)
    throw Error(`${label}: 0–1,000,000GB 범위의 숫자를 입력하세요.`);
  return round(x);
};
/** @param {import("../service/types.d.ts").PreferenceInput} [input] */
export function preferences(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("작업 조건 형식을 확인하세요.");
  for (const [key, max] of /** @type {["purpose"|"reason", number][]} */ ([
    ["purpose", 120],
    ["reason", 600],
  ]))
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
  /** @type {Record<string,number>} */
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
/** @param {import("../service/types.d.ts").ServiceConfig} config @param {import("../service/types.d.ts").ServiceState} service */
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
    .map(([id, gb]) => ({ id: `user-${id}`, label: FILE_CATEGORIES[/** @type {keyof typeof FILE_CATEGORIES} */ (id)], gb }));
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
/** @param {import("../service/types.d.ts").ServiceConfig} config @param {import("../service/types.d.ts").ServiceState} service @param {{modelId?:string,picks:Record<string,string>}|null|undefined} selected */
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
