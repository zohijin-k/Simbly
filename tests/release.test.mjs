import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateDataset } from "../scripts/synthetic-datasets.mjs";
import { optimizeConfiguration } from "../packages/engine-reference/dist/engine-reference/src/solver.js";
test("release performance objective and mixed Pareto retain exhaustive results without unsafe bounds", async () => {
  for (const seed of [3, 19, 41])
    for (const objectives of [
      ["workloadPerformance"],
      ["cost", "workloadPerformance"],
      ["additionalCost", "workloadPerformance"],
    ]) {
      const p = generateDataset("small", seed);
      p.catalog.performanceValues = {};
      for (const c of p.catalog.components.filter(
        (c) => c.sku.category === "CPU",
      ))
        p.catalog.performanceValues[c.id] = String(
          (c.id.includes("000") ? 100000 : 900000) + seed,
        );
      p.catalog.performanceContext =
        "Controlled release differential, milli samples/min; synthetic test only";
      const exact = await optimizeConfiguration({
        ...p,
        options: {
          ...p.options,
          objectives,
          maxTimeMs: 10000,
          maxResults: 100,
          strategy: "exhaustive",
        },
      });
      const actual = await optimizeConfiguration({
        ...p,
        options: {
          ...p.options,
          objectives,
          maxTimeMs: 10000,
          maxResults: 100,
          strategy: "optimized",
        },
      });
      assert.equal(exact.status, "Optimal");
      assert.ok(exact.candidates.length > 0);
      assert.equal(actual.status, exact.status);
      assert.deepEqual(
        actual.candidates.map((x) => ({
          selections: x.selections,
          objectives: x.objectiveValues,
        })),
        exact.candidates.map((x) => ({
          selections: x.selections,
          objectives: x.objectiveValues,
        })),
      );
      assert.equal(actual.statistics.boundPruningCount, 0);
    }
});
test("public manifest remains blocked without redistributed specifications and complete configuration", () => {
  const m = JSON.parse(readFileSync("datasets/production/current.json"));
  assert.equal(m.status, "Blocked");
  assert.equal(m.catalogComponents, 0);
  assert.equal(m.publicRedistributionApproved, false);
  assert.equal(m.coreConfigurationVerified, false);
});
