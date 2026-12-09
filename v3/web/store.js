import {
  decodeState,
  validateServiceReferences,
} from "../engine/configuration/state-codec.mjs";
import { PREVIEW_RECORDS } from "./preview-records.js";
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

export const storeStatus = { message: "", recoveryKey: null, writable: true };
let originalRaw = null,
  backupPending = false;
function backupOriginal() {
  if (!backupPending) return true;
  try {
    const key = `${KEY}.recovery.${Date.now()}`;
    localStorage.setItem(key, originalRaw);
    storeStatus.recoveryKey = key;
    backupPending = false;
    return true;
  } catch {
    storeStatus.writable = false;
    storeStatus.message =
      "원본 기록을 보호하기 위해 자동 저장을 멈췄습니다. 복구용 원본을 내려받을 수 있습니다.";
    return false;
  }
}
function previewState() {
  const seed = structuredClone(DEFAULT);
  Object.assign(seed.service, structuredClone(PREVIEW_RECORDS[preview.id].service));
  return decodeState(JSON.stringify(seed), DEFAULT).state;
}
function load() {
  if (preview) return previewState();
  try {
    originalRaw = localStorage.getItem(KEY);
    const result = decodeState(originalRaw, DEFAULT);
    backupPending = result.needsBackup;
    if (result.issues.length)
      storeStatus.message =
        "읽기 어려운 일부 설정은 안전한 상태로 열었습니다. 원본 기록은 복구용 사본으로 보존합니다.";
    backupOriginal();
    return result.state;
  } catch {
    storeStatus.writable = false;
    storeStatus.message =
      "이 브라우저의 저장 공간에 접근할 수 없어 현재 화면에서만 유지합니다.";
    return decodeState(null, DEFAULT).state;
  }
}
export const state = load();
export function prepareServiceState(ctx) {
  const issues = validateServiceReferences(
    state.service,
    ctx.svc,
    ctx.macCatalog,
  );
  if (issues.length) {
    backupPending = originalRaw !== null;
    backupOriginal();
    storeStatus.message =
      "확인할 수 없는 작업 항목을 원본 사본에 보존했습니다. 현재 작업을 다시 선택할 수 있습니다.";
  }
  return issues;
}
export function recoveryBytes() {
  return originalRaw ?? "{}";
}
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
export function resetAll() {
  if (preview) {
    Object.assign(state, previewState());
    return true;
  }
  originalRaw = JSON.stringify(state);
  backupPending = true;
  if (!backupOriginal()) return false;
  Object.assign(state, structuredClone(DEFAULT));
  return save();
}

// A fresh task workspace for each moderated pilot; normal user state is never reset.
export function resetPilotExperience() {
  if (new URLSearchParams(location.search).get("qaStore") !== "isolated")
    return false;
  state.service = structuredClone(DEFAULT.service);
  return save();
}
