import { createLegacyAccess } from "./legacy.js";
import { PREVIEW_RECORDS } from "./preview-records.js";
import { gpuComparisonAxis } from "../../engine/service/gpu.mjs";
// Preview of a fictional record (?preview=<id>): starts from that record, keeps changes in this page only,
// and never reads or writes the user's stored records.
const previewId = new URLSearchParams(location.search).get("preview");
export const preview = Object.hasOwn(PREVIEW_RECORDS, previewId ?? "")
  ? { id: previewId, label: PREVIEW_RECORDS[previewId].label }
  : null;
// UI state. Selections and saved specs persist per browser (localStorage, best effort; memory fallback).
const KEY =
  new URLSearchParams(location.search).get("qaStore") === "isolated"
    ? "simbly.v3.qa.isolated"
    : "simbly.v3.state.2";
/** @type {import("../../engine/service/types.d.ts").PersistedState} */
const DEFAULT = {
  simulation: null,
  packSel: {
    "render-job": ["balanced-8", "wide-10", "performance-16"],
    "dev-build": ["balanced-8", "efficiency-4"],
  },
  conditions: {
    "render-job": { workers: 8, background: 0 },
    "dev-build": { scenario: "full", background: 0 },
  },
  frameConditions: ["steady-60", "low-30", "paced-30"],
  frameView: "side",
  sessions: {},
  expert: false,
  lastRender: null,
  lastDev: null,
  lastFrame: null,
  liveDev: [],
  specs: [],
  experienced: [],
  goals: {},
  // Service Phase 1 · Demo 1 (Interactive Performance Experience)
  service: {
    cpu: { complexity: "normal", multipliers: [1, 1.5, 2], runs: 0 },
    gpu: {
      lanes: [
        { fps: 60, latencyMs: 0, pacing: "steady" },
        { fps: 30, latencyMs: 0, pacing: "steady" },
      ],
      pair: "fps",
      view: "side",
    },
    memory: {
      workspace: { open: ["browser", "messenger"], data: [], overrides: {} },
      focusCap: null,
    },
    storage: {
      lib: ["apps", "photos"],
      copy: "video",
      capacityGb: 512,
      extraCap: null,
    },
    choices: {},
    selectionProfile: { apps: [], filesGb: null, otherApp: "" },
    mac: { picks: {} },
    visited: [],
  },
};

const { state, storeStatus, backupOriginal, prepareServiceState, recoveryBytes } = createLegacyAccess({
  key: KEY, defaults: DEFAULT, preview, previewRecords: PREVIEW_RECORDS,
});
export { state, storeStatus, prepareServiceState, recoveryBytes };
export function save() {
  if (preview) return true; // a preview keeps its changes in memory only
  if (!storeStatus.writable || !backupOriginal()) return false;
  try {
    const {
      lastRender: _a,
      lastFrame: _b,
      lastDev: _c,
      liveDev: _d,
      ...persist
    } = state;
    if (
      new URLSearchParams(location.search).get("qaStore") === "isolated" &&
      new URLSearchParams(location.search).get("qaFault") === "quota"
    )
      throw new DOMException("QA injected quota failure", "QuotaExceededError");
    localStorage.setItem(KEY, JSON.stringify(persist));
    return true;
  } catch {
    storeStatus.writable = false;
    storeStatus.message =
      "저장 공간이 부족해 변경 사항을 저장하지 못했습니다. 기존 기록은 유지되며 작업과 기준에서 내려받을 수 있습니다.";
    window.dispatchEvent(new Event("simbly:storage"));
    return false;
  }
}

/**
 * @param {import("../../engine/service/types.d.ts").ExperienceChoices} choices
 * @param {import("../../engine/service/types.d.ts").GpuLane[]} lanes
 * @param {import("../../engine/service/types.d.ts").GpuLane} lane
 */
export function saveGpuChoice(choices, lanes, lane) {
  (choices.gpu ??= {})[gpuComparisonAxis(lanes)] = {
    lane: { ...lane },
    compared: lanes.map((condition) => ({ ...condition })),
  };
  return save();
}
// A fresh task workspace for each moderated pilot; normal user state is never reset.
export function resetPilotExperience() {
  if (new URLSearchParams(location.search).get("qaStore") !== "isolated")
    return false;
  state.service = structuredClone(DEFAULT.service);
  return save();
}
