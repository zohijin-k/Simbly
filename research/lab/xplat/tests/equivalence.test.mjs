// Cross-platform workload equivalence: the Windows kit must run exactly the Mac workload.
// Run: node --test research/lab/xplat/tests/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { computeKernel, makeStreamBuffer, streamKernel } from "../kit/node/kernels.mjs";
import { sessionPlan } from "../kit/node/common.mjs";
import { calibrationSet } from "../analysis/models.mjs";

const XPLAT = new URL("..", import.meta.url).pathname;
const V2 = join(XPLAT, "..");
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const proto = json(join(XPLAT, "protocol", "xplat-protocol-1.json"));
const smoke = json(join(XPLAT, "protocol", "xplat-smoke.json"));
const v2 = json(join(V2, "measure", "protocol-v2.json"));

test("timed workload sources in the kit are byte-identical to the Mac harness", () => {
  for (const f of ["kernels.mjs", "worker.mjs", "harness-lib.mjs"]) assert.equal(sha(join(XPLAT, "kit", "node", f)), sha(join(V2, "measure", f)), f);
});

test("kit protocols are byte-identical to the registered protocols", () => {
  for (const f of ["xplat-protocol-1.json", "xplat-smoke.json"]) assert.equal(sha(join(XPLAT, "kit", "protocol", f)), sha(join(XPLAT, "protocol", f)), f);
});

test("registered protocol reuses the 28 Mac conditions, units, repetitions and cooldown unchanged", () => {
  assert.deepEqual(proto.scenarios, v2.scenarios);
  assert.equal(proto.scenarios.length, 28);
  assert.deepEqual(proto.units, v2.units);
  assert.equal(proto.repetitions, v2.repetitions);
  assert.equal(proto.cooldownMs, v2.cooldownMs);
  assert.equal(proto.derivedFrom.sha256, sha(join(V2, "measure", "protocol-v2.json")));
});

test("expected checksums equal every checksum recorded in the Mac measurements", () => {
  for (const f of ["measurements-m2-run1.json", "measurements-m2-run2.json"]) {
    const d = json(join(V2, "results", f));
    for (const r of d.runs) for (const t of r.tasks) assert.equal(t.checksum, proto.expectedChecksums[t.kind], `${f} ${r.scenario} ${t.kind}`);
  }
});

test("kernel checksums recomputed here equal the registered values (integer/IEEE-exact work)", () => {
  const u = proto.units;
  assert.equal(computeKernel(u.compute.iterations, 0x9e3779b9), proto.expectedChecksums.compute);
  assert.equal(computeKernel(u.tile.iterations, 0x9e3779b9), proto.expectedChecksums.tile);
  assert.equal(streamKernel(makeStreamBuffer(u.stream.bytes), u.stream.passes), proto.expectedChecksums.stream);
  // Stream sums are multiples of 0.5 far below 2^53: exact in IEEE double on any platform.
  assert.ok(proto.expectedChecksums.stream < 2 ** 53 && Number.isInteger(proto.expectedChecksums.stream * 2));
  const s = smoke.units;
  assert.equal(computeKernel(s.compute.iterations, 0x9e3779b9), smoke.expectedChecksums.compute);
  assert.equal(computeKernel(s.tile.iterations, 0x9e3779b9), smoke.expectedChecksums.tile);
  assert.equal(streamKernel(makeStreamBuffer(s.stream.bytes), s.stream.passes), smoke.expectedChecksums.stream);
});

test("the kit's seeded order reproduces the recorded Mac run orders", () => {
  for (const [f, p] of [
    ["measurements-m2-run1.json", json(join(V2, "measure", "protocol-v1.json"))],
    ["measurements-m2-run2.json", v2],
  ]) {
    const d = json(join(V2, "results", f));
    const plan = sessionPlan(p, p.orderSeed);
    assert.equal(d.runs.length, plan.length);
    d.runs.forEach((r, i) => {
      assert.equal(r.scenario, plan[i].sc.id, `${f} order ${i}`);
      assert.equal(r.rep, plan[i].rep, `${f} order ${i}`);
    });
  }
});

test("calibration rule reproduces the Mac training set and gives the registered Windows set", () => {
  assert.deepEqual(calibrationSet(4, 4), v2.split.training);
  assert.deepEqual(calibrationSet(proto.split.registeredFor.performanceCores, proto.split.registeredFor.efficiencyCores), proto.split.registeredCalibrationSet);
  assert.equal(proto.scenarios.length - proto.split.registeredCalibrationSet.length, 22);
});

test("Mac ratios used by the B-ratio-transfer secondary model come from validation-run2", () => {
  const d = json(join(V2, "results", "validation-run2.json")).results[0].calibration.derived;
  const r = proto.models.secondary["B-ratio-transfer"].macRatios;
  assert.equal(r.eToPSingleRatio, d.eToPSingleRatio);
  assert.equal(r.pAllCoreToSingleRatio, d.pAllCoreToSingleRatio);
  assert.equal(r.bandwidthToSingleStreamRatio, d.memoryBandwidthGBps / d.singleThreadStreamGBps);
});

test("timed path has no platform-specific imports", () => {
  const worker = readFileSync(join(XPLAT, "kit", "node", "worker.mjs"), "utf8");
  const kernels = readFileSync(join(XPLAT, "kit", "node", "kernels.mjs"), "utf8");
  assert.deepEqual([...worker.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort(), ["./kernels.mjs", "node:worker_threads"]);
  assert.equal([...kernels.matchAll(/import /g)].length, 0);
});

test("PowerShell scripts are ASCII-only (Windows PowerShell 5.1 reads BOM-less files as ANSI)", () => {
  for (const f of ["run-measurement.ps1", "setup-runtime.ps1", "windows/collect-metadata.ps1", "windows/telemetry.ps1", "run-measurement.cmd"]) {
    const b = readFileSync(join(XPLAT, "kit", f));
    assert.ok(b.every((x) => x === 9 || x === 10 || x === 13 || (x >= 32 && x < 127)), f);
  }
  assert.ok(readFileSync(join(XPLAT, "kit", "run-measurement.cmd"), "latin1").includes("\r\n"), "cmd uses CRLF");
});
