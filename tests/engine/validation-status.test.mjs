// The UI-facing validation status must agree with the registered evaluation results.
import test from "node:test";
import assert from "node:assert/strict";
import { readJson, sha256 } from "../helpers.mjs";

const st = readJson("data/validation-status.json").elements;
const m = readJson("research/results/evp1-measurement-evaluation.json");
const b = readJson("research/results/evp1-browser-evaluation.json");
const verdict = (pass) => (pass ? "pass" : "fail");

test("render statuses match EVP-1 measurement evaluation (V1–V3)", () => {
  assert.equal(st["render.taskCompletionReproduction"].status, verdict(m.V1.pass));
  assert.equal(st["render.repeatability"].status, verdict(m.V2.pass));
  assert.equal(st["render.measuredReplaySessionStability"].status, verdict(m.V3.pass));
  assert.equal(m.measurement.sha256, sha256(m.measurement.file), "evaluated file unchanged");
});

test("frame statuses match the judged EVP-1 browser run (V5–V7, V9)", () => {
  assert.equal(sha256(b.judgedRun.file), b.judgedRun.sha256, "judged browser run unchanged");
  assert.equal(st["frame.presentedTiming"].status, verdict(b["V5-frame-presentation"].pass));
  assert.equal(st["frame.inputLatency"].status, verdict(b["V6-input-latency"].pass));
  assert.equal(st["frame.synchronizedInput"].status, verdict(b["V7-synchronized-input"].pass));
  assert.equal(st["browser.limitHandling"].status, b["V9-browser-limit-handling"].vacuous ? "pass-vacuous" : verdict(b["V9-browser-limit-handling"].pass));
  const run = readJson(b.judgedRun.file);
  assert.equal(run.metrics.V6.pass, b["V6-input-latency"].pass);
  assert.equal(run.metrics.V5.pass, b["V5-frame-presentation"].pass);
});

test("frame statuses match the judged FX-1 run 1 (runner errors are not-judged, never pass)", () => {
  const r = readJson("research/results/fx1-browser-run1.json");
  assert.equal(r.judged, true);
  const map = { F1: "frame.equalMeanPacing", F2: "frame.multiScreenSelfLoad", F3: "frame.limitHandlingExecuted", F4: "frame.sequentialSameInput", F5: "frame.photonDisclosure" };
  for (const [k, e] of Object.entries(map)) {
    const c = r.criteria[k];
    const expected = c.verdict === "RUNNER-ERROR" ? "not-judged" : c.verdict === "INVALID" ? "invalid" : verdict(c.pass);
    assert.equal(st[e].status, expected, e);
  }
  assert.ok(r.criteria.F3.valid, "F3 warning path must actually execute in the judged run");
});

test("EVP-2 statuses match the first conforming EVP-2 attempt; EVP-1 verdicts stay", () => {
  const e = readJson("research/results/evp2-measurement-evaluation.json");
  assert.equal(sha256(e.measurement.file), e.measurement.sha256, "judged EVP-2 file unchanged");
  const first = e.attemptsConsidered.find((a) => a.conforming);
  assert.ok(e.measurement.file.endsWith(first.file), "judged attempt is the first conforming one");
  assert.equal(st["render.evp2"].status, "judged");
  assert.equal(st["render.evp2.taskCompletionReproduction"].status, verdict(e.V1.pass));
  assert.equal(st["render.evp2.repeatability"].status, verdict(e.V2.pass));
  assert.equal(st["render.evp2.sessionStability"].status, verdict(e.V3.pass));
  assert.equal(st["render.taskCompletionReproduction"].status, "fail", "EVP-1 V1 FAIL is never replaced");
  const reg = readJson("research/data/evidence/registry.json");
  const model = reg.records.find((r) => r.id === "model.r1.B");
  assert.equal(model.class, e.V1.pass ? "Modeled" : "Unknown");
  assert.match(model.classReason, /EVP-1 V1 FAIL/);
  for (const r of reg.records.filter((x) => x.source?.path === e.measurement.file)) assert.ok(e.V2.pass ? r.preference >= 1 : r.preference < 1, `${r.id} default only if V2 passes`);
});

test("FX-2 status matches its judged invocation; FX-1 F2 stays not-judged", () => {
  const r = readJson("research/results/fx2-browser-judged.json");
  const reg = readJson("research/validation/FX-2.REGISTRATION.json");
  assert.equal(sha256("research/validation/FX-2.protocol.json"), reg.sha256, "registered FX-2 protocol unchanged");
  assert.equal(r.protocol.sha256, reg.sha256);
  assert.equal(r.judged, true);
  assert.ok(r.setupAttempts.every((a) => a.ok), "judged invocation had verified setup on every screen");
  const e = st["frame.multiScreenSelfLoad.fx2"];
  assert.equal(e.judgedRunSha256, sha256("research/results/fx2-browser-judged.json"), "judged file unchanged");
  assert.equal(e.status, r.criteria.F2.verdict === "PASS" ? "pass" : r.criteria.F2.verdict === "FAIL" ? "fail" : "not-judged");
  assert.equal(st["frame.multiScreenSelfLoad"].status, "not-judged", "FX-1 F2 is never replaced");
});

test("EVP-3 status matches its evaluation; the EVP-1 V6 entry is left as it was", async () => {
  const { judgeL1, evaluate, statusElement } = await import("../../research/validation/evaluate-evp3.mjs");
  const reg = readJson("research/validation/EVP-3.REGISTRATION.json");
  assert.equal(sha256("research/validation/EVP-3.protocol.json"), reg.sha256, "registered EVP-3 protocol unchanged");
  assert.equal(reg.measurementsBeforeRegistration, 0);
  // The stored evaluation and the status element are exactly what the evaluation computes from the result files.
  const e = evaluate();
  assert.deepEqual(readJson("research/results/evp3-evaluation.json"), JSON.parse(JSON.stringify(e)));
  assert.deepEqual(st["frame.inputLatency.evp3"], JSON.parse(JSON.stringify(statusElement(e))));
  for (const i of e.invocationsWithoutVerdict) {
    const run = readJson(i.file);
    assert.equal(run.protocol.sha256, reg.sha256);
    assert.ok(Date.parse(run.ranAt) > Date.parse(reg.registeredAt), "every invocation ran after registration");
    // An invocation without a verdict keeps its cause and no latency value.
    assert.equal(run.verdict, "NO-VERDICT");
    assert.equal(run.lanes, undefined);
    assert.doesNotMatch(JSON.stringify(run), /latencyMedianMs/);
  }
  assert.ok(e.invocationsWithoutVerdict.length <= 2, "registered limit: two invocations");
  const L1 = e["L1-input-latency"];
  if (L1.verdict === "NOT-JUDGED") assert.equal(st["frame.inputLatency.evp3"].status, "not-judged");
  else {
    assert.equal(sha256(e.judgedRun.file), e.judgedRun.sha256, "judged EVP-3 run unchanged");
    assert.equal(st["frame.inputLatency.evp3"].status, verdict(L1.pass));
  }
  // EVP-1 V6 is never re-judged or replaced, and the service keeps reading that element.
  assert.deepEqual(st["frame.inputLatency"], {
    status: "fail",
    protocol: "simbly-v3-evp-1",
    criterion: "V6",
    action: "configured delay only; measured latency shown as not validated",
  });
  assert.equal(b["V6-input-latency"].pass, false);

  // L1 arithmetic on made-up numbers: [L, L + 2F + 2D + 4.2], both ends inclusive.
  const lane = (latencyMedianMs, addedLatencyMs = 0, meanFrameMs = 20) => ({ id: "x", addedLatencyMs, meanFrameMs, latencyMedianMs, latencySamples: 84 });
  assert.deepEqual(judgeL1([lane(64.2)], 10).lanes[0].window, [0, 64.2]);
  assert.equal(judgeL1([lane(64.2), lane(0)], 10).pass, true);
  assert.equal(judgeL1([lane(64.3)], 10).pass, false);
  assert.equal(judgeL1([lane(99.9, 100)], 10).pass, false);
  assert.equal(judgeL1([lane(164.2, 100), lane(64.3)], 10).pass, false, "every condition must be inside");
});
