// Unit tests for the Simbly 2.0 feasibility simulation engine.
// Run: node --test research/lab/tests/
import test from "node:test";
import assert from "node:assert/strict";
import { simulate, frameAt, fingerprint, compareTraces, explain } from "../../../engine/shared/des.mjs";

const hw = {
  id: "t",
  evidence: "Synthetic",
  pCores: 4,
  eCores: 4,
  pSpeed: [1, 0.98, 0.96, 0.94],
  eSpeed: 0.4,
  streamRatePerSpeed: 20e9,
  memoryBandwidth: 60e9,
};
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const one = (kind, n, work) => ({ jobs: [{ id: "j", kind, tiles: n, workers: n, tileWork: work }] });

test("single compute task takes work / single-core speed", () => {
  close(simulate(hw, one("compute", 1, 2)).summary.makespan, 2);
});

test("four tasks use the 4-active-core DVFS speed", () => {
  close(simulate(hw, one("compute", 4, 1)).summary.makespan, 1 / 0.94);
});

test("fair share over 8 heterogeneous cores matches the closed form", () => {
  close(simulate(hw, one("compute", 8, 1)).summary.makespan, 8 / (4 * 0.94 + 4 * 0.4));
});

test("oversubscription time-shares total capacity", () => {
  close(simulate(hw, one("compute", 16, 1)).summary.makespan, 16 / (4 * 0.94 + 4 * 0.4));
});

test("static policy leaves the 5th thread on an efficiency core", () => {
  close(simulate(hw, one("compute", 5, 1), { policy: "static" }).summary.makespan, 1 / 0.4);
});

test("memory bandwidth caps concurrent streaming threads", () => {
  const bytes = 8e9;
  close(simulate(hw, one("stream", 1, bytes)).summary.makespan, bytes / 20e9);
  close(simulate(hw, one("stream", 6, bytes)).summary.makespan, bytes / (60e9 / 6));
});

test("background load slows a foreground pool and stops when it ends", () => {
  const base = { jobs: [{ id: "render", kind: "compute", tiles: 16, workers: 8, tileWork: 0.25 }] };
  const a = simulate(hw, base);
  const b = simulate(hw, { ...base, background: [{ id: "bg", kind: "compute", threads: 8 }] });
  assert.ok(b.summary.makespan > a.summary.makespan * 1.8);
  assert.equal(b.events.at(-1).type, "background-stop");
  close(b.events.at(-1).t, b.summary.makespan);
});

test("identical input yields identical trace fingerprint (deterministic replay)", () => {
  const sc = {
    jobs: [
      { id: "r", kind: "compute", tiles: 32, workers: 8, tileWork: 0.25 },
      { id: "m", kind: "stream", tiles: 3, workers: 3, tileWork: 4e9, arrival: 0.3 },
    ],
    background: [{ id: "bg", kind: "compute", threads: 2, arrival: 0.1 }],
  };
  const a = simulate(hw, sc),
    b = simulate(structuredClone(hw), structuredClone(sc));
  assert.equal(a.traceFingerprint, b.traceFingerprint);
  assert.equal(a.inputFingerprint, b.inputFingerprint);
  const c = simulate({ ...hw, eSpeed: 0.41 }, sc);
  assert.notEqual(a.traceFingerprint, c.traceFingerprint);
});

test("fingerprint ignores key order", () => {
  assert.equal(fingerprint({ a: 1, b: [1, { c: 2, d: 3 }] }), fingerprint({ b: [1, { d: 3, c: 2 }], a: 1 }));
});

test("work is conserved: integrated rate equals assigned work", () => {
  const sc = { jobs: [{ id: "r", kind: "compute", tiles: 20, workers: 6, tileWork: 0.3 }], background: [{ id: "bg", kind: "compute", threads: 5 }] };
  const tr = simulate(hw, sc);
  let done = 0;
  for (const s of tr.segments) for (const th of s.threads) if (!th.background) done += th.rate * (s.t1 - s.t0);
  close(done, 20 * 0.3, 1e-9);
});

test("seek reconstructs progress monotonically and ends complete", () => {
  const tr = simulate(hw, { jobs: [{ id: "r", kind: "compute", tiles: 32, workers: 8, tileWork: 0.25 }] });
  let last = -1;
  for (let i = 0; i <= 50; i++) {
    const f = frameAt(tr, (tr.summary.makespan * i) / 50);
    assert.ok(f.jobs[0].progress >= last - 1e-12);
    last = f.jobs[0].progress;
  }
  const end = frameAt(tr, tr.summary.makespan + 10);
  assert.equal(end.jobs[0].finished, true);
  close(end.jobs[0].progress, 1);
  assert.equal(frameAt(tr, 0).jobs[0].queued, 24);
});

test("explanations name the active constraints", () => {
  const tr = simulate(hw, { jobs: [{ id: "s", kind: "stream", tiles: 8, workers: 8, tileWork: 8e9 }], background: [{ id: "bg", kind: "compute", threads: 4 }] });
  const codes = explain(tr.segments[0], hw).map((x) => x.code);
  for (const c of ["oversubscribed", "efficiency-cores", "memory-bandwidth"]) assert.ok(codes.includes(c), c);
});

test("compare refuses different workloads and reports ratios for same workload", () => {
  const sc = one("compute", 8, 1);
  const a = simulate(hw, sc),
    b = simulate({ ...hw, eSpeed: 0.8 }, sc);
  const c = compareTraces(a, b);
  assert.equal(c.comparable, true);
  assert.ok(c.makespan.ratio < 1);
  assert.equal(compareTraces(a, simulate(hw, one("compute", 4, 1))).comparable, false);
});

test("invalid hardware and scenarios are rejected", () => {
  assert.throws(() => simulate({ ...hw, pSpeed: [1] }, one("compute", 1, 1)));
  assert.throws(() => simulate(hw, { jobs: [] }));
  assert.throws(() => simulate(hw, one("gpu", 1, 1)));
  assert.throws(() => simulate(hw, { jobs: [{ id: "a", kind: "compute", tiles: 1, workers: 1, tileWork: 1 }], background: [{ id: "a", kind: "compute", threads: 1 }] }));
});
