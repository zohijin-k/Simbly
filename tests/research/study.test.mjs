// UV-1 study environment: engine-keyed scoring, under/over-spec, explanation, order and allocation control.
// Rehearsal logic only — no participant data exists or is created here.
import test from "node:test";
import assert from "node:assert/strict";
import { loadAll } from "../helpers.mjs";
import { buildTasks, scoreSession, orderTasks, allocateConditions, STUDY } from "../../research/web/views/study.js";

const { registry, packs, byId } = loadAll();
const ctx = { registry, packs, packsById: byId };

test("real participant sessions stay disabled until approval", () => {
  assert.equal(STUDY.approved, false);
});

test("answer keys come from the engine; under-spec, over-spec and unverified choices are distinguished", () => {
  const tasks = buildTasks(ctx);
  const over = tasks.find((t) => t.id === "overspec");
  assert.ok(over.key, "a measured configuration meets the 1.3 s target");
  const base = { explain: "measured-meets-target" };
  const right = scoreSession(tasks, { ...base, overspec: over.key });
  assert.equal(right.overspecCorrect, true);
  assert.equal(right.overspec, false);
  assert.equal(right.underspec, false);
  assert.equal(right.unverifiedChoice, false);
  assert.equal(right.explanationValid, true);
  const missing = over.options.map((o) => o.value).find((v) => over.underspecIf(v));
  if (missing) assert.equal(scoreSession(tasks, { overspec: missing }).underspec, true);
  const illustrative = over.options.map((o) => o.value).find((v) => over.unverifiedIf(v));
  assert.ok(illustrative, "an illustrative pack is offered as an option");
  assert.equal(scoreSession(tasks, { overspec: illustrative }).unverifiedChoice, true);
  assert.equal(scoreSession(tasks, { explain: "more-cores" }).explanationValid, false, "core count is not an evidence-based reason");
});

test("self-reports are never scored as accuracy", () => {
  const s = scoreSession(buildTasks(ctx), { foundSufficient: "yes", confidence: "6" });
  assert.equal(s.foundSufficient, true);
  assert.equal(s.confidence, 6);
  assert.ok(!("purchaseAccuracy" in s) && !("foundSufficientCorrect" in s));
});

test("order control: deterministic per seed, varies across seeds, explain stays right after overspec, options keep their set", () => {
  const tasks = buildTasks(ctx);
  const a = orderTasks(tasks, 1),
    b = orderTasks(tasks, 1);
  assert.deepEqual(a.map((t) => t.id), b.map((t) => t.id));
  const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => orderTasks(tasks, s).map((t) => t.id).join(",")));
  assert.ok(orders.size > 1, "different seeds give different orders");
  for (const seed of [1, 2, 3, 4, 5]) {
    const o = orderTasks(tasks, seed);
    assert.equal(o.length, tasks.length);
    const i = o.findIndex((t) => t.id === "overspec");
    assert.equal(o[i + 1].id, "explain");
    for (const t of o) assert.deepEqual(t.options.map((x) => x.value).sort(), tasks.find((x) => x.id === t.id).options.map((x) => x.value).sort());
    assert.equal(o.find((t) => t.id === "overspec").key, tasks.find((t) => t.id === "overspec").key, "keys survive shuffling");
  }
});

test("allocation: permuted blocks of 4 stay balanced", () => {
  const xs = allocateConditions(42, 40);
  assert.equal(xs.length, 40);
  for (let i = 0; i < 40; i += 4) {
    const blk = xs.slice(i, i + 4);
    assert.equal(blk.filter((x) => x === "A").length, 2);
  }
  assert.deepEqual(allocateConditions(42, 40), xs);
});

test("UV-1b (Phase 5): separate draft with A/B/C, information equivalence, pilot vs confirmatory; UV-1 stays a 2-arm draft", async () => {
  const { readJson } = await import("../helpers.mjs");
  const uv1 = readJson("research/validation/UV-1.protocol.draft.json");
  assert.deepEqual(Object.keys(uv1.design.conditions), ["A", "B"], "earlier plan preserved as-is");
  const b = readJson("research/validation/UV-1b.protocol.draft.json");
  assert.match(b.status, /not registered, not run/);
  assert.deepEqual(Object.keys(b.conditions), ["A", "B", "C"]);
  assert.match(b.conditions.C.informationEquivalence, /ONLY/);
  assert.ok(b.conditions.C.guardrails.some((g) => /never recommend a product/.test(g)));
  const phases = Object.keys(b.design.phases);
  assert.ok(phases.some((p) => /exploratory/.test(p)) && phases.some((p) => /confirmatory/.test(p)));
  assert.match(b.design.phases["UV-1b-P (exploratory pilot)"].analysis, /No hypothesis tests/);
  for (const m of ["understanding", "personalCriterion", "explanation", "confidence", "decisionTime", "limitsUnderstanding", "definableGoalMet"]) assert.ok(b.measures[m], m);
  assert.equal(STUDY.approved, false);
});
