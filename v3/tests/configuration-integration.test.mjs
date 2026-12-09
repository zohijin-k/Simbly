import test from "node:test";
import assert from "node:assert/strict";
import Ajv from "ajv";
import { readJson } from "./helpers.mjs";
import { fixture } from "./configuration-fixture.mjs";
import { makeConfigurationRecord } from "../engine/configuration/records.mjs";
import {
  configurationDigest,
  toImportDraft,
  planImport,
  toExistingBuildRevision,
} from "../integration/configuration-adapter.mjs";
const make = () =>
  makeConfigurationRecord(fixture().service, {
    id: "local-a",
    createdAt: "2026-11-30T10:00:00.000Z",
  });
const schema = readJson("v3/integration/configuration-import.schema.json");
const validate = new Ajv({ strict: false }).compile(schema);
test("integration draft: adapter satisfies isolated JSON schema", async () =>
  assert.equal(
    validate(await toImportDraft(make())),
    true,
    JSON.stringify(validate.errors),
  ));
test("integration draft: content hash stable across object key order", async () => {
  const a = make(),
    b = Object.fromEntries(Object.entries(a).reverse());
  assert.equal(await configurationDigest(a), await configurationDigest(b));
});
test("integration draft: changed workload produces a new hash", async () => {
  const a = make(),
    b = structuredClone(a);
  b.workload.preferences.purpose = "changed";
  assert.notEqual(await configurationDigest(a), await configurationDigest(b));
});
test("integration draft: no source mutation and repeat imports are idempotent", async () => {
  const a = make(),
    before = JSON.stringify(a),
    r = await planImport([a, a]);
  assert.equal(r.accepted.length, 1);
  assert.deepEqual(r.duplicates, ["local-a"]);
  assert.equal(r.writes, 0);
  assert.equal(JSON.stringify(a), before);
});
test("integration draft: known digest is retained without a write", async () => {
  const a = make(),
    r = await planImport([a], [await configurationDigest(a)]);
  assert.equal(r.accepted.length, 0);
  assert.equal(r.writes, 0);
});
test("integration draft: corrupt input remains available in quarantine", async () => {
  const bad = { id: "original", value: 7 },
    r = await planImport([bad, make()]);
  assert.deepEqual(r.quarantine[0].original, bad);
  assert.equal(r.accepted.length, 1);
});
test("integration draft: cannot claim owner or purchase recommendation", async () => {
  const d = await toImportDraft(make());
  assert.equal(validate({ ...d, ownerRef: "claimed" }), false);
  assert.equal(validate({ ...d, purchaseRecommendation: "buy" }), false);
});
test("integration draft: existing PC revision conversion remains blocked", () =>
  assert.throws(() => toExistingBuildRevision(make()), /disabled/));
