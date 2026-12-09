import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  sha,
  readJson,
  approvedSource,
  checkVersion,
  verifyHardware,
  verifySelectedRaw,
  recordSourceImport,
} from "./data-integrity.mjs";
import {
  aggregateMeasurements,
  PERFORMANCE_VERSION,
} from "../packages/engine-reference/dist/engine-reference/src/performance.js";

const normalize = (name) =>
  name
    .replaceAll("(R)", "")
    .replaceAll("(TM)", "")
    .toLowerCase()
    .replace(/\s+\d+-core processor$/, "")
    .replace(/\s+@\s+[\d.]+ghz$/, "")
    .replace(/^\d+(?:th|st|nd|rd) gen /, "")
    .replace(/\s+/g, " ")
    .trim();

export function parseBenchmark(raw, selection, catalog, datasetVersion) {
  const rows = [],
    rejected = [];
  for (const line of raw.toString().trim().split("\n").filter(Boolean)) {
    const submission = JSON.parse(line);
    if (!submission.id || !Array.isArray(submission.data))
      throw Error("Invalid benchmark submission");
    for (const d of submission.data) {
      if (
        d.blender_version?.version !== "4.3.0" ||
        d.device_info?.device_type !== "CPU" ||
        d.scene?.label !== "monster" ||
        d.system_info?.system !== "Windows"
      )
        continue;
      const devices = d.device_info.compute_devices;
      if (!Array.isArray(devices) || devices.length !== 1) continue;
      const id = selection.aliases[normalize(devices[0].name)];
      const component = catalog.components.find(
        (c) => c.sku.id === "real-" + id && c.sku.category === "CPU",
      );
      if (!component) {
        rejected.push({ id: submission.id, reason: "Unmatched exact model" });
        continue;
      }
      const threads = d.device_info.num_cpu_threads;
      if (threads !== component.specs.threadCount?.value) {
        rejected.push({ id: submission.id, reason: "Non-stock thread count" });
        continue;
      }
      const value = d.stats.samples_per_minute;
      if (!Number.isFinite(value) || value <= 0) {
        rejected.push({ id: submission.id, reason: "Invalid score" });
        continue;
      }
      rows.push({
        id: submission.id + ":" + d.scene.checksum,
        componentVersionId: component.id,
        deviceName: devices[0].name,
        deviceType: "CPU",
        workload: "Blender CPU",
        workloadVersion: "4.3.0",
        scene: "monster",
        sceneChecksum: d.scene.checksum,
        backend: "CPU",
        operatingSystem: "Windows",
        threads,
        scriptVersion: d.benchmark_script.label,
        metric: "samples_per_minute",
        unit: "samples/min",
        direction: "higher",
        value,
        measuredAt: d.timestamp,
        source: "blender-open-data",
        datasetVersion,
        driverVersion: null,
        memoryConfiguration: null,
        timeLimit: d.stats.time_limit,
      });
    }
  }
  const dataset = aggregateMeasurements(rows, datasetVersion);
  Object.assign(dataset.report, {
    rejected,
    rawSha256: sha(raw),
    selectionManifest: "datasets/raw/blender/selection-manifest.json",
  });
  return { rows, dataset };
}

export function importBenchmark({
  registryPath = "datasets/source-registry.json",
  catalogDirectory = "datasets/real",
  rawDirectory = "datasets/raw/blender",
  destination = "datasets/benchmarks",
  datasetVersion = "blender-2026-11-25-cpu-v3",
  dryRun = false,
} = {}) {
  checkVersion(datasetVersion, "blender-");
  const registry = readJson(registryPath);
  approvedSource(registry, "blender-open-data");
  const { catalog } = verifyHardware(catalogDirectory, registry);
  const { raw, selection } = verifySelectedRaw(rawDirectory);
  const { rows, dataset } = parseBenchmark(
    raw,
    selection,
    catalog,
    datasetVersion,
  );
  if (!rows.length) throw Error("No matched benchmark measurements");
  const encoded = (value) => JSON.stringify(value, null, 2) + "\n";
  const measurementsText = encoded(rows),
    profilesText = encoded(dataset);
  const manifest = {
    version: datasetVersion,
    sourceId: "blender-open-data",
    catalogVersion: catalog.datasetVersion,
    modelVersion: PERFORMANCE_VERSION,
    rawSha256: sha(raw),
    archiveSha256: selection.archiveSha256,
    selectionSha256: sha(
      readFileSync(join(rawDirectory, "selection-manifest.json")),
    ),
    measurementsSha256: sha(measurementsText),
    profilesSha256: sha(profilesText),
    measurementCount: rows.length,
    profileCount: dataset.profiles.length,
  };
  const files = [
    ["measurements", measurementsText],
    ["profiles", profilesText],
    ["manifest", encoded(manifest)],
  ];
  // Preflight every immutable file before writing any file or publishing current.
  for (const [name, text] of files) {
    const path = join(destination, `${datasetVersion}.${name}.json`);
    if (existsSync(path) && readFileSync(path, "utf8") !== text)
      throw Error("Immutable benchmark differs");
  }
  const report = {
    ...dataset.report,
    version: datasetVersion,
    idempotent: files.every(([name]) =>
      existsSync(join(destination, `${datasetVersion}.${name}.json`)),
    ),
  };
  if (dryRun) return report;
  mkdirSync(destination, { recursive: true });
  for (const [name, text] of files) {
    const path = join(destination, `${datasetVersion}.${name}.json`);
    if (!existsSync(path)) writeFileSync(path, text, { flag: "wx" });
  }
  writeFileSync(
    join(destination, "current.tmp"),
    encoded({
      version: datasetVersion,
      file: datasetVersion + ".profiles.json",
    }),
  );
  renameSync(
    join(destination, "current.tmp"),
    join(destination, "current.json"),
  );
  return report;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2).filter((arg) => arg !== "--dry-run");
  if (args.length > 1)
    throw Error("Usage: benchmark-data.mjs [VERSION] [--dry-run]");
  console.log(
    JSON.stringify(
      importBenchmark({
        datasetVersion: args[0],
        dryRun: process.argv.includes("--dry-run"),
      }),
      null,
      2,
    ),
  );
  if (!process.argv.includes("--dry-run"))
    recordSourceImport("datasets/source-registry.json", "blender-open-data");
}
