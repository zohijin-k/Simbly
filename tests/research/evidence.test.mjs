// Evidence classification, provenance tracking and Unknown handling.
import test from "node:test";
import assert from "node:assert/strict";
import { loadAll, readJson, sha256, clone } from "../helpers.mjs";
import { createRegistry, evidenced, unknown, traceProvenance, validateRecord, synchronizedRun, evaluateRender, median } from "../../research/engine/index.mjs";

const { registry, regDoc, packs, byId } = loadAll();

test("reuse reproduces the published v2 Model B verdicts exactly", () => {
  const r1 = registry.require("model.r1.B").validation;
  const r2 = registry.require("model.r2.B").validation;
  assert.deepEqual([r1.heldOut.medianApe, r1.heldOut.maxApe, r1.status], [0.028401, 0.084374, "preregistered-pass"]);
  assert.deepEqual([r2.heldOut.medianApe, r2.heldOut.maxApe, r2.status], [0.063694, 0.228379, "preregistered-fail"]);
  const ev = readJson("research/lab/xplat/results/evaluations/win-20261129-144502Z/evaluation.json");
  assert.equal(r2.heldOut.maxApe.toFixed(6), ev.acceptance.crossDeviceModelValid.maxApe.toFixed(6));
});

test("measured values come from raw files: medians recomputed independently", () => {
  const raw = readJson("research/lab/results/measurements-m2-run2.json");
  for (const sc of ["C-p8-b0", "C-p8-b4", "C-p4-b4"]) {
    const xs = raw.runs.filter((r) => r.scenario === sc).map((r) => r.pool.jobSeconds);
    assert.equal(registry.require(`m.r1.v2run2.${sc}`).stats.median, median(xs), sc);
  }
});

test("every Measured value in a synchronized run traces to a source file whose SHA256 matches", () => {
  for (const background of [0, 2, 4, 8]) {
    const run = synchronizedRun({ packs, condition: { workers: 8, background }, registry });
    for (const row of run.rows) {
      const prov = traceProvenance(registry, row.completion);
      if (row.completion.class === "Measured") {
        assert.equal(prov.length, 1);
        assert.equal(sha256(prov[0].source.path), prov[0].source.sha256, prov[0].source.path);
        assert.ok(prov[0].rights?.internalUse);
      }
      if (row.completion.class === "Illustrative") assert.equal(prov[0].class, "Illustrative");
    }
  }
});

test("Unknown values never carry a number; evidenced(null) degrades to Unknown", () => {
  assert.equal(evidenced(null, "Measured", ["x"]).class, "Unknown");
  assert.equal(evidenced(NaN, "Modeled", ["x"]).value, null);
  assert.equal(unknown("no").value, null);
  assert.throws(() => evidenced(1, "Measured", []), /requires evidence/);
  assert.throws(() => evidenced(1, "Guess", ["x"]), /invalid class/);
});

test("model that FAILED pre-registered validation (R2, G5) never yields a Modeled value", () => {
  const r = evaluateRender(byId.get("wide-10"), { workers: 4, background: 2 }, registry);
  assert.equal(r.completion.class, "Unknown");
  assert.equal(r.completion.value, null);
  assert.ok(r.completion.estimate > 0, "estimate kept for expert view only");
  assert.match(r.completion.reason, /G5/);
});

test("EVP-1 V1 failure action: R1 model outputs are downgraded to Unknown unless EVP-2 V1 passed", () => {
  const m = registry.require("model.r1.B");
  const evals = m.experienceValidations ?? [];
  const e1 = evals.find((e) => e.protocol === "simbly-v3-evp-1");
  const e2 = evals.find((e) => e.protocol === "simbly-v3-evp-2");
  const r = evaluateRender(byId.get("balanced-8"), { workers: 4, background: 2 }, registry);
  if (e1 && e1.pass === false && !(e2 && e2.pass === true)) {
    assert.equal(m.class, "Unknown");
    assert.equal(r.completion.class, "Unknown");
    assert.match(r.completion.reason, /EVP-1/);
  } else assert.equal(r.completion.class, m.class === "Modeled" ? "Modeled" : "Unknown");
});

test("registry rejects inconsistent records", () => {
  const bad = clone(regDoc);
  bad.records.find((r) => r.id === "model.r2.B").class = "Modeled"; // claiming Modeled for a failed model
  assert.throws(() => createRegistry(bad), /requires a pre-registered PASS/);
  const bad2 = clone(regDoc);
  delete bad2.records.find((r) => r.kind === "measurement").source.sha256;
  assert.throws(() => createRegistry(bad2), /sha256/);
  assert.deepEqual(validateRecord({ id: "x", kind: "illustrative", class: "Measured", description: "d", scope: "s" }).length > 0, true);
});

test("all four evidence classes are produced by the real engine for supported conditions", () => {
  const seen = new Set();
  for (const workers of [8, 4]) for (const background of [0, 2, 4, 8]) for (const row of synchronizedRun({ packs, condition: { workers, background }, registry }).rows) seen.add(row.completion.class);
  for (const c of ["Measured", "Illustrative", "Unknown"]) assert.ok(seen.has(c), c);
  // Modeled appears only when a model passes every registered validation; with a synthetic passing model it must appear:
  const doc = clone(regDoc);
  const m = doc.records.find((r) => r.id === "model.r1.B");
  m.class = "Modeled";
  const reg2 = createRegistry(doc);
  const r = evaluateRender(byId.get("balanced-8"), { workers: 4, background: 2 }, reg2);
  assert.equal(r.completion.class, "Modeled");
  assert.ok(r.completion.errorBand.heldOutMaxApe > 0);
});
