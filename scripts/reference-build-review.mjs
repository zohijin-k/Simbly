/** Honest incomplete internal review candidate; does not publish data or certify assembly. */
import { readFileSync, writeFileSync } from "node:fs";
import { verifyHardware, verifyBenchmark } from "./data-integrity.mjs";
import { verifyGeometryVersion } from "./geometry-data.mjs";
import { snapshotFromSelections } from "../packages/engine-reference/dist/engine-reference/src/solver.js";
import { validateBuild } from "../packages/engine-reference/dist/engine-reference/src/constraints.js";
import { checkGeometry } from "../packages/engine-reference/dist/engine-reference/src/geometry.js";
const registry = JSON.parse(readFileSync("datasets/source-registry.json"));
const { catalog } = verifyHardware("datasets/real", registry);
const { dataset: benchmarks } = verifyBenchmark(
  "datasets/benchmarks",
  registry,
  catalog,
);
const { dataset: geometry } = verifyGeometryVersion({ registry, catalog });
const choices = {
  CPU: "9950x3d",
  Motherboard: "tuf-gaming-b850-plus",
  GPU: "prime-rtx5070",
  Memory: "ddr5-6000-cl36-32gb",
  Storage: "990-pro",
  PSU: "nzxt-c1000",
  Case: "nzxt-h5",
};
const parts = Object.entries(choices).map(([category, key]) =>
  catalog.components.find(
    (c) =>
      c.sku.category === category &&
      (category === "CPU"
        ? c.sku.id === "real-amd-ryzen-9-9950x3d"
        : c.id.toLowerCase().includes(key) ||
          c.sku.displayName.toLowerCase().includes(key)),
  ),
);
if (parts.some((p) => !p))
  throw Error("Review component mapping missing; do not substitute silently");
const selections = parts.map((p) => ({
  slotKey: p.sku.category,
  componentVersionId: p.id,
  quantity: 1,
}));
const observations = JSON.parse(
  readFileSync("datasets/release-review/field-observations-v1.json"),
).observations;
const result = {
  generatedAt: new Date().toISOString(),
  status: "Incomplete review candidate; NOT Fully Verified",
  publicRelease: "Blocked",
  physicallyAssembled: false,
  catalogVersion: catalog.datasetVersion,
  benchmarkVersion: JSON.parse(readFileSync("datasets/benchmarks/current.json"))
    .version,
  geometryVersion: geometry.version,
  billOfMaterials: parts.map((p) => ({
    category: p.sku.category,
    componentVersionId: p.id,
    name: p.sku.displayName,
    storedMpn: p.sku.mpn,
    price: null,
    officialObservations: observations.filter(
      (o) => o.componentVersionId === p.id,
    ),
    spatialFields:
      geometry.records.find((r) => r.componentVersionId === p.id)?.fields ?? {},
    missingOrUnsupportedSpecs: Object.keys(p.specs).filter(
      (f) => p.specs[f].state !== "Known",
    ),
  })),
  missingCategories: ["Cooler"],
  prices: "Not supplied; no observed or market prices",
  constraints: validateBuild(snapshotFromSelections(catalog, selections)),
  cpuProfiles: benchmarks.profiles.filter(
    (p) => p.componentVersionId === parts[0].id,
  ),
  spatial: checkGeometry(
    {
      buildRevisionId: null,
      catalogVersion: catalog.datasetVersion,
      components: parts,
      selections,
    },
    geometry,
  ),
};
writeFileSync(
  "docs/testing/phase7/reference-build.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    status: result.status,
    parts: parts.map((p) => p.sku.displayName),
    complete: result.constraints.complete,
    aggregateStatus: result.constraints.aggregateStatus,
    missing: result.missingCategories,
  }),
);
