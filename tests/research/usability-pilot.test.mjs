import test from "node:test";
import assert from "node:assert/strict";
import {
  newPilot,
  taskForm,
  scoreAnswers,
  submitPilotAnswers,
  logPilotEvent,
  finishPilot,
  validPilot,
  analysis,
  pilotCsv,
  QUESTION_FORMS,
  exposureComplete,
  formsFor,
  PILOT_V1,
  PILOT_VERSION,
  REQUIRED_EXPOSURE,
} from "../../research/engine/usability/pilot.mjs";
import {
  cleanPilot,
  mergePilotRecords,
} from "../../research/web/components/pilot-store.js";
const start = (mode = "rehearsal", seed = 1, id = "p-test-00000001") =>
  newPilot({
    id,
    mode,
    seed,
    startedAt: "2026-12-07T09:00:00Z",
    consent: true,
    requirementsVersion: "2026-12-02.1",
    catalogCheckedAt: "2026-12-02",
  });
const answers = (form, correct = true, protocol = PILOT_VERSION) =>
  Object.fromEntries(
    formsFor(protocol)[form].map(([id, , , key]) => [
      id,
      correct ? key : "unknown",
    ]),
  );
function done(mode = "rehearsal", id = "p-test-00000001", correctAfter = true) {
  let s = start(mode, 1, id);
  s = submitPilotAnswers(s, "before", answers(s.formOrder[0], false), 2000);
  for (const [i, event] of REQUIRED_EXPOSURE.entries())
    s = logPilotEvent(s, event, (i + 1) * 1000);
  s.phase = "after";
  s = submitPilotAnswers(
    s,
    "after",
    answers(s.formOrder[1], correctAfter),
    3000,
  );
  return finishPilot(s, {
    decision: { choice: "unsure", reason: "requirements" },
    feedback: { ease: 4, confidence: 3, friction: "wording" },
    completedAt: "2026-12-07T09:05:00Z",
  });
}
test("session requires explicit consent and does not contain personal identifiers", () => {
  assert.throws(() =>
    newPilot({
      id: "p-test-00000001",
      mode: "participant",
      seed: 1,
      startedAt: new Date().toISOString(),
      consent: false,
    }),
  );
  const s = start();
  assert.equal(validPilot(s), true);
  for (const key of ["name", "email", "ip", "userAgent", "freeText"])
    assert.equal(key in s, false);
});
test("parallel question forms and option order are reproducible from a recorded seed", () => {
  assert.deepEqual(taskForm("A", 42), taskForm("A", 42));
  assert.notDeepEqual(taskForm("A", 42), taskForm("A", 43));
  assert.deepEqual(
    new Set(taskForm("A", 1).map((x) => x.id)),
    new Set(taskForm("B", 1).map((x) => x.id)),
  );
  assert.deepEqual(start("rehearsal", 1).formOrder, ["A", "B"]);
  assert.deepEqual(start("rehearsal", 2).formOrder, ["B", "A"]);
});
test("incomplete or unknown input values are not completed responses", () => {
  const s = start();
  assert.throws(() => submitPilotAnswers(s, "before", {}, 100), /모든/);
  assert.throws(
    () => submitPilotAnswers(s, "after", answers("B"), 100),
    /단계/,
  );
  assert.equal(
    scoreAnswers("A", { ...answers("A"), "disk-space": "injected" }).complete,
    false,
  );
});
test("unsure is a valid response but not a correct answer", () => {
  const r = scoreAnswers("A", answers("A", false));
  assert.equal(r.complete, true);
  assert.equal(r.answered, 6);
  assert.equal(r.correct, 0);
});
test("scores always use independent form answer keys", () => {
  for (const form of ["A", "B"]) {
    const r = scoreAnswers(form, answers(form));
    assert.equal(r.correct, 6);
    assert.equal(r.total, 6);
  }
});
test("events are bounded categories only and unsupported data is not retained", () => {
  let s = submitPilotAnswers(start(), "before", answers("A"), 10);
  const previous = JSON.stringify(s);
  assert.equal(
    JSON.stringify(logPilotEvent(s, "https://private.test?secret", 100)),
    previous,
  );
  assert.equal(JSON.stringify(logPilotEvent(s, "mac", -10)), previous);
  for (let i = 0; i < 205; i++) s = logPilotEvent(s, "memory", i);
  assert.equal(s.exploration.events.length, 200);
  assert.equal(s.exploration.activeMs, 204);
});
test("required exposure is checked before a complete session can be submitted", () => {
  let s = submitPilotAnswers(start(), "before", answers("A"), 100);
  assert.equal(exposureComplete(s), false);
  s.phase = "after";
  s = submitPilotAnswers(s, "after", answers("B"), 100);
  assert.throws(() =>
    finishPilot(s, {
      decision: { choice: "unsure", reason: "requirements" },
      feedback: { ease: 4, confidence: 3, friction: "none" },
      completedAt: "2026-12-07T09:05:00Z",
    }),
  );
});
test("completed rehearsal is permanently excluded from participant means", () => {
  const s = done();
  assert.equal(validPilot(s), true);
  const r = analysis([s]);
  assert.equal(r.n, 0);
  assert.equal(r.rehearsalExcluded, 1);
  assert.equal(r.meanBefore, null);
  assert.match(r.claim, /미검증/);
});
test("synthetic unit fixtures: participant means include only complete, unique, valid records", () => {
  const good = done("participant"),
    incomplete = start("participant", 2, "p-test-incomplete");
  const r = analysis([
    good,
    good,
    done("rehearsal", "p-test-rehearsal"),
    incomplete,
    { protocol: "wrong" },
  ]);
  assert.equal(r.n, 1);
  assert.equal(r.duplicatesExcluded, 1);
  assert.equal(r.rehearsalExcluded, 1);
  assert.equal(r.incompleteExcluded, 1);
  assert.equal(r.invalidExcluded, 1);
  assert.equal(r.meanBefore, 0);
  assert.equal(r.meanAfter, 6);
  assert.equal(r.meanChange, 6);
  assert.ok(r.limitations.some((x) => x.includes("인과")));
});
test("stored scores are recomputed rather than trusted in analysis or import", () => {
  const s = done("participant");
  s.before.score.correct = 6;
  s.after.score.correct = 0;
  const r = analysis([s]);
  assert.equal(r.meanBefore, 0);
  assert.equal(r.meanAfter, 6);
  const clean = cleanPilot(s);
  assert.equal(clean.before.score.correct, 0);
});
test("negative or declined outcomes are retained, never discarded", () => {
  let s = done("participant");
  s.before.answers = answers("A");
  s.after.answers = answers("B", false);
  const r = analysis([s]);
  assert.equal(r.declined, 1);
  assert.equal(r.meanChange, -6);
});
test("chosen RAM and confidence are descriptive rather than correctness targets", () => {
  const s = done("participant");
  assert.equal(s.decision.choice, "unsure");
  const row = analysis([s]).rows[0];
  assert.equal(row.choice, "unsure");
  assert.equal("decisionCorrect" in row, false);
  assert.equal(row.confidence, 3);
});
test("duplicate imports are idempotent while conflicting session IDs stop the entire import", () => {
  const s = done();
  const before = JSON.stringify([s]);
  assert.equal(mergePilotRecords([s], [s]).sessions.length, 1);
  const changed = structuredClone(s);
  changed.feedback.ease = 1;
  assert.throws(() => mergePilotRecords([s], [changed]), /内容|내용/);
  assert.equal(JSON.stringify([s]), before);
  assert.throws(() => mergePilotRecords([s], [{ id: "bad" }]), /형식/);
});
test("sanitized import strips extra user text and ignores claimed efficacy summaries", () => {
  const s = done();
  s.email = "person@example.com";
  s.decision.name = "private";
  const clean = mergePilotRecords([], [s]).sessions[0];
  assert.equal("email" in clean, false);
  assert.equal("name" in clean.decision, false);
});
test("corrupt timing, phase, feedback and event data are rejected", () => {
  for (const mutate of [
    (s) => (s.phase = "complete"),
    (s) => (s.phaseElapsedMs = -1),
    (s) => (s.exploration.events = [{ event: "private-text", activeMs: 0 }]),
    (s) => (s.formOrder = ["B", "B"]),
    (s) => (s.consentAt = null),
  ]) {
    const s = start();
    mutate(s);
    assert.equal(validPilot(s), false);
  }
  const s = done();
  s.feedback.confidence = 99;
  assert.equal(validPilot(s), false);
});
test("CSV includes actual denominators in headers and no aggregate efficacy claim", () => {
  const csv = pilotCsv(analysis([done("participant")]));
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /beforeCorrect/);
  assert.match(csv, /afterCorrect/);
  assert.equal(csv.includes("효과 입증"), false);
});

test("fractional event times round consistently without producing an invalid active clock", () => {
  let s = submitPilotAnswers(start(), "before", answers("A"), 100);
  for (const [i, event] of ["memory", "mac", "evidence-open"].entries()) {
    s = logPilotEvent(s, event, 100.6 + i);
    assert.equal(validPilot(s), true);
  }
});
test("partial response drafts survive a valid storage round trip without revealing scores", () => {
  const s = start();
  s.drafts.before = { "memory-storage": "unknown" };
  assert.equal(validPilot(s), true);
  assert.deepEqual(cleanPilot(JSON.parse(JSON.stringify(s))).drafts, s.drafts);
  s.drafts.before["memory-storage"] = "private-text";
  assert.equal(validPilot(s), false);
});

// A completed session recorded under version 1 (MacBook screens), as an earlier browser may still hold it.
function doneV1(id = "p-test-version1") {
  let s = { ...start("participant", 1, id), protocol: PILOT_V1 };
  s = submitPilotAnswers(s, "before", answers(s.formOrder[0], false, PILOT_V1), 2000);
  for (const [i, event] of ["memory", "mac", "evidence-open"].entries())
    s = logPilotEvent(s, event, (i + 1) * 1000);
  s.phase = "after";
  s = submitPilotAnswers(s, "after", answers(s.formOrder[1], true, PILOT_V1), 3000);
  return finishPilot(s, {
    decision: { choice: "unsure", reason: "core-count" },
    feedback: { ease: 4, confidence: 3, friction: "wording" },
    completedAt: "2026-12-07T09:05:00Z",
  });
}
test("version 2 needs the four experiences and the records screen; the removed MacBook screens no longer count", () => {
  assert.equal(start().protocol, PILOT_VERSION);
  assert.deepEqual(REQUIRED_EXPOSURE, ["memory", "cpu", "gpu", "storage", "records"]);
  let s = submitPilotAnswers(start(), "before", answers("A"), 100);
  for (const event of ["memory", "mac", "evidence-open", "cpu", "gpu", "storage"])
    s = logPilotEvent(s, event, 100);
  assert.equal(exposureComplete(s), false);
  s = logPilotEvent(s, "records", 200);
  assert.equal(exposureComplete(s), true);
});
test("version 2 questions follow the current service and keep the same concepts in both forms", () => {
  assert.equal(JSON.stringify(QUESTION_FORMS).includes("MacBook"), false);
  for (const form of ["A", "B"])
    assert.deepEqual(QUESTION_FORMS[form].map((q) => q[0]), ["memory-storage", "minimum-recommended", "frame-pacing", "performance", "disk-space", "unknown"]);
  assert.ok(formsFor(PILOT_V1).A.some((q) => q[0] === "compatibility"), "version 1 questions are kept for its records");
});
test("version 1 records stay valid and importable but are never pooled with version 2", () => {
  const old = doneV1();
  assert.equal(validPilot(old), true);
  assert.equal(cleanPilot(old).before.score.complete, true);
  assert.equal(mergePilotRecords([], [old]).sessions.length, 1);
  const r = analysis([old, done("participant")]);
  assert.equal(r.n, 1);
  assert.equal(r.previousProtocolExcluded, 1);
  assert.equal(r.invalidExcluded, 0);
});
