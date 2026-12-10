// Spec-pack insights, recommendation blocking, before/after comparability, personal target spec, frame pacing, study keys.
import test from "node:test";
import assert from "node:assert/strict";
import { loadAll, readJson, clone } from "../helpers.mjs";
import {
  observedAdvantages,
  packsForSimulation,
  recommendationGate,
  buildTargetSpec,
  solveRender,
  solveDev,
  solveFrame,
  judgeChange,
  synchronizedRun,
  createRegistry,
  loadPacks,
  excludedPacks,
  validatePack,
  FRAME_PRESETS,
  meanFrameMs,
  createFramePlanner,
  validateFrameCondition,
  createLaneStats,
  canonical,
  EXPERIENCE_ENGINE_VERSION,
} from "../../research/engine/index.mjs";

const { registry, packs, byId, packDoc, regDoc } = loadAll();
const P = Object.fromEntries(FRAME_PRESETS.map((p) => [p.id, p]));

test("observed advantages come only from Measured, range-separated pairs", () => {
  const adv = observedAdvantages(packs, registry);
  for (const [id, list] of adv)
    for (const a of list) {
      assert.equal(a.class, "Measured");
      assert.ok(a.ratio > 1, `${id} ratio`);
      assert.ok(byId.get(id).anchor, "illustrative packs never get observed advantages");
    }
  const wide = adv.get("wide-10").filter((a) => a.simulation === "render-job" && a.condition.background === 8 && a.condition.workers === 8);
  assert.ok(wide.some((a) => a.vs === "balanced-8"), "Wide's measured advantage under heavy background load is listed");
  assert.equal(adv.get("performance-16").length, 0);
  assert.equal(adv.get("essential-4").length, 0);
});

test("comparison suggestions put measured packs first and never suggest Unknown packs", () => {
  for (const sim of ["render-job", "dev-build"]) {
    const s = packsForSimulation(sim, packs, registry, undefined);
    const cls = Object.fromEntries(s.offered.map((r) => [r.pack.id, r.completion.class]));
    for (const id of s.suggested) assert.notEqual(cls[id], "Unknown", `${sim}: ${id}`);
    const firstNonMeasured = s.suggested.findIndex((id) => cls[id] !== "Measured");
    if (firstNonMeasured >= 0) assert.ok(s.suggested.slice(firstNonMeasured).every((id) => cls[id] !== "Measured"));
  }
});

test("recommendation is blocked: requirement-only, no purchase recommendation", () => {
  const g = recommendationGate(packs);
  assert.equal(g.mode, "requirement-only");
  assert.equal(g.purchaseRecommendation, null);
  const forged = clone(packDoc.packs.find((p) => p.id === "balanced-8"));
  forged.purchaseValidated = true;
  assert.ok(validatePack(forged, registry).some((e) => /purchaseValidated/.test(e)), "a pack cannot claim purchase validation");
});

test("personal target spec: never a purchase spec; unmeasured items are listed as undeterminable, never filled", () => {
  const render = solveRender({ criterion: { maxSeconds: 1.2, workers: 8, background: 8 }, packs, registry });
  const dev = solveDev({ criterion: { maxSeconds: 1.5, scenario: "full", background: 0 }, packs, registry });
  const frame = solveFrame({ chosen: P["steady-60"], packs });
  const doc = buildTargetSpec(
    [
      { simulation: "render-job", result: render },
      { simulation: "dev-build", result: dev },
      { simulation: "frame-experience", result: frame },
    ],
    packs,
  );
  assert.equal(doc.notPurchaseSpec, true);
  assert.equal(doc.recommendation.purchaseRecommendation, null);
  assert.equal(doc.targets.length, 3);
  assert.ok(doc.undeterminable.some((u) => /GPU/.test(u.item)));
  assert.ok(doc.undeterminable.some((u) => /CPU 모델/.test(u.item)));
  for (const r of doc.resources) assert.equal(r.class, "Measured", "resource findings are measured only");
  for (const x of doc.headroom) if (x.best !== null) assert.equal(x.class, "Measured");
  for (const p of frame.packs) assert.equal(p.verdict, "unknown", "no GPU evidence → frame verdicts Unknown");
  for (const p of dev.packs) if (p.class === "Unknown") assert.equal(p.verdict, "unknown");
});

test("findings never come from Illustrative or Unknown values", () => {
  const s = solveRender({ criterion: { maxSeconds: 3, workers: 8, background: 0 }, packs, registry });
  const ids = new Set(s.findings.map((f) => f.packId).filter(Boolean));
  for (const p of s.packs) if (p.class !== "Measured") assert.ok(!ids.has(p.packId), p.packId);
});

test("before/after: illustrative changes are not real changes; different jobs or engines are not comparable", () => {
  const run = (ids, background = 0) => synchronizedRun({ packs: ids.map((i) => byId.get(i)), condition: { workers: 8, background }, registry });
  const side = (r, i) => ({ simulation: "render-job", engine: EXPERIENCE_ENGINE_VERSION, jobFingerprint: r.jobFingerprint, packId: r.rows[i].packId, completion: r.rows[i].completion });
  const a = run(["balanced-8", "performance-16"]);
  assert.equal(judgeChange(side(a, 0), side(a, 1)).verdict, "illustrative-only");
  const b = run(["balanced-8", "wide-10"], 8);
  const j = judgeChange(side(b, 0), side(b, 1));
  assert.equal(j.verdict, "comparable-with-caveats", "different reference devices");
  assert.ok(j.reasons.some((x) => /기준 기기/.test(x)));
  assert.equal(judgeChange(side(a, 0), side(b, 1)).verdict, "not-comparable", "different job");
  assert.equal(judgeChange(side(a, 0), { ...side(a, 0), engine: "simbly-experience-0.1.0" }).verdict, "not-comparable", "different engine version");
  const u = { ...side(a, 0), completion: { value: null, class: "Unknown" } };
  assert.equal(judgeChange(side(a, 0), u).verdict, "unknown");
});

test("packs requiring absent evidence are excluded, never shown with made-up values", () => {
  const doc = clone(regDoc);
  doc.records = doc.records.filter((r) => r.id !== "fact.r1.ecore-clamp" && !(r.workload === "dev-tsc"));
  const reg = createRegistry(doc);
  const loaded = loadPacks(packDoc, reg);
  assert.ok(!loaded.some((p) => p.id === "efficiency-4"));
  assert.deepEqual(excludedPacks(packDoc, reg).map((x) => x.id), ["efficiency-4"]);
});

test("CPU performance is never derived from core counts: a pack without a throughput model stays Unknown for the render job", () => {
  const s = packsForSimulation("render-job", packs, registry, { workers: 8, background: 0 });
  for (const r of s.offered) if (!r.pack.models?.["render-tile-32"]) assert.equal(r.completion.class, "Unknown", r.pack.id);
});

test("frame pacing: same mean as low-30, alternating durations; 0.1.0 conditions keep identical plans", () => {
  assert.ok(Math.abs(meanFrameMs(P["paced-30"]) - meanFrameMs(P["low-30"])) < 1e-9);
  const plan = createFramePlanner(P["paced-30"], 4).planUntil(2000);
  const d = plan.map((f) => f.end - f.start);
  for (let i = 0; i + 1 < d.length; i += 2) assert.ok(d[i] > 40 && d[i + 1] < 27, `alternating ${d[i]} ${d[i + 1]}`);
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  assert.ok(Math.abs(mean - 1000 / 30) / (1000 / 30) < 0.05);
  for (const p of FRAME_PRESETS.filter((x) => !x.pacing)) {
    const v = validateFrameCondition(p);
    assert.ok(!("pacing" in v), `${p.id}: no pacing key → seed hash unchanged`);
    const { id: _i, label: _l, ...timing } = v;
    assert.deepEqual(Object.keys(JSON.parse(canonical(timing))).sort(), ["jitter", "latencyMs", "spikeEverySec", "spikeMs", "targetFps"]);
  }
  assert.throws(() => validateFrameCondition({ ...P["low-30"], pacing: 1.5 }));
});

test("lane stats report presented-interval spread (SD)", () => {
  const s = createLaneStats();
  let v = 0;
  const seq = [16.7, 50, 16.7, 50, 16.7, 50];
  s.onRefresh(0, { changed: true, k: 0, state: { sampleT: 0 }, skipped: 0 });
  seq.forEach((dt, k) => {
    v += dt;
    s.onRefresh(v, { changed: true, k: k + 1, state: { sampleT: v }, skipped: 0 });
  });
  const sum = s.summary();
  assert.ok(Math.abs(sum.presentedIntervalSdMs - 16.65) < 0.1, String(sum.presentedIntervalSdMs));
});

test("validation status file lists every new element with a known status", () => {
  const st = readJson("data/validation-status.json").elements;
  for (const k of ["dev.repeatability", "dev.outputDeterminism", "dev.replayFidelity", "frame.equalMeanPacing", "frame.multiScreenSelfLoad", "frame.limitHandlingExecuted", "frame.sequentialSameInput", "frame.photonDisclosure"])
    assert.ok(["pass", "fail", "not-judged", "pass-vacuous", "invalid"].includes(st[k]?.status), k);
});

test("a pack from a different execution profile of the same device never inherits that device's measurements", () => {
  const doc = clone(packDoc);
  const fake = clone(doc.packs.find((p) => p.id === "balanced-8"));
  Object.assign(fake, { id: "profile-x", profiles: { "dev-tsc": "ecore-clamp" } });
  const s = packsForSimulation("render-job", [fake, ...packs], registry, { workers: 8, background: 0 }).offered.find((r) => r.pack.id === "profile-x");
  assert.notEqual(s.completion.class, "Measured", "render measurements of R1 default must not attach to another profile");
});
