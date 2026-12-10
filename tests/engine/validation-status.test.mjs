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
