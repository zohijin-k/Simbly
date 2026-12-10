// Calibrate candidate models on training scenarios only, predict held-out scenarios,
// and evaluate the pre-registered acceptance criteria.
// Usage: node research/lab/analysis/validate.mjs <protocol.json> <out.json> <measurements.json>...
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { simulate, SIM_ENGINE_VERSION } from "../../../engine/shared/des.mjs";

const [protocolPath, outPath, ...measurementPaths] = process.argv.slice(2);
if (!measurementPaths.length) {
  console.error("usage: validate.mjs <protocol> <out> <measurements...>");
  process.exit(2);
}
const protocol = JSON.parse(readFileSync(protocolPath, "utf8"));
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

const median = (a) => {
  const s = [...a].sort((x, y) => x - y),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const cv = (a) => {
  const m = mean(a);
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) / m;
};

function analyseRun(measurementPath) {
  const data = JSON.parse(readFileSync(measurementPath, "utf8"));
  const metric = (r) => (r.pool ? r.pool.jobSeconds : r.makespan);
  const observed = {};
  for (const sc of protocol.scenarios) {
    const xs = data.runs.filter((r) => r.scenario === sc.id).map(metric);
    if (xs.length !== protocol.repetitions)
      throw Error(`${sc.id}: expected ${protocol.repetitions} runs, got ${xs.length}`);
    // Throughput view (used by M4 calibration): per-run sum of task rates in units/s.
    const rateSums = data.runs
      .filter((r) => r.scenario === sc.id && r.tasks.length)
      .map((r) => r.tasks.reduce((a, t) => a + 1 / t.duration, 0));
    observed[sc.id] = {
      values: xs,
      median: median(xs),
      cv: cv(xs),
      rateSumMedian: rateSums.length ? median(rateSums) : null,
    };
  }
  return { data, observed };
}

// ------------------------------------------------------------ calibration
const STREAM_BYTES = protocol.units.stream.bytes * protocol.units.stream.passes;
function calibrate(o) {
  const Wc = o["A-c1"].median,
    Wt = o["P-t1"].median,
    m4 = o["A-c4"].median,
    m8 = o["A-c8"].median,
    s1 = o["B-s1"].median,
    s8 = o["B-s8"].median;
  const p1 = 1 / Wc,
    p4 = 1 / m4;
  const interp = (i) => p1 + ((p4 - p1) * i) / 3;
  const base = {
    pCores: 4,
    eCores: 4,
    streamRatePerSpeed: STREAM_BYTES / s1 / p1,
    memoryBandwidth: (8 * STREAM_BYTES) / s8,
  };
  const pSpeed = [0, 1, 2, 3].map(interp);
  const work = { compute: 1, tile: Wt / Wc, stream: STREAM_BYTES };
  const hw = {
    "M1-homogeneous-ps": {
      ...base,
      pCores: 8,
      eCores: 0,
      pSpeed: Array(8).fill(p1),
      eSpeed: 0,
      memoryBandwidth: null,
    },
    "M2-hetero-static": { ...base, pSpeed, eSpeed: 1 / m8 },
    "M3-hetero-dvfs-bw": { ...base, pSpeed, eSpeed: (8 / m8 - 4 * p4) / 4 },
  };
  // M4 (protocol 2): throughput-based calibration of the same allocation model.
  const q1 = p1,
    q4 = o["A-c4"].rateSumMedian / 4,
    q8 = o["A-c8"].rateSumMedian;
  hw["M4-hetero-throughput-bw"] = {
    ...base,
    pSpeed: [0, 1, 2, 3].map((i) => q1 + ((q4 - q1) * i) / 3),
    eSpeed: (q8 - 4 * q4) / 4,
    memoryBandwidth: o["B-s8"].rateSumMedian * STREAM_BYTES,
  };
  // Post-hoc ablations (NOT pre-registered): remove one feature of M3 at a time.
  hw["ablation-M3-no-dvfs"] = {
    ...base,
    pSpeed: Array(4).fill(p1),
    eSpeed: (8 / m8 - 4 * p1) / 4,
  };
  hw["ablation-M3-no-bandwidth"] = { ...hw["M3-hetero-dvfs-bw"], memoryBandwidth: null };
  const policy = {
    "M1-homogeneous-ps": "fairShare",
    "M2-hetero-static": "static",
    "M3-hetero-dvfs-bw": "fairShare",
    "M4-hetero-throughput-bw": "fairShare",
    "ablation-M3-no-dvfs": "fairShare",
    "ablation-M3-no-bandwidth": "fairShare",
  };
  for (const [k, h] of Object.entries(hw)) {
    h.id = k;
    h.evidence = "Calibrated from training scenarios";
  }
  return { hw, policy, work, single: { compute: Wc, tile: Wt, stream: s1 } };
}

const KIND = { compute: "compute", tile: "compute", stream: "stream" };
function toScenario(sc, work) {
  const jobs = [],
    background = [];
  for (const t of sc.tasks ?? [])
    jobs.push({ id: `${t.kind}`, kind: KIND[t.kind], tiles: t.count, workers: t.count, tileWork: work[t.kind] });
  if (sc.pool)
    jobs.push({ id: "job", kind: KIND[sc.pool.kind], tiles: sc.pool.tiles, workers: sc.pool.workers, tileWork: work[sc.pool.kind] });
  for (const b of sc.background ?? [])
    background.push({ id: `bg-${b.kind}`, kind: KIND[b.kind], threads: b.count });
  return { jobs, background };
}
function specSheet(sc, single) {
  // M0: no contention. Each task takes its own single-thread time.
  const xs = (sc.tasks ?? []).map((t) => single[t.kind]);
  if (sc.pool) xs.push(Math.ceil(sc.pool.tiles / sc.pool.workers) * single[sc.pool.kind]);
  return Math.max(...xs);
}

function evaluate(observed, cal) {
  const training = new Set(protocol.split.training);
  const models = ["M0-spec-sheet", ...Object.keys(cal.hw)];
  const rows = protocol.scenarios.map((sc) => {
    const scenario = toScenario(sc, cal.work);
    const pred = { "M0-spec-sheet": specSheet(sc, cal.single) };
    for (const m of Object.keys(cal.hw))
      pred[m] = simulate(cal.hw[m], scenario, { policy: cal.policy[m] }).summary.makespan;
    const obs = observed[sc.id].median;
    return {
      id: sc.id,
      family: sc.family,
      split: training.has(sc.id) ? "training" : "held-out",
      measuredMedian: obs,
      measuredCv: observed[sc.id].cv,
      predicted: pred,
      ape: Object.fromEntries(models.map((m) => [m, Math.abs(pred[m] - obs) / obs])),
    };
  });
  const held = rows.filter((r) => r.split === "held-out");
  const summary = Object.fromEntries(
    models.map((m) => {
      const e = held.map((r) => r.ape[m]);
      return [m, { heldOutMedianApe: median(e), heldOutMeanApe: mean(e), heldOutMaxApe: Math.max(...e), worst: held[e.indexOf(Math.max(...e))].id }];
    }),
  );
  const byFamily = {};
  for (const r of held) (byFamily[r.family] ??= []).push(r.ape[protocol.primaryModel]);
  return {
    rows,
    summary,
    primaryByFamily: Object.fromEntries(
      Object.entries(byFamily).map(([f, e]) => [f, { n: e.length, medianApe: median(e), maxApe: Math.max(...e) }]),
    ),
  };
}

function acceptance(observed, ev) {
  const cvs = Object.values(observed).map((o) => o.cv);
  const repeatFrac = cvs.filter((c) => c <= 0.05).length / cvs.length;
  const p = ev.summary[protocol.primaryModel],
    m0 = ev.summary["M0-spec-sheet"];
  return {
    repeatability: { fractionCvAtMost5pct: repeatFrac, maxCv: Math.max(...cvs), pass: repeatFrac >= 0.9 },
    singleMachineModelValid: {
      medianApe: p.heldOutMedianApe,
      maxApe: p.heldOutMaxApe,
      pass: p.heldOutMedianApe <= 0.1 && p.heldOutMaxApe <= 0.2,
    },
    contentionMatters: {
      primaryMedianApe: p.heldOutMedianApe,
      specSheetMedianApe: m0.heldOutMedianApe,
      improvement: m0.heldOutMedianApe / p.heldOutMedianApe,
      pass: m0.heldOutMedianApe >= 2 * p.heldOutMedianApe,
    },
    crossHardware: { pass: false, status: "NOT EVALUABLE", reason: "Only one machine measured." },
  };
}

const runs = measurementPaths.map((p) => ({ path: p, sha256: sha(p), ...analyseRun(p) }));
const results = runs.map((r) => {
  const cal = calibrate(r.observed);
  const ev = evaluate(r.observed, cal);
  return {
    measurement: r.path,
    measurementSha256: r.sha256,
    environment: r.data.environment,
    calibration: {
      singleThreadSeconds: cal.single,
      work: cal.work,
      hardware: cal.hw[protocol.primaryModel],
      derived: {
        eToPSingleRatio: cal.hw[protocol.primaryModel].eSpeed / cal.hw[protocol.primaryModel].pSpeed[0],
        pAllCoreToSingleRatio: cal.hw[protocol.primaryModel].pSpeed[3] / cal.hw[protocol.primaryModel].pSpeed[0],
        memoryBandwidthGBps: cal.hw[protocol.primaryModel].memoryBandwidth / 1e9,
        singleThreadStreamGBps: STREAM_BYTES / cal.single.stream / 1e9,
      },
      allModels: cal.hw,
    },
    ...ev,
    acceptance: acceptance(r.observed, ev),
  };
});

// Cross-run transfer (same machine, different session): calibrate on run i, test on run j.
const transfer = [];
for (let i = 0; i < runs.length; i++)
  for (let j = 0; j < runs.length; j++) {
    if (i === j) continue;
    const ev = evaluate(runs[j].observed, calibrate(runs[i].observed));
    transfer.push({ calibratedOn: runs[i].path, testedOn: runs[j].path, primary: ev.summary[protocol.primaryModel] });
  }

const out = {
  schema: "simbly-v2-validation-1",
  engine: SIM_ENGINE_VERSION,
  protocol: protocol.id,
  protocolSha256: sha(protocolPath),
  primaryModel: protocol.primaryModel,
  results,
  sameMachineSessionTransfer: transfer,
};
writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
for (const r of results) {
  console.log(`\n== ${r.measurement}`);
  console.log("derived", JSON.stringify(r.calibration.derived));
  for (const [m, s] of Object.entries(r.summary))
    console.log(m.padEnd(26), "median", (s.heldOutMedianApe * 100).toFixed(1) + "%", "max", (s.heldOutMaxApe * 100).toFixed(1) + "%", s.worst);
  console.log("acceptance", JSON.stringify(r.acceptance));
}
for (const t of transfer) console.log("transfer", t.calibratedOn, "->", t.testedOn, (t.primary.heldOutMedianApe * 100).toFixed(1) + "%", (t.primary.heldOutMaxApe * 100).toFixed(1) + "%");
