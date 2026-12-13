// CPU Experience: the same self-made image render job on virtual processors of different throughput.
// Reuses the frozen v2 Discrete Event Engine (simulate) and the v3 Task Completion engine (tilesFromTrace, lifecycleAt).
// A multiplier scales the per-core speed of an Illustrative baseline processor. It is never a CPU model.
import { simulate, fingerprint } from "../core.mjs";
import { evidenced } from "../evidence.mjs";
import { tilesFromTrace } from "../task-engine.mjs";

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").Complexity|undefined} id
 */
export function cpuComplexity(config, id) {
  const c = config.cpu.complexity.find((x) => x.id === (id ?? config.cpu.defaultComplexity));
  if (!c) throw Error("unknown complexity " + id);
  return c;
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {number} m
 */
export function validateMultiplier(config, m) {
  const [lo, hi] = config.cpu.multiplierRange ?? [0.5, 3];
  if (!(typeof m === "number" && Number.isFinite(m) && m >= lo && m <= hi)) throw Error(`multiplier must be within [${lo}, ${hi}]`);
  return m;
}

/** Virtual processor for a multiplier (DES hardware shape). Flat per-core speed: no turbo table, no E cores. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {number} multiplier
 */
export function cpuHardware(config, multiplier) {
  validateMultiplier(config, multiplier);
  const { cores, speedPerCore } = config.cpu.baseline;
  return { id: `virtual-${multiplier}x`, evidence: "Illustrative", pCores: cores, eCores: 0, pSpeed: Array(cores).fill(speedPerCore * multiplier), eSpeed: 0, streamRatePerSpeed: 1e9, memoryBandwidth: null };
}

/** The job is identical for every lane (this is what makes the comparison fair). */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {import("./types.d.ts").Complexity|undefined} complexityId
 */
export function cpuJob(config, complexityId) {
  const c = cpuComplexity(config, complexityId);
  return { workload: "svc-image-render", tiles: config.cpu.tiles, workers: config.cpu.baseline.cores, tileWork: c.tileWork, complexity: c.id };
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {{multiplier:number,complexity?:import("./types.d.ts").Complexity}} options
 */
export function runCpuLane(config, { multiplier, complexity }) {
  const job = cpuJob(config, complexity);
  const hw = cpuHardware(config, multiplier);
  const trace = simulate(hw, { jobs: [{ id: "job", label: "이미지 렌더링", kind: "compute", tiles: job.tiles, workers: job.workers, tileWork: job.tileWork }], background: [] }, { policy: "fairShare" });
  const seconds = trace.summary.makespan;
  return {
    multiplier,
    job,
    jobFingerprint: fingerprint(job),
    completion: evidenced(seconds, "Illustrative", config.cpu.evidence, { virtual: true }),
    timeline: { mode: "model", tiles: tilesFromTrace(trace), end: seconds, trace, evidence: config.cpu.evidence },
  };
}

/** Synchronized comparison: same job, several multipliers. Rows are derived from the simulated traces only. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {{complexity?:import("./types.d.ts").Complexity,multipliers?:number[]}} [options]
 */
export function cpuComparison(config, { complexity, multipliers = config.cpu.multipliers } = {}) {
  if (!multipliers?.length || multipliers.length < 2) throw Error("compare at least two conditions");
  const lanes = multipliers.map((m) => runCpuLane(config, { multiplier: m, complexity }));
  if (new Set(lanes.map((l) => l.jobFingerprint)).size !== 1) throw Error("lanes are not running the same job");
  // Positive, validated processor and workload parameters yield numeric completion time.
  const slowest = Math.max(...lanes.map((l) => /** @type {number} */ (l.completion.value)));
  const fastest = Math.min(...lanes.map((l) => /** @type {number} */ (l.completion.value)));
  const rows = lanes.map((l) => ({
    multiplier: l.multiplier,
    seconds: /** @type {number} */ (l.completion.value),
    class: l.completion.class,
    savedVsSlowest: slowest - /** @type {number} */ (l.completion.value),
    speedupVsSlowest: slowest / /** @type {number} */ (l.completion.value),
    isFastest: l.completion.value === fastest,
  }));
  return { job: lanes[0].job, jobFingerprint: lanes[0].jobFingerprint, lanes, rows, fingerprint: fingerprint(rows.map((r) => [r.multiplier, r.seconds])) };
}

/** "단계로 찾기" steps: the configured multipliers, fastest first. No values outside the config. */
/** @param {import("./types.d.ts").ServiceConfig} config */
export function cpuSteps(config) {
  return [...config.cpu.multipliers].sort((a, b) => b - a);
}
