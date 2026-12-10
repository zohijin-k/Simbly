// Capacity-only configuration: official product facts + user-defined illustrative demand.
// Existing DES, frame engine, evidence records and purchase gates are not modified.
import { storageUsage, capacityUnits } from "../service/storage.mjs";
import { paretoMinimal } from "../shared/pareto.mjs";
import { makeMacModel, normalizeMacPicks } from "./catalog.mjs";
import { round, preferences, configurationDemand } from "./demand.mjs";
export {
  CONFIGURATION_VERSION,
  preferences,
  configurationDemand,
  personalSpecification,
} from "./demand.mjs";
/** @typedef {{modelId?:string,picks:import("./catalog.mjs").MacPicks}} Selection */
/** @typedef {{config:import("../service/types.d.ts").ServiceConfig,service:import("../service/types.d.ts").ServiceState,catalog:{models:import("./catalog.mjs").MacEntry[]},template:object}} ConfigurationInput */
/** @param {ConfigurationInput & {selection:Selection}} options */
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
  // normalizeMacPicks and valid above establish a supported capacity option.
  const memoryGb = /** @type {{gb:number}} */ (mac.groups[1].options.find((o) => o.id === picks.memory)).gb,
    storageGb = /** @type {{gb:number}} */ (mac.groups[2].options.find((o) => o.id === picks.storage)).gb;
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
/** @param {ConfigurationInput & {modelId?:string|null}} args */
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
  const matches = /** @type {(ReturnType<typeof evaluateConfiguration> & {memoryGb:number, storageGb:number})[]} */ (rows.filter((r) => r.status === "capacity-only"));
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
/** @param {ConfigurationInput} args @param {Selection[]} selections */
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
