// Frame Experience Engine.
//
// Model:
//   * A virtual renderer produces frames back-to-back. Frame k samples the world at its start time
//     s_k and completes at c_k = s_k + d_k. d_k = T·(1 + jitter·u) (+ spike with probability T/spikeEvery).
//     The RNG is consumed exactly twice per frame, so the frame plan is a pure function of (condition, seed).
//   * The display shows, at each vsync v (browser requestAnimationFrame), the latest frame with c_k <= v
//     ("mailbox" presentation). The display can never show more distinct frames than its refresh rate;
//     conditions above it are flagged as not representable instead of being claimed.
//   * Input latency: an input logged at t takes effect at t + latencyMs in that lane's world.
//     Every lane reads the SAME input log (synchronized comparison).
// All conditions are Illustrative. Presented timing measured in a browser is Measured (that browser only).
import { createRng, hash32, canonical, fingerprint, median, quantile } from "./core.mjs";

export const FRAME_ENGINE_VERSION = "simbly-frame-0.2.0";
export const SIM_TICK_MS = 1000 / 240;

export const FRAME_PRESETS = [
  { id: "smooth-120", label: "매우 부드러움", targetFps: 120, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 },
  { id: "steady-60", label: "부드러움", targetFps: 60, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 },
  { id: "low-30", label: "낮음", targetFps: 30, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 },
  // Same mean frame time as low-30 (33.3 ms): frames alternate short/long (frame pacing problem).
  { id: "paced-30", label: "고르지 않은 간격", targetFps: 30, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 0, pacing: 0.5 },
  { id: "uneven-45", label: "불규칙", targetFps: 45, jitter: 0.35, spikeMs: 70, spikeEverySec: 1.2, latencyMs: 0 },
  { id: "laggy-60", label: "입력 지연", targetFps: 60, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 120 },
];

const LIMITS = { targetFps: [5, 240], jitter: [0, 0.9], spikeMs: [0, 500], spikeEverySec: [0, 60], latencyMs: [0, 500] };
const PACING_LIMIT = [0, 0.9];

/** @param {import("./frame-types.d.ts").FrameConditionInput} c @returns {import("./frame-types.d.ts").FrameCondition} */
export function validateFrameCondition(c) {
  const errs = [];
  for (const [k, [lo, hi]] of /** @type {[keyof typeof LIMITS,number[]][]} */ (Object.entries(LIMITS)))
    if (!(typeof c?.[k] === "number" && c[k] >= lo && c[k] <= hi)) errs.push(`${k} must be within [${lo}, ${hi}]`);
  const pacing = c?.pacing ?? 0;
  if (!(typeof pacing === "number" && pacing >= PACING_LIMIT[0] && pacing <= PACING_LIMIT[1])) errs.push(`pacing must be within [${PACING_LIMIT.join(", ")}]`);
  if (errs.length) throw Error("invalid frame condition: " + errs.join(", "));
  /** @type {import("./frame-types.d.ts").FrameCondition} */
  const out = { id: c.id ?? "custom", label: c.label ?? "사용자 조건", targetFps: c.targetFps, jitter: c.jitter, spikeMs: c.spikeMs, spikeEverySec: c.spikeEverySec, latencyMs: c.latencyMs };
  if (pacing > 0) out.pacing = pacing; // absent when 0: plans of 0.1.0 conditions stay byte-identical
  return out;
}

/** Mean frame duration of a condition (jitter and alternating pacing are zero-mean; spikes add spikeMs with probability T/spikeEvery). */
/** @param {import("./frame-types.d.ts").FrameCondition} c */
export function meanFrameMs(c) {
  const T = 1000 / c.targetFps;
  const p = c.spikeEverySec > 0 ? Math.min(1, T / (c.spikeEverySec * 1000)) : 0;
  return T + p * c.spikeMs;
}

/** @param {import("./frame-types.d.ts").FrameConditionInput} condition @param {number} [seed] */
export function createFramePlanner(condition, seed = 1) {
  const c = validateFrameCondition(condition);
  const { id: _id, label: _label, ...timing } = c;
  const rng = createRng((seed ^ hash32(canonical(timing))) >>> 0);
  const T = 1000 / c.targetFps;
  const pSpike = c.spikeEverySec > 0 ? Math.min(1, T / (c.spikeEverySec * 1000)) : 0;
  /** @type {{k:number,start:number,end:number,spike:boolean}[]} */
  const frames = [];
  let s = 0;
  function gen() {
    const u = rng() * 2 - 1;
    const spike = rng() < pSpike;
    const alt = c.pacing ? (frames.length % 2 ? -c.pacing : c.pacing) : 0;
    const d = Math.max(1, T * (1 + c.jitter * u + alt) + (spike ? c.spikeMs : 0));
    frames.push({ k: frames.length, start: s, end: s + d, spike });
    s += d;
  }
  /** @param {number} t */
  function ensure(t) {
    while (!frames.length || frames[frames.length - 1].end <= t) gen();
  }
  return {
    condition: c,
    frames,
    /** Index of the latest frame completed at time t, or -1. */
    /** @param {number} t */
    latestCompleted(t) {
      ensure(t);
      let lo = 0,
        hi = frames.length - 1,
        ans = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid].end <= t) {
          ans = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      return ans;
    },
    /** @param {number} k */
    frame(k) {
      while (frames.length <= k) gen();
      return frames[k];
    },
    /** @param {number} t */
    planUntil(t) {
      ensure(t);
      return frames.filter((f) => f.start <= t);
    },
  };
}

// ------------------------------------------------------------------ input + world

/** @returns {import("./frame-types.d.ts").InputLog} */
export function createInputLog() {
  return { events: [] };
}

/** Append an input. `t` is the logical time (handling time); `inputTs` the device timestamp for latency metrics. */
/** @param {import("./frame-types.d.ts").InputLog} log @param {import("./frame-types.d.ts").FrameInput} ev */
export function logInput(log, ev) {
  // A non-finite time would never satisfy the integrator's `t + latency <= now` test and would block every later
  // input of the log; a non-finite movement would turn the camera into NaN for the rest of the run.
  const finite = (/** @type {unknown} */ x) => typeof x === "number" && Number.isFinite(x);
  if (!finite(ev?.t)) throw Error("input time must be a finite number");
  const moves = ev.kind === "look" ? ["dyaw", "dmove"] : ev.kind === "axes" ? ["forward", "strafe", "turn"] : [];
  for (const key of moves)
    if (!finite(/** @type {Record<string, unknown>} */ (ev)[key])) throw Error(`${key} must be a finite number`);
  const last = log.events.at(-1);
  const t = last ? Math.max(ev.t, last.t) : ev.t;
  const e = { ...ev, t };
  log.events.push(e);
  return e;
}

/** @param {import("./frame-types.d.ts").InputLog} log @param {number} [until] */
export function inputFingerprint(log, until = Infinity) {
  return fingerprint(log.events.filter((e) => e.t <= until).map(({ inputTs: _ignored, ...e }) => e));
}

// FNV-1a 64 over UTF-16 code units, the same steps as fingerprint() in shared/des.mjs (that file is hash-pinned).
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const FNV_MASK = 0xffffffffffffffffn;
/** @param {bigint} h @param {string} s */
function fnv(h, s) {
  for (let i = 0; i < s.length; i++) h = ((h ^ BigInt(s.charCodeAt(i))) * FNV_PRIME) & FNV_MASK;
  return h;
}

/**
 * Incremental inputFingerprint for one append-only log: returns exactly inputFingerprint(log, until), but each call
 * hashes only the events added since the previous call (the full version re-hashes the whole log every time, which
 * grows with the length of a drag). Event times are non-decreasing (logInput), so `t <= until` selects a prefix.
 * Falls back to the full computation when asked about an earlier time than already hashed or when the log shrank.
 * @param {import("./frame-types.d.ts").InputLog} log
 */
export function createInputFingerprinter(log) {
  let h = fnv(FNV_OFFSET, "[");
  let n = 0;
  return (until = Infinity) => {
    const events = log.events;
    if (events.length < n || (n > 0 && events[n - 1].t > until)) return inputFingerprint(log, until);
    for (; n < events.length && events[n].t <= until; n++) {
      const { inputTs: _ignored, ...e } = events[n];
      h = fnv(n ? fnv(h, ",") : h, canonical(e));
    }
    return fnv(h, "]").toString(16).padStart(16, "0");
  };
}

/** Gentle scripted look-around used until the first manual input. Pure function of time.
 *  Yaw oscillates about the start heading (±~56°); position drifts slowly back and forth. */
/** @param {number} t */
export function autopilotAxes(t) {
  return { forward: 0.3 * Math.sin((2 * Math.PI * t) / 20000), strafe: 0, turn: 0.55 * Math.cos((2 * Math.PI * t) / 7000) };
}

export const CAMERA_START = Object.freeze({ x: 0, z: -22, yaw: 0 });

const MOVE = 3.2 / 1000; // world units per ms at full axis
const BOUND = 26; // camera stays inside the scene (deterministic clamp)
/** @param {import("./frame-types.d.ts").CameraState} st */
function clamp(st) {
  const r = Math.hypot(st.x, st.z);
  if (r > BOUND) {
    st.x *= BOUND / r;
    st.z *= BOUND / r;
  }
}
const TURN = 1.6 / 1000; // radians per ms at full axis

/** Fixed-step camera integrator for one lane. Monotonic: advanceTo() must be called with non-decreasing times. */
/** @param {import("./frame-types.d.ts").InputLog} log @param {number} [latencyMs] @param {{autopilot?:boolean}} [options] */
export function createIntegrator(log, latencyMs = 0, { autopilot = false } = {}) {
  const st = { ...CAMERA_START, t: 0 };
  let axes = { forward: 0, strafe: 0, turn: 0 };
  let manual = !autopilot;
  let i = 0;
  /** @param {import("./frame-types.d.ts").FrameInput} e */
  function apply(e) {
    if (e.kind === "axes") {
      axes = { forward: e.forward, strafe: e.strafe, turn: e.turn };
      manual = true;
    } else if (e.kind === "look") {
      st.yaw += e.dyaw;
      st.x += Math.sin(st.yaw) * e.dmove;
      st.z += Math.cos(st.yaw) * e.dmove;
      clamp(st);
      manual = true;
    } else if (e.kind === "manual") manual = true;
    else if (e.kind === "reset") {
      Object.assign(st, CAMERA_START);
      axes = { forward: 0, strafe: 0, turn: 0 };
    }
  }
  return {
    state: st,
    /** @param {number} T */
    advanceTo(T) {
      if (T < st.t - 1e-9) throw Error("integrator time must not go backwards");
      while (st.t + SIM_TICK_MS <= T + 1e-9) {
        while (i < log.events.length && log.events[i].t + latencyMs <= st.t + 1e-9) apply(log.events[i++]);
        const a = manual ? axes : autopilotAxes(st.t);
        st.yaw += a.turn * TURN * SIM_TICK_MS;
        st.x += (Math.sin(st.yaw) * a.forward + Math.cos(st.yaw) * a.strafe) * MOVE * SIM_TICK_MS;
        st.z += (Math.cos(st.yaw) * a.forward - Math.sin(st.yaw) * a.strafe) * MOVE * SIM_TICK_MS;
        clamp(st);
        st.t += SIM_TICK_MS;
      }
      return { x: st.x, z: st.z, yaw: st.yaw, t: st.t };
    },
  };
}

/** World animation independent of input (moving reference objects). */
/** @param {number} t */
export function worldAt(t) {
  return { beacon: (t / 1000) * 1.4, sweep: ((t / 2400) % 1 + 1) % 1 };
}

// ------------------------------------------------------------------ lanes

/** @param {{id:string,condition:import("./frame-types.d.ts").FrameConditionInput,seed?:number,log:import("./frame-types.d.ts").InputLog,autopilot?:boolean}} options */
export function createLane({ id, condition, seed = 1, log, autopilot = false }) {
  const planner = createFramePlanner(condition, seed);
  const integ = createIntegrator(log, planner.condition.latencyMs, { autopilot });
  let shownK = -1;
  /** @type {import("./frame-types.d.ts").FrameState|null} */
  let shownState = null;
  return {
    id,
    planner,
    condition: planner.condition,
    /** Called once per display refresh with the shared experiment time. Returns the frame to show. */
    /** @param {number} v @returns {import("./frame-types.d.ts").FramePresentation} */
    present(v) {
      const k = planner.latestCompleted(v);
      if (k < 0) return { changed: false, k: -1, state: null };
      if (k === shownK) return { changed: false, k, state: shownState };
      // Frames between shownK and k were completed but never displayed (dropped by the display).
      const f = planner.frame(k);
      const cam = integ.advanceTo(f.start);
      shownState = { k, sampleT: f.start, completeT: f.end, cam, world: worldAt(f.start) };
      const skipped = shownK < 0 ? 0 : k - shownK - 1;
      shownK = k;
      return { changed: true, k, state: shownState, skipped };
    },
  };
}

/** Deterministic replay: logical frame states of a lane for a given log, independent of real time. */
/** @param {{condition:import("./frame-types.d.ts").FrameConditionInput,seed?:number,log:import("./frame-types.d.ts").InputLog,until:number,autopilot?:boolean}} options */
export function replayLane({ condition, seed = 1, log, until, autopilot = false }) {
  const lane = createLane({ id: "replay", condition, seed, log, autopilot });
  const states = [];
  for (const f of lane.planner.planUntil(until)) {
    if (f.end > until) break;
    const r = lane.present(f.end);
    if (r.changed) states.push(r.state);
  }
  return { states, fingerprint: fingerprint(states.map((s) => [s.k, s.sampleT, s.cam.x, s.cam.z, s.cam.yaw])) };
}

// ------------------------------------------------------------------ display + measurement

/** @param {import("./frame-types.d.ts").FrameCondition} condition @param {number} displayHz */
export function representability(condition, displayHz) {
  const meanMs = meanFrameMs(condition);
  const displayMs = 1000 / displayHz;
  const representable = meanMs >= displayMs * 0.98;
  return {
    representable,
    displayHz,
    targetFps: condition.targetFps,
    shownFpsUpperBound: Math.min(1000 / meanMs, displayHz),
    message: representable
      ? null
      : `이 화면은 초당 최대 ${Math.round(displayHz)}번만 새로 그립니다. 목표 ${condition.targetFps} fps의 차이는 이 화면에서 볼 수 없습니다.`,
  };
}

/** Estimate refresh interval from rAF deltas: fast sustained interval (20th percentile). */
/** @param {number[]} rafDeltas */
export function estimateDisplay(rafDeltas) {
  const xs = rafDeltas.filter((d) => d > 2 && d < 200);
  if (xs.length < 10) return null;
  // xs has at least ten entries here.
  const ms = /** @type {number} */ (quantile(xs, 0.2));
  return { intervalMs: ms, hz: 1000 / ms, samples: xs.length };
}

/** Browser cannot keep up when many refreshes take much longer than the display interval. */
/** @param {number[]} rafDeltas @param {number|null|undefined} displayIntervalMs */
export function assessBrowser(rafDeltas, displayIntervalMs) {
  if (!displayIntervalMs || rafDeltas.length < 20) return { degraded: false, slowFraction: 0 };
  const recent = rafDeltas.slice(-120);
  const slow = recent.filter((d) => d > displayIntervalMs * 1.5).length / recent.length;
  return {
    degraded: slow > 0.1,
    slowFraction: slow,
    message: slow > 0.1 ? "브라우저가 화면을 제때 그리지 못하고 있습니다. 표시되는 움직임이 설정한 조건과 다를 수 있습니다." : null,
  };
}

/** True when an input effective at `effectiveT` has been applied by the integrator at sample time T. */
/** @param {number} effectiveT @param {number} T */
export function inputAppliedBy(effectiveT, T) {
  const firstTick = Math.ceil((effectiveT - 1e-9) / SIM_TICK_MS) * SIM_TICK_MS;
  return firstTick <= T - SIM_TICK_MS + 1e-9;
}

/** Per-lane presentation statistics (Measured in the running browser). */
export function createLaneStats() {
  /** @type {number[]} */
  const presented = [];
  /** @type {number[]} */
  const latencies = [];
  /** @type {{inputTs:number,effectiveT:number}[]} */
  const pending = [];
  /** @type {number|null} */
  let lastChangeV = null;
  let refreshes = 0,
    repeats = 0,
    skipped = 0;
  return {
    /** @param {number} v @param {import("./frame-types.d.ts").FramePresentation} r */
    onRefresh(v, r) {
      refreshes++;
      if (!r.changed) {
        if (r.k >= 0) repeats++;
      } else {
        if (lastChangeV !== null) presented.push(v - lastChangeV);
        lastChangeV = v;
        skipped += r.skipped ?? 0;
        for (let i = pending.length - 1; i >= 0; i--)
          if (inputAppliedBy(pending[i].effectiveT, r.state.sampleT)) {
            latencies.push(v - pending[i].inputTs);
            pending.splice(i, 1);
          }
      }
    },
    /** @param {number} inputTs @param {number} effectiveT */
    onInput(inputTs, effectiveT) {
      pending.push({ inputTs, effectiveT });
      if (pending.length > 64) pending.shift();
    },
    summary() {
      return {
        refreshes,
        presentedFrames: presented.length + (lastChangeV !== null ? 1 : 0),
        presentedIntervalMedianMs: median(presented),
        presentedIntervalMeanMs: presented.length ? presented.reduce((a, b) => a + b, 0) / presented.length : null,
        presentedIntervalP95Ms: quantile(presented, 0.95),
        presentedIntervalSdMs: presented.length > 1 ? Math.sqrt(presented.reduce((a, b) => a + b * b, 0) / presented.length - (presented.reduce((a, b) => a + b, 0) / presented.length) ** 2) : null,
        repeatFraction: refreshes ? repeats / refreshes : null,
        droppedFrames: skipped,
        inputLatencyMedianMs: median(latencies),
        inputLatencySamples: latencies.length,
      };
    },
  };
}

/** Expected presented interval for a representable condition (long-run mean). */
/** @param {import("./frame-types.d.ts").FrameCondition} condition @param {number} displayIntervalMs */
export function expectedPresentedMs(condition, displayIntervalMs) {
  return Math.max(meanFrameMs(condition), displayIntervalMs);
}
