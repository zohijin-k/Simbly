import { validWorkspace, validChoices } from "./validation.mjs";
import { normalizeExperienceChoices } from "../service/gpu.mjs";
import { SERVICE_ENGINE_VERSION } from "../service/config.mjs";
import { CONFIGURATION_VERSION, preferences } from "./demand.mjs";
/** @template T @param {T} x */
const clone = (x) => structuredClone(x);
/** @param {import("../service/types.d.ts").ServiceState} service @param {{id:string,createdAt:string,parentId?:string|null}} options */
export function makeConfigurationRecord(
  service,
  { id, createdAt, parentId = null },
) {
  if (!id || !Number.isFinite(Date.parse(createdAt)))
    throw Error("기록 식별자와 날짜가 필요합니다.");
  return {
    id,
    schema: CONFIGURATION_VERSION,
    createdAt,
    versions: {
      configuration: CONFIGURATION_VERSION,
      service: SERVICE_ENGINE_VERSION,
      catalog: "simbly-macbook-catalog-1",
    },
    parentId,
    status: "active",
    selection: {
      modelId: service.mac.modelId,
      picks: clone(service.mac.picks),
    },
    workload: {
      memory: clone(service.memory),
      storage: clone(service.storage),
      choices: clone(service.choices),
      preferences: preferences(service.configuration?.preferences),
    },
    notPurchaseRecommendation: true,
  };
}
/** @typedef {ReturnType<typeof makeConfigurationRecord>} ConfigurationRecord */
/** @typedef {Omit<ConfigurationRecord, "workload"> & {workload: Omit<ConfigurationRecord["workload"], "choices"> & {choices: import("../service/types.d.ts").StoredExperienceChoices}}} StoredConfigurationRecord */
/** @param {StoredConfigurationRecord} record @returns {ConfigurationRecord} */
export function validateConfigurationRecord(record) {
  if (
    record?.schema !== CONFIGURATION_VERSION ||
    typeof record.id !== "string" ||
    !record.id ||
    !Number.isFinite(Date.parse(record.createdAt)) ||
    !["active", "archived"].includes(record.status) ||
    !record.selection?.modelId ||
    !record.selection.picks ||
    !validWorkspace(record.workload?.memory?.workspace) ||
    !validChoices(record.workload?.choices) ||
    !Array.isArray(record.workload.storage?.lib) ||
    record.notPurchaseRecommendation !== true
  )
    throw Error("구성 기록의 형식을 확인할 수 없습니다.");
  preferences(record.workload.preferences);
  return {
    ...record,
    workload: { ...record.workload, choices: normalizeExperienceChoices(record.workload.choices) },
  };
}
/** @param {import("../service/types.d.ts").ServiceState} service @param {StoredConfigurationRecord} stored */
export function restoreConfigurationRecord(service, stored) {
  const record = validateConfigurationRecord(stored);
  return {
    ...service,
    memory: clone(record.workload.memory),
    storage: clone(record.workload.storage),
    choices: clone(record.workload.choices),
    mac: {
      ...service.mac,
      modelId: record.selection.modelId,
      picks: clone(record.selection.picks),
      modelPicks: {
        ...service.mac.modelPicks,
        [/** @type {string} */ (record.selection.modelId)]: clone(record.selection.picks),
      },
    },
    configuration: {
      ...service.configuration,
      preferences: clone(record.workload.preferences),
      parentId: record.id,
      lastDraft: {
        memory: clone(service.memory),
        storage: clone(service.storage),
        choices: clone(service.choices),
        preferences: clone(service.configuration?.preferences ?? {}),
        selection: {
          modelId: service.mac.modelId,
          picks: clone(service.mac.picks),
        },
      },
    },
  };
}
/** @param {StoredConfigurationRecord} before @param {StoredConfigurationRecord} after */
export function recordDifferences(before, after) {
  const a = validateConfigurationRecord(before), b = validateConfigurationRecord(after);
  const fields = [
    ["모델", a.selection.modelId, b.selection.modelId],
    ["칩", a.selection.picks.chip, b.selection.picks.chip],
    ["메모리", a.selection.picks.memory, b.selection.picks.memory],
    ["저장 공간", a.selection.picks.storage, b.selection.picks.storage],
    [
      "작업 환경",
      JSON.stringify(a.workload.memory.workspace),
      JSON.stringify(b.workload.memory.workspace),
    ],
    [
      "파일 요구량",
      JSON.stringify({
        lib: a.workload.storage.lib,
        settings: a.workload.preferences.storage,
      }),
      JSON.stringify({
        lib: b.workload.storage.lib,
        settings: b.workload.preferences.storage,
      }),
    ],
    [
      "개인 목표",
      JSON.stringify({ ...a.workload.preferences, storage: undefined }),
      JSON.stringify({ ...b.workload.preferences, storage: undefined }),
    ],
    [
      "체감 기준",
      JSON.stringify(a.workload.choices),
      JSON.stringify(b.workload.choices),
    ],
  ];
  return fields
    .filter(([, before, after]) => before !== after)
    .map(([label, before, after]) => ({ label, before, after }));
}
/** @template {{id:string}} T @param {T[]} records @param {string} id */
export function archiveRecord(records, id) {
  return records.map((r) => (r.id === id ? { ...r, status: "archived" } : r));
}
/** @template {{id:string}} T @param {T[]} records @param {string} id */
export function recoverRecord(records, id) {
  return records.map((r) => (r.id === id ? { ...r, status: "active" } : r));
}
