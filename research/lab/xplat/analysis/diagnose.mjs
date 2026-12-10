// Post-hoc diagnostics for an evaluated device result (protocol simbly-v2-xplat-protocol-1).
//
//   node research/lab/xplat/analysis/diagnose.mjs <imported-result-folder> [--out <file.json>]
//
// EXPLORATORY. NOT JUDGED. Nothing here changes the registered acceptance result in evaluation.json.
// Model definitions and calibration recipes are imported unchanged from models.mjs; this file only
//   1. re-runs the registered Model A/B on run subsets (telemetry-gap sensitivity, leave-one-repetition-out),
//   2. tabulates measured vs Model B memory-stream throughput, SMT-range and repeatability outliers,
//   3. reads the Mac protocol-2 re-analysis for side-by-side family errors.
// Subsets have fewer than the registered 5 repetitions per scenario, so they are sensitivity checks only.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { join, resolve, basename, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { median, cv } from "../kit/node/common.mjs";
import { calibrate, predictAll, MODEL_A, MODEL_B } from "./models.mjs";
import { errorSummary } from "./metrics.mjs";
import { XPLAT, REPO, REGISTERED_PROTOCOL, validateImported } from "./evaluate.mjs";

const metric = (r) => (r.pool ? r.pool.jobSeconds : r.makespan);

/** Like models.observe() but accepts any (>=1) number of repetitions per scenario. */
export function observeSubset(protocol, runs) {
  const out = {};
  for (const sc of protocol.scenarios) {
    const rs = runs.filter((r) => r.scenario === sc.id);
    if (!rs.length) throw Error(`${sc.id}: no runs left in subset`);
    const xs = rs.map(metric);
    const rateSums = rs.filter((r) => r.tasks.length).map((r) => r.tasks.reduce((a, t) => a + 1 / t.duration, 0));
    out[sc.id] = { values: xs, n: xs.length, median: median(xs), cv: xs.length > 1 ? cv(xs) : null, rateSumMedian: rateSums.length ? median(rateSums) : null };
  }
  return out;
}

/** Registered Model A/B held-out errors on a run subset (same calibration set and recipe). */
export function heldOutOnSubset(protocol, runs, topo, training) {
  const o = observeSubset(protocol, runs);
  const cal = calibrate(o, topo, protocol);
  const preds = predictAll(protocol, cal);
  const held = protocol.scenarios.filter((s) => !training.includes(s.id));
  const rows = (m) => held.map((s) => ({ id: s.id, measured: o[s.id].median, predicted: preds[s.id][m] }));
  const cvs = protocol.scenarios.map((s) => o[s.id].cv).filter((x) => x != null);
  return {
    runs: runs.length,
    modelB: cal.hw[MODEL_B] ? errorSummary(rows(MODEL_B)) : { failure: cal.failures[MODEL_B] },
    modelA: errorSummary(rows(MODEL_A)),
    fractionCvAtMost5: cvs.length ? cvs.filter((x) => x <= 0.05).length / cvs.length : null,
    passesRegisteredThresholds: !!cal.hw[MODEL_B] && errorSummary(rows(MODEL_B)).medianApe <= 0.1 && errorSummary(rows(MODEL_B)).maxApe <= 0.2,
  };
}

const slim = (h) => (h.modelB.failure ? h : { runs: h.runs, modelB: pick(h.modelB), modelA: pick(h.modelA), fractionCvAtMost5: h.fractionCvAtMost5, passesRegisteredThresholds: h.passesRegisteredThresholds });
const pick = (s) => ({ medianApe: s.medianApe, maxApe: s.maxApe, worst: s.worst, meanSignedPe: s.meanSignedPe });

export function diagnose(resultDir) {
  const protocol = JSON.parse(readFileSync(REGISTERED_PROTOCOL, "utf8"));
  const v = validateImported(resultDir);
  if (!v.ok) throw Error(`result failed validation: ${v.errors.join("; ")}`);
  const evalPath = join(XPLAT, "results", "evaluations", basename(resultDir), "evaluation.json");
  const ev = JSON.parse(readFileSync(evalPath, "utf8"));
  const topo = ev.device.topology.topo;
  const training = ev.calibrationSetUsed;
  const STREAM = protocol.units.stream.bytes * protocol.units.stream.passes;
  const sessions = readdirSync(resultDir)
    .filter((f) => /^session-\d+\.measurement\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(resultDir, f), "utf8")));
  const out = {
    schema: "simbly-xplat-diagnostics-1",
    status: "EXPLORATORY - NOT JUDGED. Registered acceptance is evaluation.json only.",
    generatedAt: new Date().toISOString(),
    result: relative(REPO, resolve(resultDir)),
    evaluation: relative(REPO, evalPath),
    sessions: {},
  };
  for (const s of sessions) {
    const idx = s.session.index;
    const runs = s.runs;
    const d = {};
    // 1. telemetry gaps: runs whose following safety sample is missing, and the conservative window up to the next recorded sample.
    const gaps = (s.deviations ?? []).filter((x) => x.type === "telemetry-missing");
    if (gaps.length) {
      const every = protocol.safety.telemetryEveryRuns;
      const sampled = (s.telemetry ?? []).filter((t) => !t.pause).map((t) => t.afterOrder);
      d.telemetryGap = gaps.map((g) => {
        const prevSample = Math.max(-1, ...sampled.filter((o) => o < g.afterOrder));
        const nextSample = Math.min(...sampled.filter((o) => o > g.afterOrder));
        const strict = runs.filter((r) => r.order > g.afterOrder - every && r.order <= g.afterOrder);
        const conservative = runs.filter((r) => r.order > prevSample && r.order <= nextSample);
        const next = s.telemetry.find((t) => t.afterOrder === nextSample);
        return {
          missingAfterOrder: g.afterOrder,
          previousSampleAfterOrder: prevSample < 0 ? "none in this session (last sample = previous session end / pre-session)" : prevSample,
          nextSample: next ? { afterOrder: next.afterOrder, t: next.t, powerSource: next.powerSource, batteryPercent: next.batteryPercent, temperatureC: next.temperatureC } : null,
          strictWindowRuns: strict.map((r) => ({ order: r.order, scenario: r.scenario, rep: r.rep, value: metric(r) })),
          conservativeWindowOrders: [conservative[0]?.order, conservative.at(-1)?.order],
          sensitivity: {
            allRuns: slim(heldOutOnSubset(protocol, runs, topo, training)),
            excludeStrictWindow: slim(heldOutOnSubset(protocol, runs.filter((r) => !strict.includes(r)), topo, training)),
            excludeConservativeWindow: slim(heldOutOnSubset(protocol, runs.filter((r) => !conservative.includes(r)), topo, training)),
          },
          strictWindowValuesVsScenarioMedian: strict.map((r) => {
            const others = runs.filter((x) => x.scenario === r.scenario && x !== r).map(metric);
            return { order: r.order, scenario: r.scenario, ratioToOtherRepsMedian: metric(r) / median(others) };
          }),
        };
      });
    }
    // 2. leave-one-repetition-out robustness of the registered Model B result.
    d.leaveOneRepOut = [...Array(protocol.repetitions).keys()].map((rep) => ({ droppedRep: rep, ...slim(heldOutOnSubset(protocol, runs.filter((r) => r.rep !== rep), topo, training)) }));
    const maxes = d.leaveOneRepOut.map((x) => x.modelB.maxApe),
      meds = d.leaveOneRepOut.map((x) => x.modelB.medianApe);
    d.leaveOneRepOutRange = { modelBMedianApe: [Math.min(...meds), Math.max(...meds)], modelBMaxApe: [Math.min(...maxes), Math.max(...maxes)], anySubsetPasses: d.leaveOneRepOut.some((x) => x.passesRegisteredThresholds) };
    // 3. memory-stream throughput curve (aggregate = n x bytes / makespan).
    const per = ev.perSession[idx];
    d.streamThroughput = protocol.scenarios
      .filter((sc) => sc.id.startsWith("B-s"))
      .map((sc) => {
        const n = sc.tasks[0].count;
        const row = per.rows.find((r) => r.id === sc.id);
        const durs = runs.filter((r) => r.scenario === sc.id).map((r) => r.tasks.map((t) => t.duration));
        const spread = durs.map((ds) => Math.max(...ds) / Math.min(...ds));
        return {
          id: sc.id,
          streams: n,
          split: row.split,
          measuredAggregateGBps: (n * STREAM) / row.measuredMedian / 1e9,
          modelBAggregateGBps: (n * STREAM) / row.predicted[MODEL_B] / 1e9,
          measuredScalingVsLinear: (n * STREAM) / row.measuredMedian / 1e9 / (((STREAM / per.observed["B-s1"].median) * n) / 1e9),
          medianTaskDurationSpread: median(spread),
          modelBSignedPe: row.signedPe[MODEL_B],
        };
      });
    // 4. SMT range and oversubscription (Model B treats only physical cores as cores).
    d.smtRange = ["A-c8", "A-c10", "A-c12", "A-c16"].map((id) => {
      const row = per.rows.find((r) => r.id === id);
      return { id, threads: row.threads, measured: row.measuredMedian, modelB: row.predicted[MODEL_B], signedPe: row.signedPe[MODEL_B] };
    });
    // 5. repeatability outliers: scenarios with CV > 5% and the run order of their most deviating repetition.
    d.repeatabilityOutliers = protocol.scenarios
      .filter((sc) => per.observed[sc.id].cv > 0.05)
      .map((sc) => {
        const rs = runs.filter((r) => r.scenario === sc.id);
        const m = per.observed[sc.id].median;
        const worst = rs.reduce((a, r) => (Math.abs(metric(r) / m - 1) > Math.abs(metric(a) / m - 1) ? r : a));
        const rest = rs.filter((r) => r !== worst).map(metric);
        return { id: sc.id, split: training.includes(sc.id) ? "calibration" : "held-out", cv: per.observed[sc.id].cv, cvWithoutWorst: cv(rest), worst: { order: worst.order, rep: worst.rep, ratioToMedian: metric(worst) / m } };
      });
    out.sessions[idx] = d;
  }
  // 6. Mac protocol-2 run 2 family errors (same-device validation; read from the existing re-analysis file).
  const mac = JSON.parse(readFileSync(join(XPLAT, "results", "mac-m2-reanalysis.json"), "utf8")).runs.find((r) => r.file.endsWith("run2.json"));
  const fam = (perModel) => Object.fromEntries(Object.entries(perModel.byFamily).map(([k, s]) => [k, { n: s.n, medianApe: s.medianApe, maxApe: s.maxApe, meanSignedPe: s.meanSignedPe }]));
  out.familyComparison = {
    note: "Mac = same-device validation (protocol-2 run 2). Device = cross-device calibrated prediction. Different questions; not pooled.",
    macRun2ModelB: fam(mac.perModel[MODEL_B]),
    deviceSession1ModelB: fam(ev.perSession[1].perModel[MODEL_B]),
    deviceSession2ModelB: ev.perSession[2] ? fam(ev.perSession[2].perModel[MODEL_B]) : null,
    macStreamThroughput: mac.rows
      .filter((r) => r.id.startsWith("B-s"))
      .map((r) => {
        const n = Number(r.id.slice(3));
        return { id: r.id, measuredAggregateGBps: (n * STREAM) / r.measuredMedian / 1e9, measuredScalingVsLinear: ((n * STREAM) / r.measuredMedian / ((STREAM / mac.observed["B-s1"].median) * n)), modelBSignedPe: r.signedPe[MODEL_B] };
      }),
  };
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, ...rest] = process.argv.slice(2);
  if (!dir) {
    console.error("usage: diagnose.mjs <imported-result-folder> [--out <file.json>]");
    process.exit(2);
  }
  const oi = rest.indexOf("--out");
  const out = oi >= 0 ? rest[oi + 1] : join(XPLAT, "results", "evaluations", basename(dir), "diagnostics.json");
  const d = diagnose(dir);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(d, null, 1) + "\n");
  console.log(`wrote ${relative(REPO, resolve(out))} (${d.status})`);
}
