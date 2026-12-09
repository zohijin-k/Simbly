import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compatibility,
  evaluate,
  diff,
  normalize,
  hash,
  RuleRegistry,
  defaultRegistry,
  executeRule,
} from "../packages/engine-reference/dist/engine-reference/src/index.js";
import { snapshot, at } from "./helpers.mjs";
test("A: full valid fixture build and exact KRW total", () => {
  const x = evaluate(snapshot(), at);
  assert.equal(x.compatibility.aggregateStatus, "Compatible");
  assert.equal(x.compatibility.complete, true);
  assert.equal(x.price.knownSubtotal, "1065000");
  assert.equal(x.compatibility.results.length, 9);
});
for (const [name, rule, status] of [
  ["socketMismatch", "COMP-01", "Incompatible"],
  ["ramGeneration", "COMP-04", "Incompatible"],
  ["memoryCapacity", "COMP-05", "Incompatible"],
  ["gpuLength", "COMP-08", "Incompatible"],
  ["coolerHeight", "COMP-09", "Incompatible"],
  ["coolerHeight", "COMP-10", "Incompatible"],
  ["formFactor", "COMP-07", "Incompatible"],
  ["psuWarning", "COMP-PSU", "Warning"],
  ["unknown", "COMP-08", "Unknown"],
  ["incomplete", "COMP-REQUIRED", "Unknown"],
])
  test(`${name}: ${rule} returns ${status}`, () => {
    const report = compatibility(snapshot(name));
    const result = report.results.find((x) => x.ruleId === rule);
    assert.equal(result.status, status);
    assert.ok(result.explanationCode);
    if (status === "Unknown") assert.ok(result.missingFields.length);
    else assert.ok(result.relatedInstallationIds.length);
  });
test("all independent compound violations remain visible", () => {
  const report = compatibility(snapshot("compound"));
  assert.ok(
    report.results.filter((x) => x.status === "Incompatible").length >= 5,
  );
  assert.equal(report.aggregateStatus, "Incompatible");
});
test("all non-known required spec states yield Unknown; never Compatible", () => {
  for (const state of ["Unknown", "Unsupported", "NotApplicable"]) {
    const s = snapshot();
    s.installations.find(
      (x) => x.slotKey === "GPU",
    ).componentSnapshot.specs.lengthUm = { state, reason: "test" };
    assert.equal(
      compatibility(s).results.find((x) => x.ruleId === "COMP-08").status,
      "Unknown",
    );
  }
});
test("required component missing does not imply NotApplicable", () => {
  const s = snapshot();
  s.installations = [];
  const r = compatibility(s);
  assert.equal(r.aggregateStatus, "Unknown");
  assert.equal(r.complete, false);
  assert.ok(r.results.every((x) => x.status === "Unknown"));
});
test("memory kit quantities consume slots and capacity", () => {
  const s = snapshot();
  s.installations.find((x) => x.slotKey === "Memory").quantity = 3;
  assert.equal(
    compatibility(s).results.find((x) => x.ruleId === "COMP-05").status,
    "Incompatible",
  );
});
test("clearance equality passes, one micrometre over fails", () => {
  const s = snapshot();
  const gpu = s.installations.find((x) => x.slotKey === "GPU");
  gpu.componentSnapshot.specs.lengthUm.value = "330000";
  assert.equal(
    compatibility(s).results.find((x) => x.ruleId === "COMP-08").status,
    "Compatible",
  );
  gpu.componentSnapshot.specs.lengthUm.value = "330001";
  assert.equal(
    compatibility(s).results.find((x) => x.ruleId === "COMP-08").status,
    "Incompatible",
  );
});
test("normalization preserves integer precision and rejects invalid/lossy units", () => {
  assert.equal(normalize("12.125", "mm"), "12125");
  assert.equal(normalize("650", "W"), "650000");
  assert.equal(normalize("16", "GiB"), "17179869184");
  assert.equal(normalize("9007199254740993", "KRW"), "9007199254740993");
  for (const v of ["-1", "NaN", "1e3", "1.0001"])
    assert.throws(() => normalize(v, "mm"));
  assert.throws(() => normalize("0.5", "KRW"));
});
test("invalid references, duplicates, malformed unit and overflow are rejected", () => {
  const s = snapshot();
  s.installations[0].quantity = -1;
  assert.throws(() => evaluate(s, at));
  const a = snapshot();
  a.installations.push(a.installations[0]);
  assert.throws(() => evaluate(a, at));
  const b = snapshot();
  b.installations[0].componentVersionId = "fake";
  assert.throws(() => evaluate(b, at));
  const c = snapshot();
  c.installations[0].componentSnapshot.specs.powerLimitMw.value = 88;
  assert.throws(() => evaluate(c, at));
  const d = snapshot();
  d.installations[0].priceSnapshot.amountMinor = "9".repeat(30);
  d.installations[1].priceSnapshot.amountMinor = "9".repeat(30);
  assert.throws(() => evaluate(d, at));
});
test("determinism and canonical hash survive input installation reordering", () => {
  const s = snapshot(),
    a = evaluate(s, at);
  assert.deepEqual(a, evaluate(structuredClone(s), at));
  const b = structuredClone(s);
  b.installations.reverse();
  assert.deepEqual(a, evaluate(b, at));
  assert.equal(hash(s), hash(b));
});
test("registry supports individual execution and refuses duplicate ids", () => {
  const r = defaultRegistry().rules()[0];
  assert.equal(executeRule(r, snapshot()).status, "Compatible");
  assert.throws(() => new RuleRegistry().register(r).register(r));
});
test("D: historical branching diff preserves base and separates same chip distinct SKUs", () => {
  const base = snapshot(),
    original = JSON.stringify(base),
    after = snapshot("gpuLength");
  const result = diff(base, after, at);
  assert.equal(result.replaced.length, 1);
  assert.equal(result.replaced[0].slotKey, "GPU");
  assert.equal(result.costDelta, "100000");
  assert.equal(result.unchanged.length, 7);
  assert.equal(JSON.stringify(base), original);
  assert.equal(
    base.installations[1].componentSnapshot.sku.chipFamilyId,
    after.installations[1].componentSnapshot.sku.chipFamilyId,
  );
});
test("added/removed/quantity differences and incomplete price delta", () => {
  const a = snapshot(),
    b = snapshot();
  b.installations.pop();
  const r = diff(a, b, at);
  assert.equal(r.removed.length, 1);
  assert.equal(diff(b, a, at).added.length, 1);
  b.installations[0].priceSnapshot = null;
  assert.equal(diff(a, b, at).costDelta, null);
  assert.ok(diff(a, b, at).costDeltaReason);
});
test("compound AND retains known violations even if another required field is unknown", () => {
  const s = snapshot("memoryCapacity");
  s.installations.find(
    (x) => x.slotKey === "CPU",
  ).componentSnapshot.specs.memoryMaxBytes = {
    state: "Unknown",
    reason: "missing CPU limit",
  };
  const result = compatibility(s).results.find((x) => x.ruleId === "COMP-05");
  assert.equal(result.status, "Incompatible");
  assert.ok(result.missingFields.includes("CPU.memoryMaxBytes"));
});
