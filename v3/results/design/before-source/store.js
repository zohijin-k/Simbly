// UI state. Selections and saved specs persist per browser (localStorage, best effort; memory fallback).
const KEY = "simbly.v3.state.2";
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
    gpu: { lanes: [{ fps: 60, latencyMs: 0, pacing: "steady" }, { fps: 30, latencyMs: 0, pacing: "steady" }], pair: "fps", view: "side" },
    memory: { workspace: { open: ["browser", "messenger"], data: [], overrides: {} }, focusCap: null },
    storage: { lib: ["apps", "photos"], copy: "video", capacityGb: 512, extraCap: null },
    choices: {},
    mac: { picks: {} },
    visited: [],
  },
};

function mergeService(sv) {
  const d = structuredClone(DEFAULT.service);
  if (!sv || typeof sv !== "object") return d;
  const out = { ...d };
  for (const k of Object.keys(d)) if (sv[k] && typeof sv[k] === "object" && !Array.isArray(d[k])) out[k] = { ...d[k], ...sv[k] };
  out.visited = Array.isArray(sv.visited) ? sv.visited : [];
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT);
    const s = JSON.parse(raw);
    return { ...structuredClone(DEFAULT), ...s, experienced: Array.isArray(s.experienced) ? s.experienced : [], goals: s.goals && typeof s.goals === "object" ? s.goals : {}, service: mergeService(s.service), packSel: { ...DEFAULT.packSel, ...s.packSel }, conditions: { ...DEFAULT.conditions, ...s.conditions }, lastRender: null, lastDev: null, lastFrame: null, liveDev: [] };
  } catch {
    return structuredClone(DEFAULT);
  }
}

export const state = load();

export function save() {
  try {
    const { lastRender: _a, lastFrame: _b, lastDev: _c, liveDev: _d, ...persist } = state;
    localStorage.setItem(KEY, JSON.stringify(persist));
  } catch {
    /* storage unavailable: state stays in memory */
  }
}

export function resetAll() {
  Object.assign(state, structuredClone(DEFAULT));
  save();
}
