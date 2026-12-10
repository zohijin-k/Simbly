// Specification Intelligence: three layers kept apart, target verdicts with uncertainty, multi-target exploration,
// Unknown / not-comparable handling, wrong-purchase-recommendation prevention, support-scope approval structure,
// evidence-derived pack traits. Records added below are TEST-ONLY, in memory, never written to disk.
import test from "node:test";
import assert from "node:assert/strict";
import { loadAll, readJson, clone } from "../helpers.mjs";
import {
  performanceTarget,
  targetsFromSpecs,
  performanceProfile,
  judgeTarget,
  exploreSpecs,
  profileDifference,
  hardwareRequirements,
  validateScopes,
  limitedRecommendation,
  packTraits,
  strengthsAndWeaknesses,
  solveRender,
  solveFrame,
  createRegistry,
  loadPacks,
  FRAME_PRESETS,
} from "../../research/engine/index.mjs";

const { registry, packs, byId, packDoc, regDoc } = loadAll();
const scopes = readJson("research/data/support-scopes.json");
const traitDoc = readJson("research/data/pack-traits.json");
const T = (maxSeconds, condition, simulation = "render-job") => performanceTarget({ simulation, maxSeconds, condition });

test("layer 1: a performance target is a user choice, carries no evidence and no hardware", () => {
  const t = T(1, { workers: 8, background: 4 });
  assert.equal(t.layer, "performance-target");
  assert.equal(t.source, "user-choice");
  assert.equal(t.limit, 1);
  assert.equal(t.evidence, undefined);
  assert.equal(t.class, undefined);
  for (const k of Object.keys(t)) assert.ok(!/core|gpu|ram|memory|vram/i.test(k), `target has hardware field ${k}`);
  assert.match(t.id, /^target-[0-9a-f]{10}$/);
  assert.equal(T(1, { workers: 8, background: 4 }).id, t.id, "deterministic id");
});

test("layer 1: conditions outside the measured range are out of scope → not comparable for every pack", () => {
  const t = T(1, { workers: 16, background: 0 });
  assert.equal(t.outOfScope, true);
  const x = exploreSpecs({ targets: [t], packs, registry, scopes });
  assert.ok(x.matrix.every((m) => m.cells[0].verdict === "not-comparable"));
  assert.equal(x.gaps[0].kind, "not-comparable");
  assert.equal(performanceTarget({ simulation: "video-edit", maxSeconds: 1 }).outOfScope, true);
  assert.throws(() => T(0, {}), /positive/);
});

test("layer 2: only Measured / Modeled profiles validate; Illustrative is shown but never judged", () => {
  const t = T(1, { workers: 8, background: 4 });
  const wide = performanceProfile(t, byId.get("wide-10"), registry);
  assert.equal(wide.class, "Measured");
  assert.equal(wide.validated, true);
  const ess = performanceProfile(t, byId.get("essential-4"), registry);
  assert.equal(ess.class, "Illustrative");
  assert.equal(ess.validated, false);
  assert.equal(judgeTarget(t, ess).verdict, "illustrative");
});

test("verdicts: meets needs every repetition within the target; a target inside the range is uncertain", () => {
  // R2 C-p8-b4 shown range 0.86–0.917 (xs2) or 0.867–0.903 (xs1); R1 v2run2 1.123–1.229
  const wide = byId.get("wide-10"),
    bal = byId.get("balanced-8");
  const t = T(1.0, { workers: 8, background: 4 });
  assert.equal(judgeTarget(t, performanceProfile(t, wide, registry)).verdict, "meets");
  assert.equal(judgeTarget(t, performanceProfile(t, bal, registry)).verdict, "does-not-meet");
  const pb = performanceProfile(t, bal, registry);
  const inside = T((pb.range[0] + pb.range[1]) / 2, { workers: 8, background: 4 });
  const v = judgeTarget(inside, performanceProfile(inside, bal, registry));
  assert.equal(v.verdict, "uncertain");
  assert.deepEqual(v.range, pb.range);
  // exactly at the max is still met (all repetitions <= limit)
  const atMax = T(pb.range[1], { workers: 8, background: 4 });
  assert.equal(judgeTarget(atMax, performanceProfile(atMax, bal, registry)).verdict, "meets");
});

test("verdicts: Unknown packs stay unknown with their reason (R2 dev build, illustrative packs, no conforming record)", () => {
  const t = T(2, { scenario: "full", background: 0 }, "dev-build");
  // real data: DEV-1 a2 (R1) is the only conforming dev recording → R2 and the illustrative packs stay Unknown
  for (const id of ["wide-10", "essential-4", "performance-16"]) {
    const prof = performanceProfile(t, byId.get(id), registry);
    assert.equal(prof.class, "Unknown", id);
    assert.equal(judgeTarget(t, prof).verdict, "unknown");
    assert.ok(prof.reason);
  }
  const bal = performanceProfile(t, byId.get("balanced-8"), registry);
  assert.equal(bal.class, "Measured");
  assert.equal(bal.quality.repeatability, "fail", "DEV-1 D1 FAIL travels with the value as a repeatability flag");
  assert.equal(bal.quality.cellRepeatability, "fail", "full/default/b0 is the cell with CV > 5%");
  // without conforming DEV-1 records (test-only copy) every pack is Unknown again
  const doc = clone(regDoc);
  doc.records = doc.records.filter((r) => !(r.workload === "dev-tsc" && r.kind === "measurement"));
  const reg = createRegistry(doc);
  for (const p of loadPacks(packDoc, reg)) {
    const prof = performanceProfile(t, p, reg);
    assert.equal(prof.class, "Unknown", `${p.id}: no conforming DEV-1 record in the test-only copy`);
    assert.equal(judgeTarget(t, prof).verdict, "unknown");
  }
});

test("frame targets produce a performance target only — no pack verdict, GPU unverified", () => {
  const s = solveFrame({ chosen: FRAME_PRESETS.find((p) => p.id === "steady-60"), packs });
  const [t] = targetsFromSpecs([{ simulation: "frame-experience", result: s, id: "a" }]);
  assert.equal(t.metric, "frame");
  const x = exploreSpecs({ targets: [t], packs, registry, scopes });
  assert.ok(x.matrix.every((m) => m.cells[0].verdict === "unknown"));
  assert.equal(x.hardware.status, "performance-target-only");
  assert.ok(x.hardware.unverified.some((u) => u.key === "gpu"));
  assert.ok(x.hardware.unverified.some((u) => u.key === "display"));
  assert.equal(x.gaps[0].kind, "no-evidence");
});

test("multiple targets: matrix, overall status, gaps; no candidate is invented", () => {
  const ts = [T(1.0, { workers: 8, background: 4 }), T(0.82, { workers: 8, background: 0 }), T(2, { scenario: "full", background: 0 }, "dev-build")];
  const x = exploreSpecs({ targets: ts, packs, registry, scopes });
  const row = (id) => x.matrix.find((m) => m.packId === id);
  assert.deepEqual(row("wide-10").cells.map((c) => c.verdict), ["meets", "uncertain", "unknown"]);
  assert.equal(row("wide-10").overall, "insufficient-evidence");
  assert.deepEqual(row("balanced-8").cells.map((c) => c.verdict), ["does-not-meet", "uncertain", "meets"]);
  assert.equal(row("balanced-8").overall, "fails");
  assert.deepEqual(x.candidates, [], "nobody meets all three with validated evidence");
  assert.deepEqual(x.gaps.map((g) => g.kind), ["uncertain"]);
  // two render targets only → Wide meets the first, second uncertain → still no candidate
  const y = exploreSpecs({ targets: ts.slice(0, 1), packs, registry, scopes });
  assert.deepEqual(y.candidates, ["wide-10"]);
});

test("differences: absolute and relative from measured values; overlap → no confirmed difference; caveats for other devices", () => {
  const t = T(1.0, { workers: 8, background: 4 });
  const a = performanceProfile(t, byId.get("balanced-8"), registry),
    b = performanceProfile(t, byId.get("wide-10"), registry);
  const d = profileDifference(a, b);
  assert.equal(d.observed, true);
  assert.equal(d.faster, "wide-10");
  assert.ok(Math.abs(d.absoluteSeconds - (b.value - a.value)) < 1e-12);
  assert.ok(Math.abs(d.relative - (b.value - a.value) / a.value) < 1e-12);
  assert.ok(d.caveats.some((c) => c.includes("서로 다른 기준 기기")));
  const t0 = T(1.0, { workers: 8, background: 0 });
  const e = profileDifference(performanceProfile(t0, byId.get("balanced-8"), registry), performanceProfile(t0, byId.get("wide-10"), registry));
  assert.equal(e.observed, false);
  assert.equal(e.ratio, null);
  const f = profileDifference(a, performanceProfile(t, byId.get("essential-4"), registry));
  assert.equal(f.comparable, false, "illustrative values are not compared with measurements");
});

test("trade-offs are reported when one pack wins one target and another wins a different one", () => {
  // real DEV-1 a2 data: R1 default vs R1 E-core clamp on the same device
  const reg = registry;
  const ps = packs;
  const ts = [T(1.0, { scenario: "full", background: 0 }, "dev-build")];
  const x = exploreSpecs({ targets: ts, packs: ps, registry: reg, scopes });
  const row = (id) => x.matrix.find((m) => m.packId === id);
  assert.equal(row("balanced-8").cells[0].verdict, "meets");
  assert.equal(row("efficiency-4").cells[0].verdict, "does-not-meet");
  assert.equal(x.hardware.sameDeviceContrasts.length, 1);
  assert.match(x.hardware.sameDeviceContrasts[0].scopeNote, /일반화하지 않습니다/);
  // render target where Wide wins + dev target where Balanced is the only measured one → no trade-off (Wide dev Unknown)
  const y = exploreSpecs({ targets: [...ts, T(1.0, { workers: 8, background: 4 })], packs: ps, registry: reg, scopes });
  assert.deepEqual(y.tradeoffs, [], "a trade-off needs an observed win on each side, Unknown is not a loss");
});

test("trade-off positive case: each pack observed faster on a different target (test-only R1 record)", () => {
  const doc = clone(regDoc);
  const base = doc.records.find((r) => r.id === "m.r1.v2run2.C-p8-b0");
  doc.records.push({ ...clone(base), id: "test.r1.fast-b0", preference: 99, stats: { ...base.stats, median: 0.7, min: 0.69, max: 0.71 }, source: { ...base.source, session: "test-only" } });
  const reg = createRegistry(doc);
  const ps = loadPacks(packDoc, reg);
  const tb0 = T(0.8, { workers: 8, background: 0 }),
    tb4 = T(1.0, { workers: 8, background: 4 });
  const x = exploreSpecs({ targets: [tb0, tb4], packs: ps, registry: reg, scopes });
  assert.equal(x.tradeoffs.length, 1);
  const tr = x.tradeoffs[0];
  const balWins = tr.a === "balanced-8" ? tr.aBetterOn : tr.bBetterOn;
  const wideWins = tr.a === "wide-10" ? tr.aBetterOn : tr.bBetterOn;
  assert.deepEqual(balWins.map((w) => w.targetId), [tb0.id]);
  assert.deepEqual(wideWins.map((w) => w.targetId), [tb4.id]);
  assert.ok(balWins[0].caveats.some((c) => c.includes("서로 다른 기준 기기")));
});

test("hardware layer: without an approved scope only device-scoped observations, never a minimum spec", () => {
  const x = exploreSpecs({ targets: [T(1.0, { workers: 8, background: 4 })], packs, registry, scopes });
  const hw = x.hardware;
  assert.equal(hw.status, "reference-observations-only");
  assert.deepEqual(hw.requirements, []);
  assert.ok(hw.referenceObservations.length >= 2);
  for (const o of hw.referenceObservations) {
    assert.equal(o.class, "Measured");
    assert.match(o.scopeNote, /최소 사양이나 권장 사양이 아닙니다/);
    assert.ok(o.evidence.length >= 1);
  }
  // nothing anywhere states a minimum core count, RAM or VRAM
  const text = JSON.stringify(x);
  assert.doesNotMatch(text, /최소\s*\d+\s*(코어|개|GB)/);
  assert.doesNotMatch(text, /(이상의|이상) (CPU|코어|RAM|메모리|VRAM)/);
  assert.ok(hw.unverified.some((u) => u.key === "memory") && hw.unverified.some((u) => u.key === "price"));
});

test("purchase recommendation stays blocked: requirement-only, null, with reasons", () => {
  const x = exploreSpecs({ targets: [T(1.0, { workers: 8, background: 4 })], packs, registry, scopes });
  assert.equal(x.recommendation.mode, "requirement-only");
  assert.equal(x.recommendation.purchaseRecommendation, null);
  assert.ok(x.recommendation.reasons.some((r) => r.includes("G5")));
  assert.deepEqual(validateScopes(scopes, registry), [], "no scope claims approval");
  assert.ok(scopes.scopes.every((s) => s.status !== "approved"));
  // even if every pack were marked purchaseValidated, no approved scope → still blocked
  const fake = packs.map((p) => ({ ...p, purchaseValidated: true }));
  assert.equal(exploreSpecs({ targets: [T(1.0, { workers: 8, background: 4 })], packs: fake, registry, scopes }).recommendation.purchaseRecommendation, null);
});

test("support scopes: an 'approved' scope without a passed transfer validation is rejected and ignored", () => {
  const bad = { schema: "simbly-support-scopes-1", scopes: [{ id: "x", status: "approved", workload: "render-tile-32", conditions: [{ workers: 8, background: 4 }], devices: ["R1", "R2"], evidence: [], requirementStatement: "s" }] };
  const errs = validateScopes(bad, registry);
  assert.ok(errs.some((e) => e.includes("approval record")));
  assert.ok(errs.some((e) => e.includes("transfer validation")));
  assert.ok(errs.some((e) => e.includes("3 measured devices")));
  const t = T(1.0, { workers: 8, background: 4 });
  assert.equal(limitedRecommendation({ targets: [t], matrix: [], scopes: bad, registry }).purchaseRecommendation, null);
});

test("support scopes: a properly approved scope enables a limited recommendation for covered targets only", () => {
  const doc = clone(regDoc);
  doc.records.push({ id: "test.transfer.pass", kind: "device-fact", class: "Measured", device: "R1", value: 1, source: { path: "test", sha256: "0".repeat(64), protocol: "test" }, scope: "test-only", rights: {} });
  const reg0 = createRegistry(doc);
  reg0.get("test.transfer.pass").kind = "transfer-validation"; // test-only record type (registry schema has no such kind yet)
  reg0.get("test.transfer.pass").result = "pass";
  const ok = { schema: "simbly-support-scopes-1", scopes: [{ id: "scope.test", status: "approved", approvedBy: "test", approvedAt: "2026-01-01", workload: "render-tile-32", conditions: [{ workers: 8, background: 4 }], devices: ["R1", "R2", "R3"], evidence: ["test.transfer.pass"], requirementStatement: "test requirement" }] };
  assert.deepEqual(validateScopes(ok, reg0), []);
  const covered = T(1.0, { workers: 8, background: 4 }),
    other = T(1.0, { workers: 8, background: 0 });
  const x = exploreSpecs({ targets: [covered, other], packs, registry: reg0, scopes: ok });
  assert.equal(x.recommendation.mode, "limited");
  assert.deepEqual(x.recommendation.coveredTargets, [covered.id]);
  assert.deepEqual(x.recommendation.uncoveredTargets, [other.id]);
  assert.equal(x.hardware.status, "approved-scope");
  assert.ok(x.hardware.requirements.every((r) => r.targetId === covered.id));
});

test("targetsFromSpecs: latest criterion per (task, condition); several tasks managed together", () => {
  const r1 = solveRender({ criterion: { maxSeconds: 1.2, workers: 8, background: 4 }, packs, registry });
  const r2 = solveRender({ criterion: { maxSeconds: 1.0, workers: 8, background: 4 }, packs, registry });
  const r3 = solveRender({ criterion: { maxSeconds: 0.9, workers: 8, background: 0 }, packs, registry });
  const ts = targetsFromSpecs([
    { simulation: "render-job", result: r1, id: "1" },
    { simulation: "render-job", result: r2, id: "2" },
    { simulation: "render-job", result: r3, id: "3" },
    { simulation: "frame-experience", result: solveFrame({ chosen: FRAME_PRESETS[0], packs }), id: "4" },
  ]);
  assert.equal(ts.length, 3);
  assert.equal(ts.find((t) => t.condition.background === 4).limit, 1.0, "later criterion replaces the earlier one for the same condition");
});

test("pack traits come from measured advantages per task, not from names; unsupported types listed", () => {
  const r = packTraits({ simulation: "render-job", packs, registry, traitDoc });
  const row = (id) => r.rows.find((x) => x.packId === id);
  assert.equal(row("wide-10").trait, "parallel");
  assert.equal(row("wide-10").class, "Measured");
  assert.ok(row("wide-10").basis.length >= 1 && row("wide-10").basis.every((b) => b.class === "Measured"));
  assert.equal(row("balanced-8").trait, null, "the name 'Balanced' does not make it balanced");
  assert.equal(row("balanced-8").label, "특성 미확인");
  assert.equal(row("essential-4").class, "Illustrative");
  assert.match(row("essential-4").label, /가상 예시/);
  assert.deepEqual(r.unsupported.map((u) => u.trait).sort(), ["balanced", "graphics", "memory"]);
  const d = packTraits({ simulation: "dev-build", packs, registry, traitDoc });
  const drow = (id) => d.rows.find((x) => x.packId === id);
  assert.equal(drow("balanced-8").class, "Measured");
  assert.ok(drow("balanced-8").basis.length >= 1 && drow("balanced-8").basis.every((b) => b.class === "Measured" && b.vs === "efficiency-4"), "the dev trait rests only on the measured same-device advantage");
  assert.equal(drow("balanced-8").sameDeviceOnly, true);
  assert.ok(drow("balanced-8").caveats.some((c) => c.includes("다른 컴퓨터와 비교한 특성이 아닙니다")));
  assert.equal(row("wide-10").sameDeviceOnly, false, "render advantage of R2 is against another device");
  assert.equal(drow("efficiency-4").trait, null);
  for (const id of ["wide-10", "essential-4", "performance-16"]) assert.equal(drow(id).class, "Unknown", `${id}: no dev record and no example value → nothing declared`);
  assert.throws(() => packTraits({ simulation: "render-job", packs, registry, traitDoc: { examples: [{ packId: "essential-4", trait: "magic" }] } }), /unknown trait/);
});

test("strengths and weaknesses mirror each other and are Measured only", () => {
  const sw = strengthsAndWeaknesses({ simulation: "render-job", packs, registry });
  const w = sw.get("wide-10"),
    b = sw.get("balanced-8");
  assert.ok(w.strengths.length >= 1);
  assert.equal(b.weaknesses.length, w.strengths.filter((s) => s.vs === "balanced-8").length);
  assert.ok([...sw.values()].flatMap((x) => [...x.strengths, ...x.weaknesses]).every((a) => a.class === "Measured"));
  assert.deepEqual(sw.get("essential-4"), { strengths: [], weaknesses: [] });
});

test("hardwareRequirements alone: Illustrative cells never produce observations", () => {
  const t = T(3, { workers: 8, background: 0 });
  const matrix = packs.map((p) => {
    const prof = performanceProfile(t, p, registry);
    return { packId: p.id, kind: p.anchor ? "reference" : "virtual", device: p.anchor?.device ?? null, cells: [{ profile: prof, ...judgeTarget(t, prof) }] };
  });
  const hw = hardwareRequirements({ targets: [t], matrix, packs, registry, scopes });
  assert.ok(hw.referenceObservations.every((o) => byId.get(o.packId).anchor));
});

test("Blender: available only when the BLD-1 activation gate passed; never a hardware requirement; examples never judged", async () => {
  const { CATEGORIES, SIMULATIONS, applyValidation, resolveSimulation, VALIDATION_GATES } = await import("../../research/engine/index.mjs");
  const els = readJson("data/validation-status.json").elements;
  applyValidation(els);
  assert.equal(VALIDATION_GATES["blender-render"].element, "blender.activation");
  const open = els["blender.activation"]?.status === "pass";
  assert.equal(SIMULATIONS["blender-render"].status, open ? "available" : "pending");
  assert.equal(CATEGORIES.find((c) => c.id === "blender").status, open ? "available" : "pending");
  assert.equal(resolveSimulation("blender").ok, open, "a pending entry never produces a running simulation");
  assert.equal(SIMULATIONS["dev-build"].status, "available", "DEV-1 D2 PASS opened the development simulation");
  const t = performanceTarget({ simulation: "blender-render", maxSeconds: 30, condition: { preset: "res720-s128" } });
  assert.equal(t.layer, "performance-target");
  assert.equal(performanceTarget({ simulation: "blender-render", maxSeconds: 30, condition: { preset: "res4k" } }).outOfScope, true);
  const x = exploreSpecs({ targets: [t], packs, registry, scopes });
  for (const m of x.matrix) {
    if (m.kind !== "reference") assert.ok(["unknown", "illustrative"].includes(m.cells[0].verdict), `${m.packId}: examples never judged`);
    if (m.cells[0].profile.class !== "Measured") assert.equal(m.cells[0].verdict, "unknown");
  }
  assert.notEqual(x.hardware.status, "approved-scope", "no purchase-grade requirement from two devices");
  assert.equal(x.recommendation.mode === "limited", false);
  for (const r of packTraits({ simulation: "blender-render", packs, registry, traitDoc }).rows) if (r.class !== "Measured") assert.equal(r.class, "Unknown");
});
