import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const data = JSON.parse(
  readFileSync("datasets/fixtures/hardware.json", "utf8"),
);
const scenario = process.argv[2] || "valid";
if (!data.scenarios[scenario]) throw new Error("Unknown fixture scenario");
const snapshot = {
  schemaVersion: "1.0.0",
  dataClass: "fixture",
  catalogVersion: data.datasetVersion,
  priceDatasetVersion: data.datasetVersion,
  installations: data.scenarios[scenario].map((x) => ({
    ...x,
    id: "slot-" + x.slotKey,
    componentSnapshot: data.components.find(
      (c) => c.id === x.componentVersionId,
    ),
    priceSnapshot:
      data.prices.find((p) => p.componentVersionId === x.componentVersionId) ||
      null,
  })),
};
const run = spawnSync(
  "node",
  ["packages/engine-reference/dist/engine-reference/src/cli.js"],
  {
    input: JSON.stringify({
      operation: "evaluate",
      snapshot,
      evaluatedAt: "2026-11-25T00:00:00Z",
    }),
    encoding: "utf8",
  },
);
if (run.status !== 0) throw new Error(run.stderr);
console.log(JSON.stringify(JSON.parse(run.stdout), null, 2));
