import { performance } from "node:perf_hooks";
import { writeFileSync, mkdirSync } from "node:fs";
import {
  checkGeometry,
  COORDINATES,
} from "../packages/engine-reference/dist/engine-reference/src/geometry.js";
import { verifyGeometryVersion } from "./geometry-data.mjs";
import { readJson, verifyHardware, sha } from "./data-integrity.mjs";
const registry = readJson("datasets/source-registry.json"),
  { catalog } = verifyHardware("datasets/real", registry),
  { dataset } = verifyGeometryVersion();
const selections = [
  "real-gpu-nvidia-asus-prime-rtx5070-o12g",
  "real-case-nzxt-h5-flow-2024",
  "real-mb-asus-tuf-gaming-b850-plus-wifi",
  "real-psu-lianli-sp750-v2-gold",
].map((id) => catalog.components.find((c) => c.sku.id === id));
const input = {
  buildRevisionId: null,
  catalogVersion: catalog.datasetVersion,
  components: selections,
  selections: selections.map((c) => ({
    slotKey: c.sku.category,
    componentVersionId: c.id,
    quantity: 1,
  })),
};
const samples = [];
for (let i = 0; i < 20; i++) checkGeometry(input, dataset);
const startHash = sha(checkGeometry(input, dataset).reproductionInput);
for (let i = 0; i < 500; i++) {
  const t = performance.now();
  const result = checkGeometry(input, dataset);
  samples.push(performance.now() - t);
  if (sha(result.reproductionInput) !== startHash)
    throw Error("Nondeterministic spatial analysis");
}
const sorted = [...samples].sort((a, b) => a - b),
  quantile = (q) => sorted[Math.ceil(sorted.length * q) - 1];
const result = {
  engineVersion: "geometry-1.0.0",
  geometryVersion: dataset.version,
  catalogVersion: catalog.datasetVersion,
  coordinates: COORDINATES,
  inputHash: startHash,
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  },
  method: {
    warmups: 20,
    measuredIterations: 500,
    concurrency: 1,
    includes:
      "validation, rules, broad phase and canonical reproduction input; pure engine",
    excludes:
      "file IO, original checksum scans, process startup, HTTP, DB, WebGL",
  },
  p50Ms: quantile(0.5),
  p95Ms: quantile(0.95),
  maxMs: sorted.at(-1),
  rawMs: samples,
};
mkdirSync("benchmarks/phase5", { recursive: true });
writeFileSync(
  "benchmarks/phase5/geometry.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify({ ...result, rawMs: undefined }, null, 2));
