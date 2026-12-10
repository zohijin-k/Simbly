// Cross-hardware model set for protocol simbly-v2-xplat-protocol-1.
//
// The simulation engine (engine/shared/des.mjs, simbly-sim-0.1.0) is used unchanged.
// The calibration recipes are the protocol-2 recipes of research/lab/analysis/validate.mjs
// generalised from "4 P + 4 E" to measured P/E core counts, with the same arithmetic
// order so that on Apple M2 data they reproduce validation-run2.json exactly
// (asserted in research/lab/xplat/tests/analysis.test.mjs).
import { simulate } from "../../../../engine/shared/des.mjs";
import { median, cv } from "../kit/node/common.mjs";

export const MODEL_A = "A-independent";
export const MODEL_B = "B-structure-M4";
export const SECONDARY = ["M1-logical-homogeneous", "M2-static-placement", "B-ratio-transfer"];

/** Per-scenario observation summary from one session's runs (same metric as protocol-2). */
export function observe(protocol, runs) {
  const metric = (r) => (r.pool ? r.pool.jobSeconds : r.makespan);
  const out = {};
  for (const sc of protocol.scenarios) {
    const rs = runs.filter((r) => r.scenario === sc.id);
    if (rs.length !== protocol.repetitions) throw Error(`${sc.id}: expected ${protocol.repetitions} runs, got ${rs.length}`);
    const xs = rs.map(metric);
    const rateSums = rs.filter((r) => r.tasks.length).map((r) => r.tasks.reduce((a, t) => a + 1 / t.duration, 0));
    out[sc.id] = { values: xs, median: median(xs), cv: cv(xs), rateSumMedian: rateSums.length ? median(rateSums) : null };
  }
  return out;
}

/** Registered calibration rule: A-c1, A-c{P}, A-c{P+E}, B-s1, B-s8, P-t1. */
export function calibrationSet(P, E) {
  return [...new Set(["A-c1", `A-c${P}`, `A-c${P + E}`, "B-s1", "B-s8", "P-t1"])];
}

const KIND = { compute: "compute", tile: "compute", stream: "stream" };
export function toScenario(sc, work) {
  const jobs = [],
    background = [];
  for (const t of sc.tasks ?? []) jobs.push({ id: `${t.kind}`, kind: KIND[t.kind], tiles: t.count, workers: t.count, tileWork: work[t.kind] });
  if (sc.pool) jobs.push({ id: "job", kind: KIND[sc.pool.kind], tiles: sc.pool.tiles, workers: sc.pool.workers, tileWork: work[sc.pool.kind] });
  for (const b of sc.background ?? []) background.push({ id: `bg-${b.kind}`, kind: KIND[b.kind], threads: b.count });
  return { jobs, background };
}

/** Model A: independent workload baseline (protocol-2 M0 spec sheet). */
export function specSheet(sc, single) {
  const xs = (sc.tasks ?? []).map((t) => single[t.kind]);
  if (sc.pool) xs.push(Math.ceil(sc.pool.tiles / sc.pool.workers) * single[sc.pool.kind]);
  return Math.max(...xs);
}

/**
 * @param {object} o observe() output
 * @param {{P:number,E:number,logical:number}} topo physical P/E cores, logical processors
 * @param {object} protocol
 * @param {{eToPSingleRatio:number,pAllCoreToSingleRatio:number,bandwidthToSingleStreamRatio:number}|null} macRatios
 */
export function calibrate(o, topo, protocol, macRatios = null) {
  const { P, E, logical } = topo;
  const STREAM = protocol.units.stream.bytes * protocol.units.stream.passes;
  const sBw = protocol.scenarios.find((s) => s.id === "B-s8");
  const nBw = sBw.tasks.reduce((a, t) => a + t.count, 0);
  const cP = `A-c${P}`,
    cPE = `A-c${P + E}`;
  const need = calibrationSet(P, E);
  for (const id of need) if (!o[id]) throw Error(`calibration scenario ${id} not in protocol/measurements`);
  const Wc = o["A-c1"].median,
    Wt = o["P-t1"].median,
    mP = o[cP].median,
    mPE = o[cPE].median,
    s1 = o["B-s1"].median,
    s8 = o["B-s8"].median;
  const p1 = 1 / Wc,
    pP = 1 / mP;
  const interp = (a, b) => (i) => (P > 1 ? a + ((b - a) * i) / (P - 1) : a);
  const idx = [...Array(P).keys()];
  const base = {
    pCores: P,
    eCores: E,
    streamRatePerSpeed: STREAM / s1 / p1,
    memoryBandwidth: (nBw * STREAM) / s8,
  };
  const work = { compute: 1, tile: Wt / Wc, stream: STREAM };
  const hw = {};
  const failures = {};
  // Model B: protocol-2 M4 recipe (throughput calibration), generalised.
  const q1 = p1,
    qP = o[cP].rateSumMedian / P,
    qPE = o[cPE].rateSumMedian;
  const eB = E > 0 ? (qPE - P * qP) / E : 0;
  if (E > 0 && !(eB > 0)) failures[MODEL_B] = `non-positive E-core speed (${eB}) from ${cPE} and ${cP}`;
  else
    hw[MODEL_B] = {
      ...base,
      pSpeed: idx.map(interp(q1, qP)),
      eSpeed: eB,
      memoryBandwidth: o["B-s8"].rateSumMedian * STREAM,
    };
  // Secondary: all logical processors as identical cores, no bandwidth cap.
  hw["M1-logical-homogeneous"] = { ...base, pCores: logical, eCores: 0, pSpeed: Array(logical).fill(p1), eSpeed: 0, memoryBandwidth: null };
  // Secondary: static P-then-E pinning, protocol-2 M2 recipe generalised.
  hw["M2-static-placement"] = { ...base, pSpeed: idx.map(interp(p1, pP)), eSpeed: E > 0 ? 1 / mPE : 0 };
  // Secondary: Mac ratios + single-thread device conditions only.
  if (macRatios)
    hw["B-ratio-transfer"] = {
      ...base,
      pSpeed: idx.map(interp(p1, p1 * macRatios.pAllCoreToSingleRatio)),
      eSpeed: E > 0 ? p1 * macRatios.eToPSingleRatio : 0,
      memoryBandwidth: (STREAM / s1) * macRatios.bandwidthToSingleStreamRatio,
    };
  const policy = { [MODEL_B]: "fairShare", "M1-logical-homogeneous": "fairShare", "M2-static-placement": "static", "B-ratio-transfer": "fairShare" };
  for (const [k, h] of Object.entries(hw)) {
    h.id = k;
    h.evidence = "Calibrated from registered calibration scenarios of one session";
  }
  const conditions = {
    [MODEL_A]: ["A-c1", "P-t1", "B-s1"],
    [MODEL_B]: need,
    "M1-logical-homogeneous": ["A-c1", "P-t1", "B-s1"],
    "M2-static-placement": need,
    "B-ratio-transfer": ["A-c1", "P-t1", "B-s1"],
  };
  return { hw, policy, work, single: { compute: Wc, tile: Wt, stream: s1 }, failures, conditions, STREAM };
}

/** Predictions of every available model for every scenario. */
export function predictAll(protocol, cal) {
  const out = {};
  for (const sc of protocol.scenarios) {
    const scenario = toScenario(sc, cal.work);
    const pred = { [MODEL_A]: specSheet(sc, cal.single) };
    for (const m of Object.keys(cal.hw)) pred[m] = simulate(cal.hw[m], scenario, { policy: cal.policy[m] }).summary.makespan;
    out[sc.id] = pred;
  }
  return out;
}

/** Derived, human-readable hardware parameters of a calibrated Model B profile. */
export function derivedParameters(cal) {
  const h = cal.hw[MODEL_B];
  if (!h) return null;
  return {
    pSingleCUps: h.pSpeed[0],
    pAllCoreToSingleRatio: h.pSpeed.at(-1) / h.pSpeed[0],
    eToPSingleRatio: h.eCores ? h.eSpeed / h.pSpeed[0] : null,
    memoryBandwidthGBps: h.memoryBandwidth / 1e9,
    singleThreadStreamGBps: cal.STREAM / cal.single.stream / 1e9,
    bandwidthToSingleStreamRatio: h.memoryBandwidth / (cal.STREAM / cal.single.stream),
    singleThreadSeconds: cal.single,
  };
}
