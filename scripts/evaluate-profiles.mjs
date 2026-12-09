/** Offline diagnostic: leave-one-hardware-out baselines. No predictor is exported to production. */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  readJson,
  verifyHardware,
  verifyBenchmark,
} from "./data-integrity.mjs";
const registry = readJson("datasets/source-registry.json"),
  { catalog } = verifyHardware("datasets/real", registry),
  { dataset } = verifyBenchmark("datasets/benchmarks", registry, catalog);
const rows = dataset.profiles
  .filter((p) => p.sampleCount >= 5 && p.conditions.scriptVersion === "3.1.1")
  .map((p) => ({
    hardwareId: p.componentVersionId,
    manufacturer: catalog.components.find((c) => c.id === p.componentVersionId)
      .sku.manufacturer,
    value: p.median,
    sampleCount: p.sampleCount,
  }));
const median = (a) => {
  const x = [...a].sort((a, b) => a - b);
  return (
    (x[Math.floor((x.length - 1) / 2)] + x[Math.ceil((x.length - 1) / 2)]) / 2
  );
};
const predictions = rows.map((row) => {
  const train = rows.filter((r) => r.hardwareId !== row.hardwareId),
    group = train.filter((r) => r.manufacturer === row.manufacturer);
  return {
    hardwareId: row.hardwareId,
    testHardwareIds: [row.hardwareId],
    trainHardwareIds: train.map((r) => r.hardwareId),
    target: row.value,
    globalMedian: median(train.map((r) => r.value)),
    manufacturerMedian: median(
      (group.length ? group : train).map((r) => r.value),
    ),
  };
});
const metrics = (key) => {
  const errors = predictions.map((p) => p[key] - p.target),
    mean = rows.reduce((a, r) => a + r.value, 0) / rows.length,
    variance = rows.reduce((a, r) => a + (r.value - mean) ** 2, 0);
  return {
    MAE: errors.reduce((a, x) => a + Math.abs(x), 0) / errors.length,
    RMSE: Math.sqrt(errors.reduce((a, x) => a + x * x, 0) / errors.length),
    medianAbsoluteError: median(errors.map(Math.abs)),
    MAPE:
      (predictions.reduce(
        (a, p) => a + Math.abs((p[key] - p.target) / p.target),
        0,
      ) /
        predictions.length) *
      100,
    rSquared: 1 - errors.reduce((a, x) => a + x * x, 0) / variance,
    predictionIntervalCoverage: null,
  };
};
const artifact = {
  datasetVersion: dataset.datasetVersion,
  catalogVersion: catalog.datasetVersion,
  evaluationVersion: "lodo-device-medians-v1",
  unit: "samples/min",
  conditions:
    "Blender 4.3.0 monster CPU Windows stock thread count script 3.1.1 30s",
  hardwareGroups: rows.length,
  method:
    "Deterministic leave-one-hardware-out. Target is the held-out device empirical median; neither submissions nor medians of that device appear in training.",
  baselines: {
    globalMedian: metrics("globalMedian"),
    manufacturerMedian: metrics("manufacturerMedian"),
  },
  predictions,
  productionModel: null,
  decision:
    "Use directly observed device profiles only. No validated feature model or interval is deployed; do not extrapolate to new devices.",
  limitations: [
    "Small selected catalog, community submissions, unknown OC/power/memory settings",
    "Device-median holdout error is not an individual-system error distribution",
    "No architecture-level evaluation or independent lab holdout",
    "No prediction interval or confidence percentage claimed",
  ],
};
const output = process.argv[2] ?? "benchmarks/phase4/baseline-evaluation.json";
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(artifact, null, 2) + "\n");
console.log(
  JSON.stringify(
    { hardwareGroups: rows.length, baselines: artifact.baselines },
    null,
    2,
  ),
);
