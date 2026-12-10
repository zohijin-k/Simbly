// Frame timing, input latency, representability, browser-limit handling, synchronized input, replay.
import test from "node:test";
import assert from "node:assert/strict";
import { vsyncs } from "../helpers.mjs";
import {
  FRAME_PRESETS,
  createFramePlanner,
  meanFrameMs,
  createInputLog,
  logInput,
  createLane,
  createLaneStats,
  replayLane,
  representability,
  estimateDisplay,
  assessBrowser,
  expectedPresentedMs,
  inputFingerprint,
  inputAppliedBy,
  createIntegrator,
  validateFrameCondition,
  SIM_TICK_MS,
  CAMERA_START,
} from "../../research/engine/index.mjs";

const P = Object.fromEntries(FRAME_PRESETS.map((p) => [p.id, p]));

test("frame plan is a pure function of (condition, seed)", () => {
  const a = createFramePlanner(P["uneven-45"], 3).planUntil(5000).map((f) => f.end);
  const b = createFramePlanner(P["uneven-45"], 3).planUntil(5000).map((f) => f.end);
  const c = createFramePlanner(P["uneven-45"], 4).planUntil(5000).map((f) => f.end);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test("mean frame interval matches the condition (jitter zero-mean, spikes included)", () => {
  for (const p of FRAME_PRESETS) {
    const fs = createFramePlanner(p, 9).planUntil(120_000);
    const mean = fs.reduce((s, f) => s + (f.end - f.start), 0) / fs.length;
    assert.ok(Math.abs(mean - meanFrameMs(p)) / meanFrameMs(p) < 0.05, `${p.id}: ${mean} vs ${meanFrameMs(p)}`);
  }
});

function presentOn(condition, displayMs, untilMs, seed = 1) {
  const log = createInputLog();
  const lane = createLane({ id: "x", condition, seed, log });
  const stats = createLaneStats();
  for (const v of vsyncs(displayMs, untilMs)) stats.onRefresh(v, lane.present(v));
  return stats.summary();
}

test("presented timing on a simulated 60 Hz display (V5 logic)", () => {
  const D = 1000 / 60;
  for (const id of ["steady-60", "low-30", "uneven-45", "laggy-60"]) {
    const s = presentOn(P[id], D, 30_000);
    const exp = expectedPresentedMs(P[id], D);
    assert.ok(Math.abs(s.presentedIntervalMeanMs - exp) / exp <= 0.1, `${id}: mean ${s.presentedIntervalMeanMs} vs expected ${exp}`);
  }
  const low = presentOn(P["low-30"], D, 10_000);
  assert.ok(low.repeatFraction > 0.4, "30 fps on 60 Hz repeats about every other refresh");
  const uneven = presentOn(P["uneven-45"], D, 30_000);
  assert.ok(uneven.presentedIntervalP95Ms > uneven.presentedIntervalMedianMs * 1.5, "stutter visible in p95");
});

test("conditions above the display refresh are flagged, never claimed", () => {
  const r60 = representability(P["smooth-120"], 60);
  assert.equal(r60.representable, false);
  assert.ok(r60.message.includes("60"));
  assert.equal(representability(P["smooth-120"], 120).representable, true);
  const s = presentOn(P["smooth-120"], 1000 / 60, 10_000);
  assert.ok(Math.abs(s.presentedIntervalMedianMs - 1000 / 60) < 0.01, "120 fps shows as 60 Hz");
  assert.ok(s.droppedFrames > 0, "frames that the display could not show are counted as dropped");
});

test("display estimate and browser degradation detection", () => {
  const d = estimateDisplay(Array(120).fill(1000 / 120));
  assert.ok(Math.abs(d.hz - 120) < 0.5);
  assert.equal(estimateDisplay([16, 17]), null);
  const healthy = assessBrowser(Array(120).fill(16.7), 16.7);
  assert.equal(healthy.degraded, false);
  const slow = assessBrowser([...Array(80).fill(16.7), ...Array(40).fill(50)], 16.7);
  assert.equal(slow.degraded, true);
  assert.ok(slow.message);
});

test("input latency: added delay shows up between input and first frame that reflects it (V6 logic)", () => {
  const D = 1000 / 60;
  for (const L of [0, 120]) {
    const cond = { ...P["steady-60"], latencyMs: L };
    const log = createInputLog();
    const lane = createLane({ id: "x", condition: cond, seed: 2, log });
    const stats = createLaneStats();
    const inputs = [500, 1300, 2100, 2900, 3700];
    let i = 0;
    for (const v of vsyncs(D, 5000)) {
      while (i < inputs.length && inputs[i] <= v) {
        const e = logInput(log, { t: inputs[i], kind: "look", dyaw: 0.1, dmove: 0 });
        stats.onInput(inputs[i], e.t + L);
        i++;
      }
      stats.onRefresh(v, lane.present(v));
    }
    const s = stats.summary();
    assert.equal(s.inputLatencySamples, inputs.length);
    const hi = L + meanFrameMs(cond) + 2 * D + SIM_TICK_MS;
    assert.ok(s.inputLatencyMedianMs >= L && s.inputLatencyMedianMs <= hi, `L=${L}: ${s.inputLatencyMedianMs} not in [${L}, ${hi}]`);
  }
});

test("inputAppliedBy matches the integrator's fixed-step rule", () => {
  const log = createInputLog();
  logInput(log, { t: 10, kind: "look", dyaw: 1, dmove: 0 });
  for (const T of [10, 14, 15, 20, 30]) {
    const integ = createIntegrator(log, 0);
    const yaw = integ.advanceTo(T).yaw;
    assert.equal(yaw >= 1, inputAppliedBy(10, T), `T=${T}`);
  }
  const integ = createIntegrator(log, 0);
  integ.advanceTo(50);
  assert.throws(() => integ.advanceTo(40), /backwards/);
});

test("synchronized input: lanes share one log; equal latency => identical camera at equal sample time", () => {
  const log = createInputLog();
  for (let t = 100; t < 3000; t += 137) logInput(log, { t, kind: "axes", forward: (t / 137) % 2 ? 1 : 0, strafe: 0, turn: 0.5 });
  const a = createIntegrator(log, 0),
    b = createIntegrator(log, 0),
    c = createIntegrator(log, 120);
  for (const T of [500, 1500, 2999]) {
    assert.deepEqual(a.advanceTo(T), b.advanceTo(T));
    assert.notDeepEqual(c.advanceTo(T), a.advanceTo(T));
  }
  assert.equal(inputFingerprint(log), inputFingerprint({ events: log.events.map((e) => ({ ...e, inputTs: 1 })) }), "device timestamps do not change the logical log");
});

test("deterministic replay: same log + condition + seed => same frame states (3 repetitions, V8 logic)", () => {
  const log = createInputLog();
  for (let t = 50; t < 4000; t += 91) logInput(log, { t, kind: "look", dyaw: 0.03, dmove: 0.05 });
  for (const p of FRAME_PRESETS) {
    const f = [1, 2, 3].map(() => replayLane({ condition: p, seed: 5, log, until: 4000 }).fingerprint);
    assert.equal(new Set(f).size, 1, p.id);
  }
  const other = replayLane({ condition: P["steady-60"], seed: 5, log: createInputLog(), until: 4000 }).fingerprint;
  assert.notEqual(other, replayLane({ condition: P["steady-60"], seed: 5, log, until: 4000 }).fingerprint);
});

test("autopilot is a function of time, replaced by the first manual input", () => {
  const log = createInputLog();
  const auto = createIntegrator(log, 0, { autopilot: true });
  const s1 = auto.advanceTo(1000);
  assert.ok(Math.abs(s1.yaw) > 0 || Math.abs(s1.z - CAMERA_START.z) > 0);
  const log2 = createInputLog();
  logInput(log2, { t: 0, kind: "manual" });
  const man = createIntegrator(log2, 0, { autopilot: true }).advanceTo(1000);
  assert.equal(man.z, CAMERA_START.z);
});

test("camera stays inside the scene bounds", () => {
  const log = createInputLog();
  logInput(log, { t: 0, kind: "axes", forward: 1, strafe: 0, turn: 0 });
  const s = createIntegrator(log, 0).advanceTo(60_000);
  assert.ok(Math.hypot(s.x, s.z) <= 26 + 1e-9);
});

test("frame conditions outside limits are rejected", () => {
  assert.throws(() => validateFrameCondition({ ...P["steady-60"], targetFps: 1000 }), /targetFps/);
  assert.throws(() => validateFrameCondition({ ...P["steady-60"], latencyMs: -5 }), /latencyMs/);
});
