// Cross-hardware evaluation for protocol simbly-v2-xplat-protocol-1.
//
//   node research/lab/xplat/analysis/evaluate.mjs device <imported-result-folder> [--out <dir>] [--allow-invalid]
//       Model A / Model B (+ secondary) on a device result. Writes evaluation.json + EVALUATION.md.
//   node research/lab/xplat/analysis/evaluate.mjs mac-reanalysis [--out <file.json>]
//       Same metrics for the existing Mac runs (protocol-2), read-only. Mac files are never modified.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, resolve, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { SIM_ENGINE_VERSION } from "../../../../engine/shared/des.mjs";
import { sha256File, median } from "../kit/node/common.mjs";
import { validateResultDir } from "../kit/node/validate-result.mjs";
import { observe, calibrate, calibrationSet, predictAll, derivedParameters, MODEL_A, MODEL_B, SECONDARY } from "./models.mjs";
import { errorSummary, concurrencyBucket, groupBy, repeatability, scenarioThreads } from "./metrics.mjs";
import { renderReport } from "./report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const XPLAT = resolve(HERE, "..");
export const V2 = resolve(XPLAT, "..");
export const REPO = resolve(V2, "..", "..");
export const REGISTERED_PROTOCOL = join(XPLAT, "protocol", "xplat-protocol-1.json");
const rel = (p) => relative(REPO, p);

/** Evaluate one session: calibrate on `training`, predict every scenario, summarise held-out errors. */
export function evaluateSession(protocol, runs, topo, training, { macRatios = null, cooldownMs = protocol.cooldownMs, calibrateOn = null } = {}) {
  const observed = observe(protocol, runs);
  const calObserved = calibrateOn ?? observed;
  const cal = calibrate(calObserved, topo, protocol, macRatios);
  const preds = predictAll(protocol, cal);
  const models = [MODEL_A, MODEL_B, ...SECONDARY].filter((m) => m === MODEL_A || cal.hw[m]);
  const trainingSet = new Set(training);
  const rows = protocol.scenarios.map((sc) => {
    const threads = scenarioThreads(sc);
    const measured = observed[sc.id].median;
    return {
      id: sc.id,
      family: sc.family,
      split: trainingSet.has(sc.id) ? "calibration" : "held-out",
      threads,
      concurrency: concurrencyBucket(threads, topo),
      measuredMedian: measured,
      measuredCv: observed[sc.id].cv,
      predicted: preds[sc.id],
      ape: Object.fromEntries(models.map((m) => [m, Math.abs(preds[sc.id][m] - measured) / measured])),
      signedPe: Object.fromEntries(models.map((m) => [m, (preds[sc.id][m] - measured) / measured])),
    };
  });
  const held = rows.filter((r) => r.split === "held-out");
  const asRows = (rs, m) => rs.map((r) => ({ id: r.id, measured: r.measuredMedian, predicted: r.predicted[m] }));
  const perModel = {};
  for (const m of models) {
    perModel[m] = {
      heldOut: errorSummary(asRows(held, m)),
      calibrationFit: errorSummary(asRows(rows.filter((r) => r.split === "calibration"), m)),
      byFamily: Object.fromEntries(Object.entries(groupBy(held, (r) => r.family)).map(([k, rs]) => [k, errorSummary(asRows(rs, m))])),
      byConcurrency: Object.fromEntries(Object.entries(groupBy(held, (r) => r.concurrency)).map(([k, rs]) => [k, errorSummary(asRows(rs, m))])),
    };
  }
  // Calibration cost: registered conditions x repetitions, measured seconds incl. cooldown.
  const metric = (r) => (r.pool ? r.pool.jobSeconds : r.makespan);
  const totalSeconds = runs.reduce((a, r) => a + metric(r), 0) + (runs.length * cooldownMs) / 1000;
  const calibrationCost = Object.fromEntries(
    Object.entries(cal.conditions)
      .filter(([m]) => models.includes(m))
      .map(([m, conds]) => {
        const rs = runs.filter((r) => conds.includes(r.scenario));
        const secs = rs.reduce((a, r) => a + metric(r), 0) + (rs.length * cooldownMs) / 1000;
        return [m, { conditions: conds, conditionCount: conds.length, runs: rs.length, measuredSeconds: secs, fractionOfSessionTime: secs / totalSeconds }];
      }),
  );
  return {
    observed,
    calibration: { hardware: cal.hw, policy: cal.policy, work: cal.work, single: cal.single, failures: cal.failures, derived: derivedParameters(cal) },
    rows,
    perModel,
    calibrationCost,
    repeatability: repeatability(protocol, observed, runs),
    sessionSeconds: totalSeconds,
  };
}

// ------------------------------------------------------------------ Mac re-analysis
export function macReanalysis() {
  const protoPath = join(V2, "measure", "protocol-v2.json");
  const protocol = JSON.parse(readFileSync(protoPath, "utf8"));
  const training = protocol.split.training;
  const out = { protocol: protocol.id, protocolSha256: sha256File(protoPath), runs: [] };
  for (const [name, role] of [
    ["measurements-m2-run1.json", "exploratory for M4 (M4 was designed after run 1)"],
    ["measurements-m2-run2.json", "confirmatory for M4 (protocol-2)"],
  ]) {
    const p = join(V2, "results", name);
    const data = JSON.parse(readFileSync(p, "utf8"));
    const env = data.environment.before;
    const topo = { P: env.performanceCores, E: env.efficiencyCores, logical: env.performanceCores + env.efficiencyCores };
    if (calibrationSet(topo.P, topo.E).join() !== training.join()) throw Error("generalised calibration rule does not reproduce the protocol-2 training set");
    const ev = evaluateSession(protocol, data.runs, topo, training);
    out.runs.push({ file: rel(p), sha256: sha256File(p), role, device: `${env.cpu} (${env.model})`, topology: topo, ...ev });
  }
  return out;
}

// ------------------------------------------------------------------ device evaluation
function resolveTopology(metadata, protocol) {
  const f = metadata.fields;
  const t = f.topology?.value;
  const reg = protocol.split.registeredFor;
  const vs = protocol.deviceUnderTest?.vendorSpec;
  if (t) {
    const topo = { P: t.performanceCores, E: t.efficiencyCores, logical: t.logicalProcessors };
    const matches = topo.P === reg.performanceCores && topo.E === reg.efficiencyCores;
    return { topo, source: "Measured", matchesRegistration: matches, multiClass: !!t.multiClass };
  }
  const phys = f.physicalCores?.value,
    logical = f.logicalProcessors?.value;
  if (vs && phys === vs.totalCores && logical === vs.totalThreads)
    return { topo: { P: vs.performanceCores, E: vs.efficiencyCores, logical }, source: "VendorSpec topology (measured totals match)", matchesRegistration: true };
  return { topo: null, source: "Unknown", matchesRegistration: false };
}

function telemetrySummary(rec) {
  const t = rec.telemetry ?? [];
  const temps = t.map((x) => x.temperatureC).filter((x) => x != null);
  const eff = t.map((x) => x.effectivePerformancePctSincePrev).filter((x) => x != null);
  return {
    samples: t.length,
    powerSources: [...new Set(t.map((x) => x.powerSource))],
    temperatureC: temps.length ? { min: Math.min(...temps), max: Math.max(...temps) } : null,
    effectivePerformancePct: eff.length ? { min: Math.min(...eff), median: median(eff), max: Math.max(...eff) } : null,
    passiveLimitedSamples: t.filter((x) => x.passiveLimited).length,
    thermalPauses: (rec.deviations ?? []).filter((d) => d.type === "thermal-pause"),
    preIdle: rec.preIdle ? { busyFraction: rec.preIdle.busyFraction, verdict: rec.preIdle.verdict } : null,
  };
}

/**
 * Validate an imported device folder. import-result.mjs adds import-record.json next to the sealed files;
 * the kit validator (sealed in kit-1.0.0, not edited) does not know it. Exactly that one error is dropped,
 * and only when the record is a genuine import record bound to this folder's manifest. Everything else stays strict.
 */
export function validateImported(resultDir) {
  const v = validateResultDir(resultDir, { protocolPath: REGISTERED_PROTOCOL });
  const recPath = join(resultDir, "import-record.json");
  const ERR = "file not covered by SHA256SUMS: import-record.json";
  if (!existsSync(recPath) || !v.errors.includes(ERR)) return v;
  let rec = null;
  try {
    rec = JSON.parse(readFileSync(recPath, "utf8"));
  } catch {}
  const bound = rec?.schema === "simbly-xplat-import-record-1" && existsSync(join(resultDir, "manifest.json")) && rec.manifestSha256 === sha256File(join(resultDir, "manifest.json"));
  if (!bound) return v;
  const errors = v.errors.filter((e) => e !== ERR);
  return { ...v, ok: errors.length === 0, errors, importRecord: { manifestBound: true, zipSha256: rec.zipSha256 ?? null } };
}

export function evaluateDevice(resultDir, { allowInvalid = false } = {}) {
  const protocol = JSON.parse(readFileSync(REGISTERED_PROTOCOL, "utf8"));
  const validation = validateImported(resultDir);
  if (!validation.ok && !allowInvalid) throw Error(`result failed validation:\n  ${validation.errors.join("\n  ")}`);
  const metadata = JSON.parse(readFileSync(join(resultDir, "metadata.json"), "utf8"));
  const topoInfo = resolveTopology(metadata, protocol);
  const registered = protocol.split.registeredCalibrationSet;
  const macRatios = protocol.models.secondary["B-ratio-transfer"].macRatios;
  const sessions = readdirSync(resultDir)
    .filter((f) => /^session-\d+\.measurement\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(resultDir, f), "utf8")));
  const status = [];
  let evaluable = true;
  if (!topoInfo.topo) {
    evaluable = false;
    status.push("NOT EVALUABLE: CPU topology Unknown and vendor-spec fallback conditions not met");
  } else if (!topoInfo.matchesRegistration || topoInfo.multiClass) {
    evaluable = false;
    status.push(`NOT EVALUABLE under this protocol: measured topology ${topoInfo.topo.P}P+${topoInfo.topo.E}E contradicts the registered ${protocol.split.registeredFor.performanceCores}P+${protocol.split.registeredFor.efficiencyCores}E; register a new protocol before evaluating models`);
  } else if (calibrationSet(topoInfo.topo.P, topoInfo.topo.E).join() !== registered.join()) {
    evaluable = false;
    status.push("NOT EVALUABLE: calibration rule does not give the registered calibration set");
  }
  const complete = sessions.filter((s) => s.status === "complete");
  const vsum = Object.fromEntries(validation.summary.sessions.map((s) => [s.index, s]));
  const perSession = {};
  // When not evaluable but the topology is known, sessions are still analysed with the rule-derived set and labelled exploratory.
  const training = topoInfo.topo ? (evaluable ? registered : calibrationSet(topoInfo.topo.P, topoInfo.topo.E)) : null;
  for (const s of complete) {
    if (!topoInfo.topo) break;
    perSession[s.session.index] = {
      role: s.session.role,
      conforming: !!vsum[s.session.index]?.conforming,
      telemetry: telemetrySummary(s),
      deviations: s.deviations,
      ...evaluateSession(protocol, s.runs, topoInfo.topo, training, { macRatios }),
    };
  }
  // Session-to-session transfer (not gating).
  const transfer = [];
  const idx = Object.keys(perSession).map(Number);
  for (const a of idx)
    for (const b of idx) {
      if (a === b) continue;
      const sa = complete.find((s) => s.session.index === a),
        sb = complete.find((s) => s.session.index === b);
      const ev = evaluateSession(protocol, sb.runs, topoInfo.topo, training, { macRatios, calibrateOn: observe(protocol, sa.runs) });
      transfer.push({ calibratedOn: a, testedOn: b, modelB: ev.perModel[MODEL_B]?.heldOut ?? null, modelA: ev.perModel[MODEL_A].heldOut });
    }
  // Acceptance (session 1 confirmatory).
  const s1 = perSession[1],
    s2 = perSession[2];
  const acc = protocol.acceptance;
  const B = s1?.perModel[MODEL_B]?.heldOut,
    A = s1?.perModel[MODEL_A]?.heldOut;
  const acceptance = {
    measurementValidity: { pass: !!(s1 && vsum[1]?.conforming && validation.ok), criterion: acc.measurementValidity },
    repeatability: {
      session1: s1 ? s1.repeatability.fractionCvAtMostThreshold : null,
      session2: s2 ? s2.repeatability.fractionCvAtMostThreshold : null,
      pass: !!s1 && s1.repeatability.fractionCvAtMostThreshold >= 0.9,
      windowsG3Evidence: !!s1 && !!s2 && s1.repeatability.fractionCvAtMostThreshold >= 0.9 && s2.repeatability.fractionCvAtMostThreshold >= 0.9,
      criterion: acc.repeatability,
    },
    crossDeviceModelValid: {
      medianApe: B?.medianApe ?? null,
      maxApe: B?.maxApe ?? null,
      calibrationFailure: s1?.calibration.failures[MODEL_B] ?? null,
      pass: !!B && B.medianApe <= 0.1 && B.maxApe <= 0.2,
      criterion: acc.crossDeviceModelValid,
    },
    contentionMatters: {
      modelAMedianApe: A?.medianApe ?? null,
      modelBMedianApe: B?.medianApe ?? null,
      ratio: A && B ? A.medianApe / B.medianApe : null,
      pass: !!A && !!B && A.medianApe >= 2 * B.medianApe,
      criterion: acc.contentionMatters,
    },
  };
  const gm = protocol.gateMapping.G5;
  let g5;
  if (!evaluable || !acceptance.measurementValidity.pass) g5 = { outcome: "measurement invalid or topology contradicts registration", statement: gm["measurement invalid or topology contradicts registration"] };
  else if (!acceptance.crossDeviceModelValid.pass) g5 = { outcome: "Model B fails (measurement valid)", statement: gm["Model B fails (measurement valid)"] };
  else if (!acceptance.repeatability.pass) g5 = { outcome: "repeatability fails, Model B passes", statement: gm["repeatability fails, Model B passes"] };
  else if (acceptance.contentionMatters.pass) g5 = { outcome: "all acceptance criteria pass", statement: gm["all acceptance criteria pass"] };
  else g5 = { outcome: "Model B passes, Model A not 2x worse", statement: "G5 PARTIAL EVIDENCE for transfer; contention modelling adds less than the registered 2x value on this device. G5 NOT PASSED." };

  const mac = macReanalysis();
  const macRun2 = mac.runs.find((r) => r.file.endsWith("run2.json"));
  return {
    schema: "simbly-xplat-evaluation-1",
    evaluatedAt: new Date().toISOString(),
    engine: SIM_ENGINE_VERSION,
    protocol: { id: protocol.id, sha256: sha256File(REGISTERED_PROTOCOL), file: rel(REGISTERED_PROTOCOL) },
    result: { folder: rel(resolve(resultDir)), label: basename(resultDir), manifestSha256: sha256File(join(resultDir, "manifest.json")) },
    validation: { ok: validation.ok, errors: validation.errors, warnings: validation.warnings },
    device: {
      cpu: metadata.fields.cpuModel?.value ?? null,
      os: validation.summary.os ?? null,
      topology: topoInfo,
      metadataFields: Object.fromEntries(Object.entries(metadata.fields).map(([k, v]) => [k, { value: v.value, status: v.status }])),
    },
    status: status.length ? status : ["EVALUABLE"],
    calibrationSetUsed: training,
    sessionsFound: sessions.map((s) => ({ index: s.session.index, status: s.status, abortReason: s.abortReason, runs: s.runs.length })),
    perSession,
    sessionTransfer: transfer,
    acceptance,
    g5,
    gatesUnchanged: protocol.gateMapping.unchangedGates,
    neverConcluded: protocol.gateMapping.neverConcluded,
    macComparison: macRun2
      ? {
          source: macRun2.file,
          role: "same-device validation (Apple M2, protocol-2 run 2, M4 = Model B structure)",
          derived: macRun2.calibration.derived,
          modelA: macRun2.perModel[MODEL_A].heldOut,
          modelB: macRun2.perModel[MODEL_B].heldOut,
          repeatability: macRun2.repeatability.fractionCvAtMostThreshold,
        }
      : null,
  };
}

// ------------------------------------------------------------------ CLI
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, ...rest] = process.argv.slice(2);
  const oi = rest.indexOf("--out");
  const outArg = oi >= 0 ? rest[oi + 1] : null;
  if (cmd === "mac-reanalysis") {
    const out = outArg ?? (a === "--out" ? rest[0] : null) ?? join(XPLAT, "results", "mac-m2-reanalysis.json");
    const r = macReanalysis();
    const slim = { schema: "simbly-xplat-mac-reanalysis-1", engine: SIM_ENGINE_VERSION, generatedAt: new Date().toISOString(), note: "Read-only re-analysis of the existing Mac measurements with the generalised cross-hardware code. Original files are unchanged.", ...r };
    writeFileSync(out, JSON.stringify(slim, null, 1) + "\n");
    for (const run of r.runs) {
      const B = run.perModel[MODEL_B].heldOut,
        A = run.perModel[MODEL_A].heldOut;
      console.log(`${run.file} [${run.role}]`);
      console.log(`  Model A median ${(A.medianApe * 100).toFixed(1)}% max ${(A.maxApe * 100).toFixed(1)}% | Model B median ${(B.medianApe * 100).toFixed(1)}% max ${(B.maxApe * 100).toFixed(1)}% MAE ${B.maeSeconds.toFixed(3)} s RMSE ${B.rmseSeconds.toFixed(3)} s bias ${(B.meanSignedPe * 100).toFixed(1)}%`);
    }
    console.log(`wrote ${rel(resolve(out))}`);
  } else if (cmd === "device" && a) {
    const ev = evaluateDevice(a, { allowInvalid: rest.includes("--allow-invalid") });
    const outDir = outArg ?? join(XPLAT, "results", "evaluations", basename(a));
    if (existsSync(join(outDir, "evaluation.json")) && !rest.includes("--overwrite")) throw Error(`${outDir}/evaluation.json exists; pass --overwrite or --out`);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "evaluation.json"), JSON.stringify(ev, null, 1) + "\n");
    writeFileSync(join(outDir, "EVALUATION.md"), renderReport(ev));
    console.log(ev.status.join("\n"));
    console.log(`G5: ${ev.g5.outcome}`);
    console.log(`wrote ${rel(resolve(outDir))}/evaluation.json and EVALUATION.md`);
  } else {
    console.error("usage: evaluate.mjs device <result-folder> [--out <dir>] [--allow-invalid] [--overwrite] | mac-reanalysis [--out <file>]");
    process.exit(2);
  }
}
