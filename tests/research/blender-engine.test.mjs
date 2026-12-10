// Blender engine: Unknown everywhere with the real registry; Measured only from a TEST-ONLY in-memory record;
// completion-only replay never invents a progress fraction; progress replay holds measured steps (no interpolation).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadAll, clone, ROOT } from "../helpers.mjs";
import {
  createRegistry,
  evaluateBlender,
  synchronizedBlenderRun,
  blenderLifecycleAt,
  blenderTimeline,
  replayMatchesRecording,
  validateBlenderCondition,
  BLENDER_WORKLOAD,
  BLENDER_WORKLOAD_ID,
  SUGGESTED_BLENDER_CATALOG_ENTRY,
  CATEGORIES,
  applyValidation,
} from "../../research/engine/index.mjs";
import { BLENDER_PRESETS, BLENDER_WORKLOAD_ID as ADAPTER_ID } from "../../research/measure/blender/adapter.mjs";

const { regDoc, registry, packs } = loadAll();

/** TEST-ONLY record (not a measurement). */
function testRecord(over = {}) {
  return {
    id: "m.test.blender.fixture",
    kind: "measurement",
    class: "Measured",
    device: "R1",
    workload: BLENDER_WORKLOAD_ID,
    condition: { preset: "res360-s32", profile: "default", background: 0, device: "CPU" },
    metric: "wallSeconds",
    unit: "s",
    stats: { n: 3, values: [10, 11, 12], median: 11, min: 10, max: 12, cv: 0.09 },
    timeline: { run: 1, wallSeconds: 11, progressMode: "completion-only", progress: [], events: [] },
    preference: 1,
    deviation: null,
    source: { path: "<test-fixture>", sha256: "a".repeat(64), protocol: "TEST-FIXTURE", session: "test" },
    scope: "TEST FIXTURE — not a measurement",
    rights: { owner: "test" },
    uncertainty: { n: 3 },
    ...over,
  };
}
const withRecords = (...recs) => createRegistry({ ...clone(regDoc), records: [...regDoc.records, ...recs] });
const r1Pack = () => ({ ...clone(packs.find((p) => p.anchor?.device === "R1")), profiles: { [BLENDER_WORKLOAD_ID]: "default" } });

test("engine and adapter agree on workload id and presets", () => {
  assert.equal(BLENDER_WORKLOAD_ID, ADAPTER_ID);
  assert.deepEqual(BLENDER_WORKLOAD.conditions.preset.values, Object.keys(BLENDER_PRESETS));
});

// Visible = what the engine may show: conforming and not marked by a failed B2 (deviation), see build-evidence.
const visible = (dev, profile, preset, background) =>
  registry.list((r) => r.kind === "measurement" && r.workload === BLENDER_WORKLOAD_ID && r.device === dev && r.condition?.profile === profile && r.condition?.preset === preset && r.condition?.background === background && r.condition?.device === "CPU").filter((r) => (r.preference ?? 0) > 0 || r.deviation === null);

test("with the real registry: Measured only where a visible BLD-1 record exists for that exact cell; everything else Unknown", () => {
  for (const p of packs)
    for (const preset of BLENDER_WORKLOAD.conditions.preset.values)
      for (const background of BLENDER_WORKLOAD.conditions.background.values) {
        const r = evaluateBlender(p, { preset, background }, registry);
        const prof = p.profiles?.[BLENDER_WORKLOAD_ID];
        const hits = p.anchor && prof ? visible(p.anchor.device, prof, preset, background) : [];
        if (!hits.length) {
          assert.equal(r.completion.class, "Unknown", `${p.id} ${preset} b${background}`);
          assert.equal(r.completion.value, null);
          assert.equal(r.timeline.mode, "none");
          assert.equal(blenderLifecycleAt(r.timeline, 1).jobState, "unknown");
        } else {
          assert.equal(r.completion.class, "Measured");
          assert.ok(hits.some((h) => h.stats.median === r.completion.value));
        }
      }
  for (const p of packs.filter((x) => !x.anchor)) assert.equal(evaluateBlender(p, {}, registry).completion.class, "Unknown", "example packs never get Blender values");
});

test("B3 replay fidelity on the real registry: every Blender record replays its recorded start, points and completion exactly", () => {
  const recs = registry.list((r) => r.kind === "measurement" && r.workload === BLENDER_WORKLOAD_ID);
  if (existsSync(join(ROOT, "research/results/bld1-evaluation.json")) && JSON.parse(readFileSync(join(ROOT, "research/results/bld1-evaluation.json"), "utf8")).measurement) assert.ok(recs.length > 0, "a judged BLD-1 attempt must produce records");
  for (const rec of recs) {
    const tl = blenderTimeline(rec);
    assert.ok(replayMatchesRecording(tl), rec.id);
    assert.equal(tl.end, rec.timeline.wallSeconds);
    if (tl.mode === "measured-completion-only") assert.equal(blenderLifecycleAt(tl, tl.end / 2).progress, null, "no invented progress");
  }
});

test("never derived from the tile render job: an R1 render-tile-32 record does not produce a Blender value", () => {
  const p = { ...r1Pack(), profiles: { "render-tile-32": "default", [BLENDER_WORKLOAD_ID]: "default" } };
  assert.ok(registry.list((r) => r.workload === "render-tile-32" && r.device === "R1").length > 0);
  assert.equal(evaluateBlender(p, {}, registry).completion.class, "Unknown");
  const wrongWorkload = testRecord({ id: "m.test.tile", workload: "render-tile-32", condition: { workers: 8, background: 0 } });
  assert.equal(evaluateBlender(p, {}, withRecords(wrongWorkload)).completion.class, "Unknown");
});

test("Measured only for exactly (device, profile, preset, background, CPU) from a test-only record", () => {
  const reg = withRecords(testRecord());
  const p = r1Pack();
  const v = evaluateBlender(p, { preset: "res360-s32", background: 0 }, reg);
  assert.equal(v.completion.class, "Measured");
  assert.equal(v.completion.value, 11);
  assert.deepEqual(v.completion.range, [10, 12]);
  assert.equal(evaluateBlender(p, { preset: "res360-s128", background: 0 }, reg).completion.class, "Unknown");
  assert.equal(evaluateBlender(p, { preset: "res360-s32", background: 4 }, reg).completion.class, "Unknown");
  assert.equal(evaluateBlender({ ...p, profiles: { [BLENDER_WORKLOAD_ID]: "ecore-clamp" } }, {}, reg).completion.class, "Unknown");
  assert.equal(evaluateBlender({ ...p, anchor: { device: "R2" } }, {}, reg).completion.class, "Unknown");
  assert.equal(evaluateBlender({ ...p, anchor: null }, {}, reg).completion.class, "Unknown");
  const gpu = withRecords(testRecord({ condition: { preset: "res360-s32", profile: "default", background: 0, device: "GPU" } }));
  assert.equal(evaluateBlender(p, {}, gpu).completion.class, "Unknown", "GPU records never answer a CPU question");
  const nonconf = withRecords(testRecord({ preference: 0, deviation: "stop: external CPU" }));
  assert.equal(evaluateBlender(p, {}, nonconf).completion.class, "Unknown", "non-conforming attempts are never values");
});

test("completion-only replay reports only running/completed, never a progress fraction", () => {
  const v = evaluateBlender(r1Pack(), {}, withRecords(testRecord()));
  assert.equal(v.timeline.mode, "measured-completion-only");
  assert.equal(blenderLifecycleAt(v.timeline, -0.1).jobState, "waiting");
  for (const t of [0, 1, 5.5, 10.99]) {
    const s = blenderLifecycleAt(v.timeline, t);
    assert.equal(s.jobState, "running");
    assert.equal(s.progress, null, `t=${t}`);
  }
  const done = blenderLifecycleAt(v.timeline, 11);
  assert.equal(done.jobState, "completed");
  assert.equal(done.progress, null);
  assert.equal(done.elapsed, 11);
  assert.ok(replayMatchesRecording(v.timeline));
  // a record claiming progress mode but carrying no points is still completion-only
  assert.equal(blenderTimeline(testRecord({ timeline: { run: 0, wallSeconds: 5, progressMode: "measured-progress", progress: [] } })).mode, "measured-completion-only");
});

test("progress replay is a step function of measured points (held, never interpolated)", () => {
  const progress = [{ t: 1, fraction: 0.25 }, { t: 2, fraction: 0.5 }, { t: 4, fraction: 1 }];
  const tl = blenderTimeline(testRecord({ timeline: { run: 0, wallSeconds: 5, progressMode: "measured-progress", progress } }));
  assert.equal(tl.mode, "measured-progress-replay");
  assert.equal(blenderLifecycleAt(tl, 0.5).progress, 0);
  assert.equal(blenderLifecycleAt(tl, 1).progress, 0.25);
  assert.equal(blenderLifecycleAt(tl, 1.9).progress, 0.25, "held between events");
  assert.equal(blenderLifecycleAt(tl, 3).progress, 0.5, "no interpolation toward 1.0");
  assert.equal(blenderLifecycleAt(tl, 3).progressAt, 2);
  assert.equal(blenderLifecycleAt(tl, 5).jobState, "completed");
  assert.ok(replayMatchesRecording(tl));
});

test("conditions are validated; synchronized lanes share one job; catalog entry is a pending suggestion only", () => {
  assert.throws(() => validateBlenderCondition({ preset: "res1080-s64" }));
  assert.throws(() => validateBlenderCondition({ background: 8 }));
  assert.throws(() => validateBlenderCondition({ device: "GPU" }));
  assert.deepEqual(validateBlenderCondition({}), { preset: "res360-s32", background: 0 });
  const run = synchronizedBlenderRun({ packs: packs.slice(0, 3), condition: { preset: "res720-s128", background: 4 }, registry });
  assert.equal(new Set(run.lanes.map((l) => l.result.jobFingerprint)).size, 1);
  for (const r of run.rows) if (!run.lanes.find((l) => l.pack.id === r.packId).pack.anchor) assert.equal(r.completion.class, "Unknown");
  assert.equal(SUGGESTED_BLENDER_CATALOG_ENTRY.category.status, "pending");
  assert.equal(SUGGESTED_BLENDER_CATALOG_ENTRY.gate["blender-render"].element, "blender.activation", "activation = B3 pass AND >= 1 preset B2 pass (BLD-1 B6)");
  const st = JSON.parse(readFileSync(join(ROOT, "data/validation-status.json"), "utf8")).elements["blender.activation"];
  const els = JSON.parse(readFileSync(join(ROOT, "data/validation-status.json"), "utf8")).elements;
  applyValidation(els);
  assert.equal(CATEGORIES.find((c) => c.id === "blender").status === "available", st?.status === "pass", "available exactly when the BLD-1 activation gate passed");
});
