/** Shared local dataset checks. Reading a public file never implies permission. */
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { validateContract } from "./schema.mjs";
import { validateCatalog } from "../packages/engine-reference/dist/engine-reference/src/solver.js";
import { aggregateMeasurements } from "../packages/engine-reference/dist/engine-reference/src/performance.js";

export const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
export function approvedSource(registry, id) {
  const source = registry.sources?.find((s) => s.id === id);
  if (
    !source ||
    ![
      "verificationStatus",
      "redistributionStatus",
      "commercialUsageStatus",
    ].every((field) => source[field] === "Approved")
  )
    throw Error(`Source not approved: ${id}`);
  return source;
}
export function recordSourceImport(registryPath, sourceId) {
  const registry = readJson(registryPath);
  approvedSource(registry, sourceId).lastImportedAt = new Date().toISOString();
  writeFileSync(
    registryPath + ".tmp",
    JSON.stringify(registry, null, 2) + "\n",
  );
  renameSync(registryPath + ".tmp", registryPath);
}
export function checkVersion(version, prefix) {
  if (
    typeof version !== "string" ||
    !version.startsWith(prefix) ||
    !/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(version)
  )
    throw Error("Invalid dataset version");
  return version;
}
export function readPointer(directory, prefix, suffix = ".json") {
  const pointer = readJson(join(directory, "current.json"));
  checkVersion(pointer.version, prefix);
  if (pointer.file !== pointer.version + suffix)
    throw Error("Dataset pointer mismatch");
  return pointer;
}
export function verifySelectedRaw(directory = "datasets/raw/blender") {
  const selection = readJson(join(directory, "selection-manifest.json"));
  const raw = readFileSync(join(directory, "selected.jsonl"));
  if (
    sha(raw) !== selection.selectedSha256 ||
    sha(readFileSync(join(directory, "opendata-2026-11-25.zip"))) !==
      selection.archiveSha256
  )
    throw Error("Benchmark raw/archive checksum mismatch");
  return { selection, raw };
}
export function verifyHardware(directory, registry, version) {
  version ??= readPointer(directory, "real-pc-").version;
  checkVersion(version, "real-pc-");
  const manifest = readJson(join(directory, version + ".manifest.json"));
  approvedSource(registry, manifest.sourceId);
  if (
    manifest.version !== version ||
    !/^raw-[a-f0-9]{64}\.json$/.test(manifest.rawFile)
  )
    throw Error("Invalid hardware manifest");
  const bytes = readFileSync(join(directory, version + ".json"));
  if (
    sha(bytes) !== manifest.normalizedSha256 ||
    sha(readFileSync(join(directory, manifest.rawFile))) !== manifest.rawSha256
  )
    throw Error("Catalog/raw checksum mismatch");
  const catalog = JSON.parse(bytes);
  if (catalog.datasetVersion !== version || catalog.dataClass !== "real")
    throw Error("Catalog version/class mismatch");
  validateContract("EngineCatalog", catalog);
  validateCatalog(catalog);
  return { catalog, manifest };
}
export function verifyBenchmark(directory, registry, catalog) {
  approvedSource(registry, "blender-open-data");
  const pointer = readPointer(directory, "blender-", ".profiles.json");
  const manifest = readJson(
    join(directory, pointer.version + ".manifest.json"),
  );
  if (
    manifest.version !== pointer.version ||
    manifest.sourceId !== "blender-open-data" ||
    manifest.catalogVersion !== catalog.datasetVersion
  )
    throw Error("Benchmark manifest version/source/catalog mismatch");
  const profileBytes = readFileSync(join(directory, pointer.file));
  const measurementBytes = readFileSync(
    join(directory, pointer.version + ".measurements.json"),
  );
  if (
    sha(profileBytes) !== manifest.profilesSha256 ||
    sha(measurementBytes) !== manifest.measurementsSha256
  )
    throw Error("Benchmark checksum mismatch");
  const dataset = JSON.parse(profileBytes),
    measurements = JSON.parse(measurementBytes);
  if (dataset.datasetVersion !== pointer.version)
    throw Error("Benchmark version mismatch");
  const components = new Map(catalog.components.map((c) => [c.id, c]));
  for (const row of measurements) {
    const component = components.get(row.componentVersionId);
    if (
      !component ||
      component.sku.category !== row.deviceType ||
      component.isFixture ||
      row.source !== manifest.sourceId
    )
      throw Error("Unmatched benchmark hardware/source");
    if (
      row.deviceType === "CPU" &&
      row.threads !== component.specs.threadCount?.value
    )
      throw Error("Benchmark thread count mismatch");
  }
  const recomputed = aggregateMeasurements(measurements, pointer.version);
  if (
    manifest.modelVersion !== recomputed.report.model ||
    manifest.measurementCount !== measurements.length ||
    manifest.profileCount !== dataset.profiles.length
  )
    throw Error("Benchmark manifest metadata mismatch");
  if (!isDeepStrictEqual(dataset.profiles, recomputed.profiles))
    throw Error("Benchmark aggregation mismatch");
  for (const [key, value] of Object.entries(recomputed.report))
    if (!isDeepStrictEqual(dataset.report[key], value))
      throw Error(`Benchmark report mismatch: ${key}`);
  return { dataset, measurements, manifest };
}
