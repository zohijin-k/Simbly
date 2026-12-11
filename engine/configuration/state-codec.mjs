import {
  validWorkspace,
  validChoice,
  validChoices,
  validResearchSpec,
} from "./validation.mjs";
import { normalizeExperienceChoices, validGpuCompared } from "../service/gpu.mjs";
// Non-destructive runtime recovery. The browser store backs up original bytes before persisting repairs.
import {
  EMPTY_SELECTION_PROFILE,
  validSelectionProfile,
} from "./app-requirements.mjs";
import { preferences } from "./demand.mjs";
import { validateConfigurationRecord } from "./records.mjs";
/** @param {unknown} x @returns {x is Record<string,unknown>} */
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** @param {unknown} x @returns {x is number} */
const positive = (x) =>
  typeof x === "number" && Number.isFinite(x) && x > 0 && x <= 1000000;
/** @param {unknown} x @returns {x is string[]} */
const ids = (x) => Array.isArray(x) && x.every((id) => typeof id === "string");
/**
 * @param {string|null} raw
 * @param {import("../service/types.d.ts").PersistedState} defaults
 * @returns {{state:import("../service/types.d.ts").PersistedState,issues:string[],needsBackup:boolean}}
 */
export function decodeState(raw, defaults) {
  const issues = [];
  /** @type {Record<string,unknown>} */
  let input;
  try {
    input = raw == null ? {} : JSON.parse(raw);
    if (!object(input)) throw Error("state must be an object");
  } catch {
    input = {};
    issues.push("저장 파일 형식을 읽을 수 없습니다.");
  }
  // Raw storage fields are validated and repaired below before returning.
  const state = /** @type {import("../service/types.d.ts").PersistedState} */ ({ ...structuredClone(defaults), ...input });
  if (input.service !== undefined && !object(input.service))
    issues.push("서비스 설정 형식");
  /** @template T @param {boolean} ok @param {unknown} value @param {T} fallback @param {string} label @returns {T} */
  const take = (ok, value, fallback, label) => {
    if (ok) return /** @type {T} */ (structuredClone(value));
    if (value !== undefined) issues.push(label);
    return structuredClone(fallback);
  };
  for (const [key, valid] of /** @type {["frameConditions"|"expert"|"frameView", boolean][]} */ ([
    ["frameConditions", ids(input.frameConditions)],
    ["expert", typeof input.expert === "boolean"],
    ["frameView", ["side", "sequential"].includes(/** @type {string} */ (input.frameView))],
  ])) {
    if (input[key] !== undefined && !valid) {
      issues.push(`${key} 형식`);
      /** @type {Record<string,unknown>} */ (/** @type {unknown} */ (state))[key] = structuredClone(defaults[key]);
    }
  }
  state.specs = Array.isArray(input.specs)
    ? input.specs.filter((s) => {
        if (validResearchSpec(s)) return true;
        issues.push("연구 기록의 형식을 확인하세요.");
        return false;
      })
    : take(
        input.specs === undefined,
        defaults.specs,
        defaults.specs,
        "연구 기록 형식",
      );
  state.experienced = take(
    ids(input.experienced),
    input.experienced,
    defaults.experienced,
    "방문 기록 형식",
  );
  for (const key of /** @type {const} */ (["goals", "packSel", "conditions", "sessions"])) {
    if (input[key] !== undefined && !object(input[key]))
      issues.push(`${key} 형식`);
    /** @type {Record<string,unknown>} */ (/** @type {unknown} */ (state))[key] = object(input[key])
      ? { ...structuredClone(defaults[key]), ...input[key] }
      : structuredClone(defaults[key]);
  }
  const d = structuredClone(defaults.service),
    s = object(input.service) ? input.service : {};
  const out = /** @type {import("../service/types.d.ts").ServiceState} */ ({ ...d, ...s });
  out.selectionProfile = take(
    validSelectionProfile(s.selectionProfile),
    s.selectionProfile,
    EMPTY_SELECTION_PROFILE,
    "작업 선택 형식",
  );
  for (const key of /** @type {const} */ (["cpu", "gpu", "memory", "storage", "choices", "mac"])) {
    if (s[key] !== undefined && !object(s[key]))
      issues.push(`${key} 설정 형식`);
    /** @type {Record<string,unknown>} */ (/** @type {unknown} */ (out))[key] = object(s[key]) ? { ...d[key], ...s[key] } : d[key];
  }
  const cpu = out.cpu;
  cpu.complexity = take(
    ["simple", "normal", "detailed"].includes(cpu.complexity),
    cpu.complexity,
    d.cpu.complexity,
    "작업 복잡도 형식",
  );
  cpu.multipliers = take(
    Array.isArray(cpu.multipliers) &&
      new Set(cpu.multipliers).size >= 2 &&
      cpu.multipliers.every((m) => [1, 1.5, 2].includes(m)),
    cpu.multipliers,
    d.cpu.multipliers,
    "처리 조건 형식",
  );
  cpu.runs = take(
    Number.isSafeInteger(cpu.runs) && cpu.runs >= 0,
    cpu.runs,
    0,
    "체험 횟수 형식",
  );
  out.gpu.lanes = take(
    validGpuCompared(out.gpu.lanes),
    out.gpu.lanes,
    d.gpu.lanes,
    "화면 조건 형식",
  );
  out.gpu.pair = take(
    ["fps", "latency", "pacing", "custom"].includes(out.gpu.pair),
    out.gpu.pair,
    "fps",
    "화면 비교 설정",
  );
  out.gpu.view = take(
    ["side", "sequential"].includes(out.gpu.view),
    out.gpu.view,
    "side",
    "화면 보기 설정",
  );
  out.memory.workspace = take(
    validWorkspace(out.memory.workspace),
    out.memory.workspace,
    d.memory.workspace,
    "작업 환경 형식",
  );
  out.memory.focusCap = take(
    out.memory.focusCap == null || positive(out.memory.focusCap),
    out.memory.focusCap,
    null,
    "선택 메모리 형식",
  );
  out.storage.lib = take(
    ids(out.storage.lib),
    out.storage.lib,
    d.storage.lib,
    "파일 목록 형식",
  );
  out.storage.capacityGb = take(
    positive(out.storage.capacityGb),
    out.storage.capacityGb,
    d.storage.capacityGb,
    "저장 용량 형식",
  );
  out.storage.extraCap = take(
    out.storage.extraCap == null || positive(out.storage.extraCap),
    out.storage.extraCap,
    null,
    "추가 용량 형식",
  );
  out.storage.copy = take(
    ["photos", "video", "game"].includes(out.storage.copy),
    out.storage.copy,
    d.storage.copy,
    "복사 파일 형식",
  );
  out.visited = Array.isArray(s.visited)
    ? /** @type {import("../service/types.d.ts").ExperienceId[]} */ (s.visited.filter((v) => ["cpu", "gpu", "memory", "storage"].includes(v)))
    : [];
  if (
    s.visited !== undefined &&
    (!ids(s.visited) || out.visited.length !== s.visited.length)
  )
    issues.push("방문한 체험 형식");
  out.mac.picks = take(
    object(out.mac.picks),
    out.mac.picks,
    {},
    "제품 옵션 형식",
  );
  out.mac.modelPicks = take(
    object(out.mac.modelPicks ?? {}),
    out.mac.modelPicks ?? {},
    {},
    "모델별 옵션 형식",
  );
  out.mac.compared = Array.isArray(out.mac.compared)
    ? out.mac.compared.filter(
        (r) => object(r) && typeof r.modelId === "string" && object(r.picks),
      )
    : [];
  const rawMac = /** @type {{compared?:unknown}|null|undefined} */ (s.mac);
  if (
    rawMac?.compared !== undefined &&
    (!Array.isArray(rawMac.compared) ||
      out.mac.compared.length !== rawMac.compared.length ||
      out.mac.compared.length > 3)
  )
    issues.push("제품 비교 목록 형식");
  for (const [id, picks] of Object.entries(out.mac.modelPicks))
    if (!object(picks)) {
      delete out.mac.modelPicks[id];
      issues.push("모델별 옵션 내용");
    }
  const choices = { ...out.choices };
  for (const [id, c] of Object.entries(choices)) {
    const valid = validChoice(id, c);
    if (!valid) {
      delete choices[/** @type {keyof typeof choices} */ (id)];
      issues.push(`${id} 체험 기록 형식`);
    }
  }
  out.choices = normalizeExperienceChoices(choices);
  const cf = object(s.configuration) ? s.configuration : {};
  if (s.configuration !== undefined && !object(s.configuration))
    issues.push("구성 기록 형식");
  for (const key of ["records", "archive"])
    if (cf[key] !== undefined && !Array.isArray(cf[key]))
      issues.push(`${key} 기록 형식`);
  const knownPref = [
    "purpose",
    "reason",
    "memoryHeadroomGb",
    "storageHeadroomGb",
    "storage",
    "scenarios",
  ];
  const knownStorage = ["reserveGb", "includeLibrary", "customGb"];
  if (
    object(cf.preferences) &&
    (Object.keys(cf.preferences).some((k) => !knownPref.includes(k)) ||
      (object(cf.preferences.storage) &&
        Object.keys(cf.preferences.storage).some(
          (k) => !knownStorage.includes(k),
        )))
  )
    issues.push("지원하지 않는 개인 조건 필드");
  let pref;
  try {
    pref = preferences(/** @type {import("../service/types.d.ts").PreferenceInput|undefined} */ (cf.preferences));
  } catch {
    pref = preferences();
    issues.push("개인 용량 조건 형식");
  }
  const records = [];
  for (const r of Array.isArray(cf.records) ? cf.records : []) {
    try {
      records.push(validateConfigurationRecord(r));
    } catch {
      issues.push("읽을 수 없는 구성 기록");
    }
  }
  out.configuration = {
    ...cf,
    preferences: pref,
    records,
    archive: (Array.isArray(cf.archive) ? cf.archive : [])
      .filter((item) => {
        const ok =
          object(item) &&
          typeof item.id === "string" &&
          (item.kind === "research-spec"
            ? validResearchSpec(item.snapshot)
            : item.kind === "service-choices" && validChoices(item.snapshot));
        if (!ok) issues.push("읽을 수 없는 보관 기록");
        return ok;
      })
      .map((item) => item.kind === "service-choices"
        ? { ...item, snapshot: normalizeExperienceChoices(item.snapshot) }
        : item),
    parentId: typeof cf.parentId === "string" ? cf.parentId : null,
  };
  state.service = out;
  state.lastRender = null;
  state.lastDev = null;
  state.lastFrame = null;
  state.liveDev = [];
  return { state, issues, needsBackup: raw != null && issues.length > 0 };
}
/** @param {import("../service/types.d.ts").ServiceState} decoded @param {import("../service/types.d.ts").ServiceConfig} config @param {{models:import("./catalog.mjs").MacEntry[]}} catalog */
export function validateServiceReferences(decoded, config, catalog) {
  // This pass follows decodeState, which normalizes the optional legacy arrays.
  const service = /** @type {import("../service/types.d.ts").ServiceState & {mac:{modelPicks:Record<string,Record<string,string>>,compared:{modelId:string,picks:Record<string,string>}[]},configuration:{preferences:ReturnType<typeof preferences>,archive:{kind:string,snapshot:unknown}[],records:import("./records.mjs").ConfigurationRecord[]}}} */ (decoded);
  const issues = [];
  const programs = new Set(config.memory.programs.map((x) => x.id)),
    data = new Map(config.memory.data.map((x) => [x.id, x])),
    files = new Set(config.storage.files.map((x) => x.id));
  /** @param {import("../service/types.d.ts").Workspace} w */
  const ws = (w) =>
    validWorkspace(w) &&
    w.open.every((id) => programs.has(id)) &&
    Object.keys(w.overrides ?? {}).every((id) =>
      programs.has(id) || data.has(id),
    ) &&
    w.data.every((id) => data.has(id) && w.open.includes(/** @type {import("../service/types.d.ts").ServiceConfig["memory"]["data"][number]} */ (data.get(id)).program));
  if (!ws(service.memory.workspace)) {
    issues.push("알 수 없는 작업 항목");
    service.memory.workspace = { open: [], data: [], overrides: {} };
  }
  if (service.storage.lib.some((id) => !files.has(id))) {
    issues.push("알 수 없는 파일 항목");
    service.storage.lib = service.storage.lib.filter((id) => files.has(id));
  }
  if (service.choices.memory && !ws(service.choices.memory.workspace)) {
    delete service.choices.memory;
    issues.push("알 수 없는 메모리 기록");
  }
  if (service.choices.storage?.lib?.some((id) => !files.has(id))) {
    delete service.choices.storage;
    issues.push("알 수 없는 저장 공간 기록");
  }
  /** @param {{modelId?:string,picks?:Record<string,string>}} r */
  const selectionValid = (r) => {
    const m = catalog.models.find((m) => m.id === r.modelId);
    if (!m) return false;
    const mem = Number(r.picks?.memory?.replace?.("mem-", "")),
      ssd = Number(r.picks?.storage?.replace?.("ssd-", ""));
    for (const required of [
      m.memoryRequirements?.[mem],
      m.storageRequirements?.[ssd],
    ])
      if (required && r.picks?.chip !== required) return false;
    return Object.entries(r.picks ?? {}).every(([key, id]) =>
      key === "memory"
        ? m.memoryGb.some((gb) => id === `mem-${gb}`)
        : key === "storage"
          ? m.storageGb.some((gb) => id === `ssd-${gb}`)
          : key === "chip"
            ? m.chipOptions.some((o) => o.id === id)
            : true,
    );
  };
  for (const [modelId, picks] of Object.entries(service.mac.modelPicks))
    if (!selectionValid({ modelId, picks }))
      issues.push("확인할 수 없는 모델별 옵션");
  if (
    Object.keys(service.mac.picks ?? {}).length &&
    !selectionValid(service.mac)
  )
    issues.push("이전 또는 확인할 수 없는 제품 옵션");
  if (service.mac.compared.some((r) => !selectionValid(r)))
    issues.push("확인할 수 없는 비교 구성");
  const cf = service.configuration;
  cf.preferences.scenarios = cf.preferences.scenarios.filter((s) => {
    if (typeof s.label === "string" && ws(s.workspace)) return true;
    issues.push("알 수 없는 비교 작업");
    return false;
  });
  cf.archive = cf.archive.filter((item) => {
    if (item.kind !== "service-choices") return true;
    const c = /** @type {import("../service/types.d.ts").ExperienceChoices} */ (item.snapshot),
      ok =
        (!c.memory || ws(c.memory.workspace)) &&
        (!c.storage || /** @type {string[]} */ (c.storage.lib).every((id) => files.has(id)));
    if (!ok) issues.push("알 수 없는 보관 작업");
    return ok;
  });
  cf.records = /** @type {import("./records.mjs").ConfigurationRecord[]} */ (cf.records).filter((r) => {
    if (
      ws(r.workload.memory.workspace) &&
      r.workload.storage.lib.every((id) => files.has(id))
    )
      return true;
    issues.push("알 수 없는 구성 작업");
    return false;
  });
  if (
    service.mac.modelId &&
    !catalog.models.some((m) => m.id === service.mac.modelId)
  )
    issues.push("지원 목록에 없는 MacBook 모델");
  return issues;
}
