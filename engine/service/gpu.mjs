// GPU Experience: frame rate, frame pacing and added input latency as INDEPENDENT settings, run on the v3
// Frame Experience Engine (createFramePlanner / createLane / representability). Conditions are Illustrative.
import { validateFrameCondition, createFramePlanner, representability, expectedPresentedMs } from "../frame-engine.mjs";
import { median, quantile } from "../core.mjs";
import { evidenced } from "../evidence.mjs";

/**
 * @param {import("./types.d.ts").GpuLane} l
 */
export function gpuLaneLabel(l) {
  return `${l.fps} fps · ${l.pacing === "irregular" ? "불규칙" : "일정"} · 지연 +${l.latencyMs} ms`;
}

/** lane setting {fps, latencyMs, pacing} → frame-engine condition. Each axis is set independently. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").GpuLane} lane
 * @param {number} [index]
 */
export function gpuCondition(config, lane, index = 0) {
  const g = config.gpu;
  if (!g.fps.includes(lane?.fps)) throw Error(`fps must be one of ${g.fps.join(", ")}`);
  if (!g.latencyMs.includes(lane?.latencyMs)) throw Error(`latencyMs must be one of ${g.latencyMs.join(", ")}`);
  const p = g.pacing[lane?.pacing];
  if (!p) throw Error("pacing must be steady or irregular");
  return validateFrameCondition({
    id: `svc-${lane.fps}-${lane.pacing}-${lane.latencyMs}`,
    label: `${"ABC"[index] ?? index + 1} 조건`,
    targetFps: lane.fps,
    jitter: p.jitter,
    spikeMs: p.spikeMs,
    spikeEverySec: p.spikeEverySec,
    latencyMs: lane.latencyMs,
  });
}

/**
 * Engine-side numbers for a lane over a fixed horizon (deterministic, same seed as the live lanes).
 * inputToFrameMs: for inputs spread evenly over the horizon, time until the first frame that sampled the input
 * (after the added latency) is complete — the engine's own input→frame time, display and OS excluded.
 */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").GpuLane} lane
 * @param {{seed?:number,horizonMs?:number,displayHz?:number|null}} [options]
 */
export function gpuLaneStats(config, lane, { seed = 11, horizonMs = 10000, displayHz = null } = {}) {
  const condition = gpuCondition(config, lane);
  const planner = createFramePlanner(condition, seed);
  const frames = planner.planUntil(horizonMs + 2000);
  const inWindow = frames.filter((f) => f.end <= horizonMs);
  const intervals = inWindow.slice(1).map((f, i) => f.end - inWindow[i].end);
  const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  const sd = Math.sqrt(intervals.reduce((a, b) => a + (b - mean) ** 2, 0) / intervals.length);
  const lat = [];
  for (let t = 250; t < horizonMs; t += 97) {
    const eff = t + condition.latencyMs;
    const f = frames.find((x) => x.start >= eff);
    if (f) lat.push(f.end - t);
  }
  const rep = displayHz ? representability(condition, displayHz) : null;
  /** @param {number|null} v */
  const ev = (v) => evidenced(v, "Illustrative", config.gpu.evidence);
  return {
    lane: { ...lane },
    condition,
    frames: inWindow.length,
    fps: ev(1000 / mean),
    intervalMeanMs: ev(mean),
    intervalSdMs: ev(sd),
    intervalP95Ms: ev(quantile(intervals, 0.95)),
    intervalMaxMs: ev(Math.max(...intervals)),
    longFrames: intervals.filter((x) => x > (1000 / condition.targetFps) * 1.5).length,
    inputToFrameMedianMs: ev(median(lat)),
    representable: rep ? rep.representable : null,
    displayMessage: rep?.message ?? null,
    expectedShownIntervalMs: displayHz ? expectedPresentedMs(condition, 1000 / displayHz) : null,
  };
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").GpuLane[]} lanes
 * @param {{seed?:number,horizonMs?:number,displayHz?:number|null}} [opts]
 */
export function gpuComparison(config, lanes, opts = {}) {
  if (!lanes?.length || lanes.length < 2) throw Error("compare at least two conditions");
  const rows = lanes.map((l) => gpuLaneStats(config, l, opts));
  return { rows, conditions: rows.map((r) => r.condition) };
}
