// Determinism, task lifecycle, synchronized comparison, replay/reset, solver, catalog, server allowlist.
import test from "node:test";
import assert from "node:assert/strict";
import { loadAll, readJson } from "../helpers.mjs";
import {
  synchronizedRun,
  comparable,
  evaluateRender,
  lifecycleAt,
  tilesFromTrace,
  simulate,
  renderScenario,
  fingerprint,
  renderSession,
  runRenderSession,
  frameSession,
  replayFrameSession,
  resetSession,
  serialize,
  deserialize,
  createInputLog,
  logInput,
  FRAME_PRESETS,
  solveRender,
  solveFrame,
  paretoMinimal,
  CATEGORIES,
  resolveSimulation,
  validateCondition,
} from "../../research/engine/index.mjs";
import { computeKernel } from "../../research/lab/measure/kernels.mjs";
import { EXPECTED_TILE_CHECKSUM, TILE_ITERATIONS } from "../../research/web/live/live-run.js";
import { resolvePath } from "../../server.mjs";

const { registry, packs, byId } = loadAll();

test("engine determinism: identical inputs give identical run fingerprints", () => {
  const a = synchronizedRun({ packs, condition: { workers: 8, background: 4 }, registry });
  const b = synchronizedRun({ packs, condition: { workers: 8, background: 4 }, registry });
  assert.equal(a.runFingerprint, b.runFingerprint);
  const hw = registry.require("ill.pack.performance-16").hardware;
  const t1 = simulate({ ...hw, id: "p", evidence: "x" }, renderScenario("render-tile-32", { workers: 8, background: 2 }, 0.27));
  const t2 = simulate({ ...hw, id: "p", evidence: "x" }, renderScenario("render-tile-32", { workers: 8, background: 2 }, 0.27));
  assert.equal(t1.traceFingerprint, t2.traceFingerprint);
});

test("same-condition comparison: every lane runs the identical job definition", () => {
  const run = synchronizedRun({ packs, condition: { workers: 8, background: 2 }, registry });
  assert.equal(new Set(run.lanes.map((l) => l.result.jobFingerprint)).size, 1);
  const other = synchronizedRun({ packs, condition: { workers: 8, background: 8 }, registry });
  assert.equal(comparable(run, other).comparable, false);
  const fastest = Math.min(...run.rows.filter((r) => r.completion.value !== null).map((r) => r.completion.value));
  for (const r of run.rows) if (r.completion.value !== null) assert.equal(r.relativeToFastest, r.completion.value / fastest);
});

test("comparison values are computed, not hardcoded: they change with the condition", () => {
  const vals = [0, 2, 4, 8].map((background) => synchronizedRun({ packs: [byId.get("essential-4")], condition: { workers: 8, background }, registry }).rows[0].completion.value);
  for (let i = 1; i < vals.length; i++) assert.ok(vals[i] > vals[i - 1], "more background load => slower");
});

test("task lifecycle from a model trace: waiting → running → completed, tiles monotone", () => {
  const r = evaluateRender(byId.get("performance-16"), { workers: 8, background: 8 }, registry);
  assert.equal(r.timeline.mode, "model");
  assert.equal(lifecycleAt(r.timeline, -0.1).jobState, "waiting");
  let prev = -1;
  for (let t = 0; t < r.timeline.end; t += r.timeline.end / 25) {
    const s = lifecycleAt(r.timeline, t);
    assert.equal(s.jobState, "running");
    assert.ok(s.done >= prev);
    assert.equal(s.done + s.running + s.queued, 32);
    prev = s.done;
  }
  const end = lifecycleAt(r.timeline, r.timeline.end);
  assert.equal(end.jobState, "completed");
  assert.equal(end.done, 32);
  assert.ok(lifecycleAt(r.timeline, r.timeline.end * 0.3).notes.some((n) => /시간을 나눠|효율 코어/.test(n)));
});

test("measured replay reproduces the recorded tile timeline exactly (V4)", () => {
  const meas = registry.list((x) => x.kind === "measurement" && x.workload === "render-tile-32" && x.timeline);
  if (!meas.length) return test.skip?.("no tile recording yet");
  for (const m of meas) {
    const tl = { mode: "measured-replay", tiles: m.timeline.tiles, end: Math.max(...m.timeline.tiles.map((t) => t.end)) };
    for (const tile of m.timeline.tiles) {
      const before = lifecycleAt(tl, tile.start - 1e-6).tiles[tile.tile].state;
      const during = lifecycleAt(tl, (tile.start + tile.end) / 2).tiles[tile.tile].state;
      const after = lifecycleAt(tl, tile.end).tiles[tile.tile].state;
      assert.deepEqual([before === "running", during, after], [false, "running", "done"], `${m.id} tile ${tile.tile}`);
    }
    assert.equal(lifecycleAt(tl, tl.end).done, 32);
  }
});

test("completion-only measurements never draw invented progress", () => {
  const r = evaluateRender(byId.get("wide-10"), { workers: 8, background: 0 }, registry);
  assert.equal(r.timeline.mode, "measured-completion");
  const mid = lifecycleAt(r.timeline, r.timeline.end / 2);
  assert.equal(mid.progress, null);
  assert.ok(mid.tiles.every((t) => t.state === "opaque"));
});

test("DES tile events cover all 32 tiles exactly once", () => {
  const r = evaluateRender(byId.get("essential-4"), { workers: 8, background: 0 }, registry);
  const tiles = tilesFromTrace(simulate({ ...registry.require("ill.pack.essential-4").hardware, id: "e", evidence: "x" }, renderScenario("render-tile-32", { workers: 8, background: 0 }, registry.require("ill.pack.essential-4").work.tile)));
  assert.equal(tiles.length, 32);
  assert.ok(tiles.every((t) => t.end > t.start));
  assert.equal(r.timeline.tiles.length, 32);
});

test("replay & reset: render sessions replay to the same fingerprint; frame reset clears inputs", () => {
  const s = renderSession({ packIds: ["essential-4", "balanced-8", "performance-16"], condition: { workers: 8, background: 4 } });
  const a = runRenderSession(deserialize(serialize(s)), byId, registry);
  const b = runRenderSession(resetSession(s), byId, registry);
  assert.equal(a.runFingerprint, b.runFingerprint);
  const log = createInputLog();
  for (let t = 10; t < 2000; t += 70) logInput(log, { t, kind: "look", dyaw: 0.05, dmove: 0.02 });
  const fs = frameSession({ conditions: FRAME_PRESETS.slice(1, 4), seed: 3, log, durationMs: 2500 });
  assert.equal(replayFrameSession(fs).fingerprint, replayFrameSession(deserialize(serialize(fs))).fingerprint);
  const reset = resetSession(fs);
  assert.equal(reset.log.events.length, 0);
  assert.notEqual(replayFrameSession(reset).fingerprint, replayFrameSession(fs).fingerprint);
});

test("specification solver: verdicts agree with the engine; Pareto minimal set is non-dominated", () => {
  const s = solveRender({ criterion: { maxSeconds: 1.0, workers: 8, background: 4 }, packs, registry });
  for (const v of s.packs) {
    const r = evaluateRender(byId.get(v.packId), { workers: 8, background: 4 }, registry);
    assert.equal(v.seconds, r.completion.value);
    assert.equal(v.verdict, r.completion.value === null ? "unknown" : r.completion.value <= 1 ? "satisfies" : "does-not-satisfy");
  }
  assert.equal(s.exploration.class, "Illustrative");
  for (const a of s.exploration.minimal) for (const b of s.exploration.minimal) if (a !== b) assert.ok(!(b.pCores <= a.pCores && b.eCores <= a.eCores));
  assert.deepEqual(paretoMinimal([{ a: 1, b: 2 }, { a: 2, b: 2 }, { a: 2, b: 1 }], ["a", "b"]), [{ a: 1, b: 2 }, { a: 2, b: 1 }]);
  const f = solveFrame({ chosen: FRAME_PRESETS[1], packs });
  assert.ok(f.packs.every((p) => p.class === "Unknown"), "no GPU evidence => no pack satisfies a frame requirement");
});

test("unsupported scenarios: planned categories never resolve to a running simulation", () => {
  assert.equal(CATEGORIES.length, 7, "6 Phase 2·3 categories + Blender (pending)");
  assert.notEqual(CATEGORIES.find((c) => c.id === "blender")?.status, "available", "Blender is never available without a measurement");
  for (const c of CATEGORIES.filter((x) => x.status !== "available")) {
    const r = resolveSimulation(c.id);
    assert.equal(r.ok, false, c.id);
  }
  assert.equal(resolveSimulation("nope").ok, false);
  assert.equal(resolveSimulation("rendering").ok, true);
  assert.throws(() => validateCondition("render-tile-32", { workers: 8, background: 3 }), /not a supported condition/);
  assert.throws(() => validateCondition("blender-classroom", {}), /unknown workload/);
});

test("live run kernel is the reference kernel (checksum agrees with Node)", () => {
  assert.equal(computeKernel(TILE_ITERATIONS, 0x9e3779b9), EXPECTED_TILE_CHECKSUM);
});

test("local server serves only allowlisted paths", () => {
  assert.equal(resolvePath("/v3/web/").redirect, "/web/");
  assert.ok(resolvePath("/web/").file.endsWith("index.html"));
  assert.ok(resolvePath("/research/index.html").file.endsWith("index.html"));
  assert.ok(resolvePath("/engine/shared/des.mjs").file);
  assert.ok(resolvePath("/v3/data/measurements/r1-bld1-a1-outputs/res360-s32.png").file.endsWith("research/data/measurements/r1-bld1-a1-outputs/res360-s32.png"));
  for (const p of ["/package.json", "/lab/v2/results/measurements-m2-run2.json", "/v3/web/../../.env", "/.runtime/releases/x", "/v3/tools/build-evidence.mjs"]) assert.equal(resolvePath(p).status, 404, p);
  assert.equal(resolvePath("/").redirect, "/web/");
  assert.equal(typeof fingerprint({ a: 1 }), "string");
});

test("service footer version metadata matches actual research engine and pack versions",async()=>{
  const { DEV_ENGINE_VERSION, CATALOG_VERSION }=await import("../../research/engine/index.mjs");
  const metadata=readJson("data/research-versions.json");
  assert.deepEqual(metadata,{dev:DEV_ENGINE_VERSION,catalog:CATALOG_VERSION,packs:readJson("research/data/spec-packs.json").version});
});
