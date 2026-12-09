// Cross-hardware analysis pipeline tests (Mac re-analysis + SYNTHETIC fixtures).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { macReanalysis, evaluateDevice, evaluateSession } from "../analysis/evaluate.mjs";
import { MODEL_A, MODEL_B } from "../analysis/models.mjs";
import { errorSummary, concurrencyBucket, spearman } from "../analysis/metrics.mjs";
import { renderReport } from "../analysis/report.mjs";
import { syntheticRuns, syntheticMetadata, writeSyntheticResult, SYNTH_HW, REGISTERED, XPLAT } from "./helpers.mjs";

const V2 = join(XPLAT, "..");
const tmp = () => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "xplat-test-"));
const proto = JSON.parse(readFileSync(REGISTERED, "utf8"));

test("generalised code reproduces the published protocol-2 numbers exactly (Mac run 2)", () => {
  const v = JSON.parse(readFileSync(join(V2, "results", "validation-run2.json"), "utf8")).results[0].summary;
  const run2 = macReanalysis().runs.find((r) => r.file.endsWith("run2.json"));
  const map = { [MODEL_A]: "M0-spec-sheet", [MODEL_B]: "M4-hetero-throughput-bw", "M1-logical-homogeneous": "M1-homogeneous-ps", "M2-static-placement": "M2-hetero-static" };
  for (const [a, b] of Object.entries(map)) {
    const s = run2.perModel[a].heldOut;
    assert.equal(s.medianApe, v[b].heldOutMedianApe, a);
    assert.equal(s.maxApe, v[b].heldOutMaxApe, a);
    assert.equal(s.worst, v[b].worst, a);
  }
  assert.equal(run2.repeatability.fractionCvAtMostThreshold, 0.9642857142857143);
});

test("Model B recovers a known synthetic 2P+8E device from the 6 registered conditions", () => {
  const runs = syntheticRuns(proto, 1);
  const ev = evaluateSession(proto, runs, { P: 2, E: 8, logical: 12 }, proto.split.registeredCalibrationSet, { macRatios: proto.models.secondary["B-ratio-transfer"].macRatios });
  const hw = ev.calibration.hardware[MODEL_B];
  for (let i = 0; i < 2; i++) assert.ok(Math.abs(hw.pSpeed[i] - SYNTH_HW.pSpeed[i]) < 1e-9, `pSpeed[${i}]`);
  assert.ok(Math.abs(hw.eSpeed - SYNTH_HW.eSpeed) < 1e-9);
  assert.ok(Math.abs(hw.memoryBandwidth - SYNTH_HW.memoryBandwidth) / SYNTH_HW.memoryBandwidth < 1e-9);
  assert.ok(ev.perModel[MODEL_B].heldOut.maxApe < 1e-9, "structure-consistent truth -> zero held-out error");
  assert.equal(ev.perModel[MODEL_B].heldOut.n, 22);
  assert.ok(ev.perModel[MODEL_A].heldOut.medianApe > 0.05, "independent baseline ignores contention");
  // Logical processors are never Model B cores.
  assert.equal(hw.pCores + hw.eCores, 10);
  assert.equal(ev.calibration.hardware["M1-logical-homogeneous"].pCores, 12);
  assert.equal(ev.calibrationCost[MODEL_B].runs, 30);
  assert.equal(ev.calibrationCost[MODEL_A].conditionCount, 3);
});

test("metrics: error summary, concurrency buckets, Spearman", () => {
  const s = errorSummary([
    { id: "a", measured: 1, predicted: 1.1 },
    { id: "b", measured: 2, predicted: 1.8 },
    { id: "c", measured: 1, predicted: 1 },
  ]);
  assert.ok(Math.abs(s.medianApe - 0.1) < 1e-12);
  assert.ok(Math.abs(s.maxApe - 0.1) < 1e-12);
  assert.ok(Math.abs(s.maeSeconds - 0.1) < 1e-12);
  assert.ok(Math.abs(s.rmseSeconds - Math.sqrt((0.01 + 0.04) / 3)) < 1e-12);
  assert.ok(Math.abs(s.meanSignedPe - 0) < 1e-12);
  const t = { P: 2, E: 8, logical: 12 };
  assert.match(concurrencyBucket(2, t), /<= P/);
  assert.match(concurrencyBucket(10, t), /physical/);
  assert.match(concurrencyBucket(12, t), /SMT/);
  assert.match(concurrencyBucket(16, t), /oversubscribed/);
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
});

test("device evaluation on a synthetic result: acceptance, G5 mapping, report", () => {
  const d = tmp();
  try {
    writeSyntheticResult(join(d, "win-synthetic"));
    const ev = evaluateDevice(join(d, "win-synthetic"));
    assert.deepEqual(ev.status, ["EVALUABLE"]);
    assert.equal(ev.device.topology.source, "Measured");
    assert.ok(ev.acceptance.measurementValidity.pass);
    assert.ok(ev.acceptance.crossDeviceModelValid.pass);
    assert.ok(ev.acceptance.contentionMatters.pass);
    assert.equal(ev.g5.outcome, "all acceptance criteria pass");
    assert.match(ev.g5.statement, /NOT PASSED/, "G5 can never pass from this protocol");
    assert.equal(ev.sessionTransfer.length, 2);
    const md = renderReport(ev);
    assert.match(md, /해석 \(분석자 작성\)/);
    assert.match(md, /Model B 교차 장비/);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("topology fallback and contradiction rules follow the protocol", () => {
  const d = tmp();
  try {
    writeSyntheticResult(join(d, "a"), { label: "a", metadata: syntheticMetadata({ topology: null, physical: 10, logical: 12 }) });
    const a = evaluateDevice(join(d, "a"));
    assert.match(a.device.topology.source, /VendorSpec/);
    assert.deepEqual(a.status, ["EVALUABLE"]);

    writeSyntheticResult(join(d, "b"), { label: "b", metadata: syntheticMetadata({ topology: null, physical: 8, logical: 8 }) });
    const b = evaluateDevice(join(d, "b"));
    assert.match(b.status[0], /NOT EVALUABLE/);
    assert.equal(b.g5.outcome, "measurement invalid or topology contradicts registration");

    writeSyntheticResult(join(d, "c"), { label: "c", metadata: syntheticMetadata({ topology: { P: 4, E: 4 }, physical: 8, logical: 12 }) });
    const c = evaluateDevice(join(d, "c"));
    assert.match(c.status[0], /contradicts the registered 2P\+8E/);
    assert.ok(!c.acceptance.crossDeviceModelValid.pass || c.g5.outcome.startsWith("measurement invalid"));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("Model B failure is reported, not hidden (non-positive E speed)", () => {
  // Device whose A-c10 throughput is LOWER than 2 P cores alone: impossible for Model B.
  const runs = syntheticRuns(proto, 1).map((r) => {
    if (r.scenario !== "A-c10") return r;
    const tasks = r.tasks.map((t) => ({ ...t, end: t.end * 20, duration: t.duration * 20 }));
    return { ...r, tasks, makespan: Math.max(...tasks.map((t) => t.end)) };
  });
  const ev = evaluateSession(proto, runs, { P: 2, E: 8, logical: 12 }, proto.split.registeredCalibrationSet);
  assert.match(ev.calibration.failures[MODEL_B], /non-positive E-core speed/);
  assert.equal(ev.perModel[MODEL_B], undefined);
});
