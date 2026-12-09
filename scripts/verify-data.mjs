import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { parseBenchmark } from "./benchmark-data.mjs";
import { existsSync } from "node:fs";
import { verifyGeometryVersion } from "./geometry-data.mjs";
import {
  readJson,
  sha,
  verifyHardware,
  verifyBenchmark,
  verifySelectedRaw,
} from "./data-integrity.mjs";
const registry = readJson("datasets/source-registry.json");
for (const artifact of readJson("datasets/raw/download-manifest.json"))
  if (
    sha(readFileSync(artifact.path)) !== artifact.sha256 ||
    readFileSync(artifact.path).length !== artifact.bytes
  )
    throw Error(`Downloaded raw checksum/size mismatch: ${artifact.path}`);
const { catalog } = verifyHardware("datasets/real", registry);
const { dataset, measurements, manifest } = verifyBenchmark(
  "datasets/benchmarks",
  registry,
  catalog,
);
const { raw, selection } = verifySelectedRaw();
const reparsed = parseBenchmark(
  raw,
  selection,
  catalog,
  dataset.datasetVersion,
);
if (
  !isDeepStrictEqual(reparsed.rows, measurements) ||
  !isDeepStrictEqual(reparsed.dataset, dataset)
)
  throw Error("Benchmark raw-to-profile reproduction mismatch");
if (
  manifest.rawSha256 !== sha(raw) ||
  dataset.report.rawSha256 !== sha(raw) ||
  manifest.archiveSha256 !== selection.archiveSha256 ||
  manifest.selectionSha256 !==
    sha(readFileSync("datasets/raw/blender/selection-manifest.json"))
)
  throw Error("Benchmark raw lineage mismatch");
console.log(
  JSON.stringify({
    catalogVersion: catalog.datasetVersion,
    parts: catalog.components.length,
    benchmarkVersion: dataset.datasetVersion,
    profiles: dataset.profiles.length,
    measurements: measurements.length,
    unmatchedProfiles: 0,
    valid: true,
    ...(existsSync("datasets/geometry/current.json")
      ? {
          geometryVersion: verifyGeometryVersion({ registry, catalog }).dataset
            .version,
        }
      : {}),
  }),
);
