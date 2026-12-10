import test from "node:test";
import assert from "node:assert/strict";
import { createGpuDemoLog } from "../../web/components/gpu-demo.js";
import { createIntegrator, inputFingerprint } from "../../research/engine/index.mjs";
test("the comparison example moves the same camera left and right, then returns to rest", () => {
  const log = createGpuDemoLog(),
    copy = createGpuDemoLog();
  assert.equal(inputFingerprint(log), inputFingerprint(copy));
  const a = createIntegrator(log, 0),
    b = createIntegrator(copy, 150);
  const first = { ...a.advanceTo(800) };
  const second = { ...a.advanceTo(2240) };
  assert.ok(first.yaw > 0.5);
  assert.ok(second.yaw < -0.5);
  const end = { ...a.advanceTo(4600) },
    delayed = { ...b.advanceTo(4600) };
  assert.ok(Math.abs(end.yaw) < 1e-8);
  assert.ok(Math.abs(delayed.yaw - end.yaw) < 1e-8);
  assert.deepEqual([end.x, end.z], [0, -22]);
  assert.deepEqual([delayed.x, delayed.z], [0, -22]);
  assert.equal(
    inputFingerprint(log),
    inputFingerprint(copy),
    "replaying must not mutate the shared gesture",
  );
});
