import { readFileSync } from "node:fs";
export const dataset = JSON.parse(
  readFileSync(
    new URL("../datasets/fixtures/hardware.json", import.meta.url),
    "utf8",
  ),
);
export const at = "2026-11-25T00:00:00Z";
export function snapshot(scenario = "valid") {
  return {
    schemaVersion: "1.0.0",
    dataClass: "fixture",
    catalogVersion: dataset.datasetVersion,
    priceDatasetVersion: dataset.datasetVersion,
    installations: dataset.scenarios[scenario].map((x) => ({
      id: "slot-" + x.slotKey,
      ...x,
      componentSnapshot: structuredClone(
        dataset.components.find((c) => c.id === x.componentVersionId),
      ),
      priceSnapshot: structuredClone(
        dataset.prices.find(
          (p) => p.componentVersionId === x.componentVersionId,
        ),
      ),
    })),
  };
}
