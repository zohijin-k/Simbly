import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { validateContract } from "../scripts/schema.mjs";
import { validateDataset } from "../scripts/validate-fixtures.mjs";
import { dataset, snapshot, at } from "./helpers.mjs";
import {
  evaluate,
  diff,
} from "../packages/engine-reference/dist/engine-reference/src/index.js";
test("all fixtures, snapshot, evaluation and diff conform to shared schema", () => {
  validateDataset(dataset);
  validateContract("Snapshot", snapshot());
  validateContract("Evaluation", evaluate(snapshot(), at));
  validateContract("BuildDiff", diff(snapshot(), snapshot("unknown"), at));
});
test("invalid schema, negative money, invalid time and fixture mixing fail", () => {
  for (const mutate of [
    (x) => (x.schemaVersion = "2"),
    (x) => (x.prices[0].amountMinor = "-1"),
    (x) => (x.prices[0].observedAt = "yesterday"),
    (x) => (x.components[0].isFixture = false),
    (x) =>
      (x.components[0].specs.socket = {
        state: "Known",
        value: "LAB-A",
        evidenceRefs: [],
      }),
  ]) {
    const d = structuredClone(dataset);
    mutate(d);
    assert.throws(() => validateDataset(d));
  }
});
test("duplicate ids, dangling source, wrong units, inconsistent memory kit fail", () => {
  for (const mutate of [
    (x) => x.components.push(x.components[0]),
    (x) => (x.components[0].sourceRef = "missing"),
    (x) => delete x.components[0].specs.socket,
    (x) =>
      (x.components.find((c) => c.sku.category === "GPU").specs.lengthUm.value =
        "12mm"),
    (x) =>
      (x.components.find(
        (c) => c.sku.category === "Memory",
      ).specs.totalCapacityBytes.value = "1"),
  ]) {
    const d = structuredClone(dataset);
    mutate(d);
    assert.throws(() => validateDataset(d));
  }
});
test("CLI independently executes schema-checked stdin and rejects bad input", () => {
  const path = "packages/engine-reference/dist/engine-reference/src/cli.js";
  const success = spawnSync("node", [path], {
    input: JSON.stringify({
      operation: "evaluate",
      snapshot: snapshot(),
      evaluatedAt: at,
    }),
    encoding: "utf8",
  });
  assert.equal(success.status, 0, success.stderr);
  validateContract("Evaluation", JSON.parse(success.stdout));
  const bad = spawnSync("node", [path], {
    input: '{"operation":"evaluate","snapshot":{}}',
    encoding: "utf8",
  });
  assert.equal(bad.status, 1);
  assert.ok(bad.stderr);
  assert.equal(bad.stdout, "");
});
