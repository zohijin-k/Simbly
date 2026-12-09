/** Single-writer immutable geometry overlay; catalog and historical revisions are never modified. */
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  renameSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  sha,
  recordSourceImport,
  readJson,
  approvedSource,
  verifyHardware,
  checkVersion,
} from "./data-integrity.mjs";
import {
  validateGeometry,
  COORDINATES,
} from "../packages/engine-reference/dist/engine-reference/src/geometry.js";
export const geometryFields = {
  CPU: [],
  GPU: ["lengthUm", "thicknessUm", "widthUm"],
  Case: [
    "maxGpuLengthUm",
    "maxGpuThicknessUm",
    "maxCoolerHeightUm",
    "supportedBoardForms",
    "supportedPsuForms",
    "radiatorSupport",
    "frontBaseline",
  ],
  Motherboard: ["formFactor"],
  PSU: ["formFactor"],
  Cooler: ["heightUm", "ramClearanceUm"],
  Memory: ["heightUm"],
  Storage: [],
};
function verifyEvidence(raw, registry, root) {
  if (raw.schemaVersion !== "1.0.0" || !Array.isArray(raw.observations))
    throw Error("Invalid geometry observations");
  for (const o of raw.observations) {
    approvedSource(registry, o.sourceId);
    if (
      !/^datasets\/raw\/geometry\/[a-z0-9-]+\.html$/.test(o.rawPath) ||
      !o.sourceUrl?.startsWith("https://") ||
      !o.locator ||
      !Number.isFinite(Date.parse(o.observedAt)) ||
      !o.fields ||
      !Array.isArray(o.conditions)
    )
      throw Error("Invalid geometry evidence");
    if (sha(readFileSync(join(root, o.rawPath))) !== o.rawSha256)
      throw Error("Geometry original checksum mismatch");
  }
}
export function normalizeGeometry(catalog, raw, registry, root = ".") {
  verifyEvidence(raw, registry, root);
  const seen = new Set();
  const records = catalog.components.map((c) => ({
    componentVersionId: c.id,
    fields: Object.fromEntries(
      (geometryFields[c.sku.category] ?? []).map((key) => {
        const v = c.specs[key],
          p = c.provenance?.[key];
        return [
          key,
          v?.state === "Known"
            ? {
                state: "Known",
                value: v.value,
                evidence: "Unverified",
                refs: v.evidenceRefs,
                sourceId: c.sourceRef,
                observedAt: p?.observedAt ?? "2026-07-29",
              }
            : {
                state: "Unknown",
                reason: "No verified spatial specification available",
              },
        ];
      }),
    ),
  }));
  for (const o of raw.observations) {
    const component = catalog.components.find((c) => c.sku.id === o.skuId);
    if (!component || seen.has(o.skuId))
      throw Error("Unmatched/duplicate geometry SKU");
    seen.add(o.skuId);
    const r = records.find((r) => r.componentVersionId === component.id);
    for (const [key, value] of Object.entries(o.fields))
      r.fields[key] = {
        state: "Known",
        value,
        evidence: "Verified",
        refs: [`${o.sourceUrl}#${key}`],
        sourceId: o.sourceId,
        observedAt: o.observedAt,
        rawSha256: o.rawSha256,
        locator: o.locator,
      };
    // Bounds derive only from a complete, evidenced three-dimensional envelope.
    if (o.fields.dimensionsUm && component.sku.category !== "Case")
      r.fields.bounds = {
        ...r.fields.dimensionsUm,
        value: { min: [0, 0, 0], max: o.fields.dimensionsUm },
        locator: o.locator + "; derived conservative rectangular envelope",
      };
    r.fields.conditions = {
      ...Object.values(r.fields).find((f) => f.evidence === "Verified"),
      value: o.conditions,
    };
  }
  const version = `geometry-1-${sha(JSON.stringify({ catalogVersion: catalog.datasetVersion, raw })).slice(0, 16)}`;
  const dataset = {
    schemaVersion: "1.0.0",
    version,
    catalogVersion: catalog.datasetVersion,
    coordinates: COORDINATES,
    records,
  };
  validateGeometry(dataset);
  return dataset;
}
export function surveyGeometry(catalog, dataset) {
  const report = {
    catalogVersion: catalog.datasetVersion,
    geometryVersion: dataset.version,
    componentCount: catalog.components.length,
    verifiedComponents: 0,
    verifiedFields: 0,
    unverifiedFields: 0,
    unknownFields: 0,
    byCategory: {},
    records: [],
  };
  for (const c of catalog.components) {
    const r = dataset.records.find((r) => r.componentVersionId === c.id),
      fields = Object.fromEntries(
        (geometryFields[c.sku.category] ?? []).map((k) => [k, r.fields[k]]),
      );
    report.records.push({
      id: c.id,
      name: c.sku.displayName,
      category: c.sku.category,
      applicable: Object.keys(fields).length > 0,
      fields,
      conditions: r.fields.conditions?.value ?? [],
      mountPoints: "Unknown",
    });
    const group = (report.byCategory[c.sku.category] ??= {
      components: 0,
      verified: 0,
      unverified: 0,
      unknown: 0,
    });
    group.components++;
    for (const f of Object.values(fields)) {
      if (f.state !== "Known") {
        report.unknownFields++;
        group.unknown++;
      } else if (f.evidence === "Verified") {
        report.verifiedFields++;
        group.verified++;
      } else {
        report.unverifiedFields++;
        group.unverified++;
      }
    }
    if (Object.values(r.fields).some((f) => f.evidence === "Verified"))
      report.verifiedComponents++;
  }
  return report;
}
export function verifyGeometryVersion({
  directory = "datasets/geometry",
  version,
  registry = readJson("datasets/source-registry.json"),
  catalog,
  root = ".",
} = {}) {
  version ??= readJson(join(directory, "current.json")).version;
  checkVersion(version, "geometry-");
  const manifest = readJson(join(directory, version + ".manifest.json")),
    bytes = readFileSync(join(directory, version + ".json"));
  if (
    manifest.version !== version ||
    sha(bytes) !== manifest.normalizedSha256 ||
    !/^raw-[a-f0-9]{64}\.json$/.test(manifest.rawFile)
  )
    throw Error("Geometry manifest/checksum mismatch");
  const rawBytes = readFileSync(join(directory, manifest.rawFile));
  if (sha(rawBytes) !== manifest.rawSha256)
    throw Error("Geometry raw checksum mismatch");
  const raw = JSON.parse(rawBytes);
  verifyEvidence(raw, registry, root);
  catalog ??= verifyHardware(
    join(root, "datasets/real"),
    registry,
    manifest.catalogVersion,
  ).catalog;
  const data = JSON.parse(bytes),
    rebuilt = normalizeGeometry(catalog, raw, registry, root);
  if (
    !isDeepStrictEqual(data, rebuilt) ||
    manifest.catalogVersion !== catalog.datasetVersion
  )
    throw Error("Geometry normalization/version mismatch");
  if (!isDeepStrictEqual(manifest.survey, surveyGeometry(catalog, data)))
    throw Error("Geometry survey aggregation mismatch");
  return { dataset: data, manifest };
}
export function importGeometry({
  directory = "datasets/geometry",
  rawPath = "datasets/raw/geometry/observations-v1.json",
  registry = readJson("datasets/source-registry.json"),
  catalog,
  root = ".",
  dryRun = false,
} = {}) {
  catalog ??= verifyHardware(join(root, "datasets/real"), registry).catalog;
  const rawBytes = readFileSync(rawPath),
    raw = JSON.parse(rawBytes),
    data = normalizeGeometry(catalog, raw, registry, root),
    bytes = JSON.stringify(data, null, 2) + "\n";
  const version = data.version,
    rawFile = `raw-${sha(rawBytes)}.json`,
    manifest = {
      version,
      catalogVersion: catalog.datasetVersion,
      rawFile,
      rawSha256: sha(rawBytes),
      normalizedSha256: sha(bytes),
      survey: surveyGeometry(catalog, data),
    };
  const files = [
    [rawFile, rawBytes],
    [version + ".json", bytes],
    [version + ".manifest.json", JSON.stringify(manifest, null, 2) + "\n"],
  ];
  // All immutable targets are preflighted before any write or publication.
  for (const [file, content] of files)
    if (
      existsSync(join(directory, file)) &&
      sha(readFileSync(join(directory, file))) !== sha(content)
    )
      throw Error("Immutable geometry artifact differs");
  const prior = existsSync(join(directory, "current.json"))
    ? readJson(join(directory, "current.json"))
    : null;
  if (dryRun) return { version, dryRun: true, survey: manifest.survey };
  mkdirSync(directory, { recursive: true });
  for (const [file, content] of files)
    if (!existsSync(join(directory, file)))
      writeFileSync(join(directory, file), content, { flag: "wx" });
  verifyGeometryVersion({ directory, version, registry, catalog, root });
  if (prior?.version !== version)
    activateGeometry({ directory, version, registry, catalog, root });
  return {
    version,
    idempotent: prior?.version === version,
    survey: manifest.survey,
  };
}
export function activateGeometry(options) {
  const { directory, version } = options;
  verifyGeometryVersion(options);
  const previous = existsSync(join(directory, "current.json"))
    ? readJson(join(directory, "current.json"))
    : null;
  const event = {
    operation: "activate",
    version,
    previousVersion: previous?.version ?? null,
    at: new Date().toISOString(),
  };
  writeFileSync(
    join(directory, `history-${sha(JSON.stringify(event))}.json`),
    JSON.stringify(event, null, 2) + "\n",
    { flag: "wx" },
  );
  writeFileSync(
    join(directory, "current.tmp"),
    JSON.stringify({ version, file: version + ".json" }, null, 2) + "\n",
  );
  renameSync(join(directory, "current.tmp"), join(directory, "current.json"));
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [op, version] = process.argv.slice(2);
  let result;
  if (op === "verify") {
    const v = verifyGeometryVersion();
    result = {
      valid: true,
      version: v.dataset.version,
      survey: v.manifest.survey,
    };
  } else if (op === "rollback") {
    activateGeometry({ directory: "datasets/geometry", version });
    result = { active: version };
  } else if (["import", "dry-run"].includes(op)) {
    result = importGeometry({ dryRun: op === "dry-run" });
    if (op === "import")
      for (const source of new Set(
        readJson("datasets/raw/geometry/observations-v1.json").observations.map(
          (o) => o.sourceId,
        ),
      ))
        recordSourceImport("datasets/source-registry.json", source);
  } else
    throw Error(
      "Usage: geometry-data.mjs import|dry-run|verify|rollback VERSION",
    );
  console.log(JSON.stringify(result, null, 2));
}
