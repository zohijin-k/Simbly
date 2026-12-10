// Spec Pack schema: separation of physical / parameters / measured, Unknown rules, no core-count shortcuts.
import test from "node:test";
import assert from "node:assert/strict";
import { loadAll, clone } from "../helpers.mjs";
import { loadPacks, validatePack, evaluateRender, createRegistry, resolveField } from "../../research/engine/index.mjs";

const { registry, regDoc, packDoc, packs, byId } = loadAll();

test("at least three valid virtual packs, none marked purchase-validated", () => {
  assert.ok(packs.length >= 3);
  for (const p of packs) {
    assert.equal(p.virtual, true);
    assert.equal(p.purchaseValidated, false);
    assert.deepEqual(validatePack(p, registry), []);
  }
});

test("physical facts, model parameters and direct measurements are separate layers", () => {
  const b = byId.get("balanced-8");
  assert.ok(b.physical["cpu.performanceCores"]);
  assert.ok(b.parameters["cpu.throughputModel"].ref);
  assert.ok(b.measured["cpu.singleThreadCUps"].ref);
  assert.equal(resolveField(b.measured["memory.streamGBps"], registry).class, "Measured");
  assert.equal(resolveField(b.physical["storage.capacityGB"], registry).class, "Unknown");
});

test("Unknown fields must have null values; claimed values need evidence of the matching class", () => {
  const p = clone(byId.get("essential-4"));
  p.physical["gpu.vramGB"] = { value: 8, class: "Unknown", evidence: [] };
  assert.match(validatePack(p, registry).join("\n"), /Unknown must have value null/);
  const q = clone(byId.get("essential-4"));
  q.physical["cpu.performanceCores"] = { value: 4, class: "Measured", evidence: ["ill.pack.physical"] };
  assert.match(validatePack(q, registry).join("\n"), /Measured field cites Illustrative/);
  const r = clone(byId.get("essential-4"));
  r.physical["memory.capacityGB"] = { value: 16, class: "Illustrative", evidence: [] };
  assert.match(validatePack(r, registry).join("\n"), /needs evidence/);
});

test("purchase validation cannot be claimed and packs must stay virtual", () => {
  const p = clone(byId.get("balanced-8"));
  p.purchaseValidated = true;
  assert.match(validatePack(p, registry).join("\n"), /purchaseValidated/);
  const q = clone(byId.get("balanced-8"));
  q.virtual = false;
  assert.match(validatePack(q, registry).join("\n"), /virtual/);
});

test("core count alone is never a throughput: a model without a per-core speed table is rejected", () => {
  const doc = clone(regDoc);
  const rec = doc.records.find((r) => r.id === "ill.pack.essential-4");
  rec.hardware = { pCores: 4, eCores: 0 }; // counts only
  const reg = createRegistry(doc);
  assert.match(validatePack(byId.get("essential-4"), reg).join("\n"), /per-core throughput table required/);
  const r = evaluateRender(byId.get("essential-4"), { workers: 8, background: 0 }, reg);
  assert.equal(r.completion.class, "Unknown");
});

test("same core count with different per-core throughput gives different results", () => {
  const doc = clone(regDoc);
  const fast = doc.records.find((r) => r.id === "ill.pack.essential-4");
  const slow = clone(fast);
  slow.id = "ill.pack.slow-4";
  slow.hardware.pSpeed = fast.hardware.pSpeed.map((x) => x * 0.6);
  doc.records.push(slow);
  const reg = createRegistry(doc);
  const pSlow = clone(byId.get("essential-4"));
  pSlow.id = "slow-4";
  pSlow.models["render-tile-32"] = "ill.pack.slow-4";
  pSlow.parameters["cpu.throughputModel"] = { ref: "ill.pack.slow-4" };
  const a = evaluateRender(byId.get("essential-4"), { workers: 8, background: 0 }, reg).completion.value;
  const b = evaluateRender(pSlow, { workers: 8, background: 0 }, reg).completion.value;
  assert.ok(b > a * 1.5, `${a} vs ${b}`);
});

test("GPU memory does not imply GPU performance: VRAM known, throughput Unknown", () => {
  const p = clone(byId.get("performance-16"));
  p.physical["gpu.vramGB"] = { value: 16, class: "Illustrative", evidence: ["ill.pack.physical"] };
  assert.deepEqual(validatePack(p, registry), []);
  assert.equal(resolveField(p.parameters["gpu.throughput"], registry).class, "Unknown");
});

test("model topology must match physical topology; anchored packs cannot borrow another device", () => {
  const p = clone(byId.get("wide-10"));
  p.models["render-tile-32"] = "model.r1.B";
  const errs = validatePack(p, registry).join("\n");
  assert.match(errs, /topology/);
  assert.match(errs, /other device/);
  const set = clone(packDoc);
  set.packs = set.packs.slice(0, 2);
  assert.throws(() => loadPacks(set, registry), /at least three packs/);
});
