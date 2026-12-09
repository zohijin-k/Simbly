/** Auditable coverage; never equate a source URL, derived bound or known value with a verified SKU. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import {
  verifyHardware,
  verifyBenchmark,
  readJson,
} from "./data-integrity.mjs";
import { verifyGeometryVersion } from "./geometry-data.mjs";
import { constraintRegistry } from "../packages/engine-reference/dist/engine-reference/src/constraints.js";
const sha = (x) => createHash("sha256").update(x).digest("hex");
const registry = readJson("datasets/source-registry.json");
const { catalog } = verifyHardware("datasets/real", registry);
const { dataset: benchmark } = verifyBenchmark(
  "datasets/benchmarks",
  registry,
  catalog,
);
const { dataset: geometry, manifest: gm } = verifyGeometryVersion({
  registry,
  catalog,
});
const review = readJson("datasets/release-review/field-observations-v1.json");
const official = new Map();
for (const o of review.observations) {
  if (
    !catalog.components.some((c) => c.id === o.componentVersionId) ||
    !o.sourceUrl.startsWith("https://") ||
    o.verificationStatus !== "Verified" ||
    !o.verifiedAt ||
    o.datasetVersion !== review.datasetVersion
  )
    throw Error("Invalid field observation");
  const bytes = readFileSync(o.evidence.rawPath);
  if (sha(bytes) !== o.evidence.sha256)
    throw Error("Official evidence checksum mismatch");
  const key = o.componentVersionId + "/" + o.fieldName;
  if (official.has(key)) throw Error("Duplicate official field");
  official.set(key, o);
}
const fields = [],
  categories = {},
  identities = [];
for (const c of catalog.components) {
  categories[c.sku.category] = (categories[c.sku.category] || 0) + 1;
  for (const [name, spec] of Object.entries(c.specs)) {
    const o = official.get(c.id + "/" + name);
    fields.push({
      componentVersionId: c.id,
      fieldName: name,
      observedValue: o?.observedValue ?? spec.value ?? null,
      normalizedValue: o?.normalizedValue ?? spec.value ?? null,
      sourceUrl: o?.sourceUrl ?? c.quality?.sourceUrl ?? null,
      evidence: o?.evidence ?? {
        refs: spec.evidenceRefs ?? [],
        reason:
          spec.reason ?? "Original source value, not independently verified",
      },
      verificationStatus: o
        ? "Verified"
        : spec.state === "Known"
          ? "Unverified"
          : spec.state,
      verifiedAt: o?.verifiedAt ?? null,
      datasetVersion: o?.datasetVersion ?? catalog.datasetVersion,
      catalogState: spec.state,
      agreesWithCatalog:
        o && spec.state === "Known"
          ? isDeepStrictEqual(o.normalizedValue, spec.value)
          : null,
    });
  }
  identities.push({
    componentVersionId: c.id,
    modelName: c.sku.displayName,
    manufacturer: c.sku.manufacturer,
    manufacturerSku: official.get(c.id + "/sku.mpn")?.normalizedValue ?? null,
    storedMpn: c.sku.mpn,
    verificationStatus: official.has(c.id + "/sku.mpn")
      ? "Verified"
      : "Unknown",
    reason: "source-id is an import identifier, not a manufacturer SKU",
  });
}
function coverage(required) {
  return required.map((path) => {
    const [category, field] = path.split("."),
      parts = catalog.components.filter((c) => c.sku.category === category);
    const known = parts.filter((c) => c.specs[field]?.state === "Known").length,
      verified = parts.filter((c) => official.has(c.id + "/" + field)).length;
    return {
      field: path,
      parts: parts.length,
      known,
      verified,
      knownRatio: parts.length ? known / parts.length : 0,
      verifiedRatio: parts.length ? verified / parts.length : 0,
    };
  });
}
const ruleFields = {
  socket: ["CPU.socket", "Motherboard.socket"],
  "memory-generation": [
    "CPU.supportedMemoryGenerations",
    "Motherboard.memoryGeneration",
    "Memory.generation",
  ],
  "memory-capacity": [
    "CPU.memoryMaxBytes",
    "Motherboard.maxCapacityBytes",
    "Memory.totalCapacityBytes",
  ],
  BIOS: [
    "CPU.supportId",
    "Motherboard.supportedCpuIds",
    "Motherboard.biosSupportedCpuIds",
  ],
  storage: [
    "Storage.bus",
    "Storage.protocol",
    "Motherboard.storageBuses",
    "Motherboard.storageProtocols",
  ],
  "GPU-power": [
    "GPU.pcie8Required",
    "PSU.pcie8Count",
    "Motherboard.eps8Required",
    "PSU.eps8Count",
  ],
  "PSU-capacity": ["CPU.powerLimitMw", "GPU.tgpMw", "PSU.ratedDcPowerMw"],
  "GPU-clearance": ["GPU.lengthUm", "Case.maxGpuLengthUm"],
  "board-fit": ["Motherboard.formFactor", "Case.supportedBoardForms"],
  "cooler-fit": [
    "Cooler.heightUm",
    "Cooler.supportedSockets",
    "Case.maxCoolerHeightUm",
  ],
};
const rules = Object.fromEntries(
  Object.entries(ruleFields).map(([k, v]) => [k, coverage(v)]),
);
const gsurvey =
  gm?.survey ??
  readJson("datasets/geometry/" + geometry.version + ".manifest.json").survey;
const report = {
  generatedAt: new Date().toISOString(),
  catalogVersion: catalog.datasetVersion,
  componentCount: catalog.components.length,
  categories: { ...categories, Cooler: categories.Cooler ?? 0 },
  catalogSpecificationFields: fields.length,
  officialCatalogSpecFields: fields.filter(
    (x) => x.verificationStatus === "Verified",
  ).length,
  unverifiedCatalogSpecFields: fields.filter(
    (x) => x.verificationStatus === "Unverified",
  ).length,
  unknownCatalogSpecFields: fields.filter(
    (x) => x.verificationStatus === "Unknown",
  ).length,
  newOfficialReviewFields: review.observations.length,
  fullyVerifiedComponents: 0,
  verifiedManufacturerSkus: identities.filter((x) => x.manufacturerSku).length,
  fullyVerifiedConfigurations: 0,
  geometryPrioritizedSurvey: gsurvey,
  benchmarkProfiles: benchmark.profiles.length,
  performanceSupportedComponents: new Set(
    benchmark.profiles.map((p) => p.componentVersionId),
  ).size,
  publicPriceComponents: catalog.prices?.length ?? 0,
  compatibilityRuleCoverage: rules,
  engineRuleIds: constraintRegistry()
    .rules()
    .map((r) => r.id),
  allEngineRuleCoverage: constraintRegistry()
    .rules()
    .map((r) => ({
      id: r.id,
      fields: coverage(
        r.requiredFields.filter((p) =>
          /^(CPU|GPU|Motherboard|Memory|Storage|PSU|Case|Cooler)\./.test(p),
        ),
      ),
    })),
  geometryRuleCoverage: Object.fromEntries(
    Object.entries({
      "gpu-length": ["GPU.lengthUm", "Case.maxGpuLengthUm"],
      "gpu-thickness": ["GPU.thicknessUm", "Case.maxGpuThicknessUm"],
      "board-form": ["Motherboard.formFactor", "Case.supportedBoardForms"],
      "psu-form": ["PSU.formFactor", "Case.supportedPsuForms"],
      "cooler-height": ["Cooler.heightUm", "Case.maxCoolerHeightUm"],
      "ram-clearance": ["Memory.heightUm", "Cooler.ramClearanceUm"],
      "front-radiator": ["Case.radiatorSupport", "Case.frontBaseline"],
      "terra-coupling": ["GPU.widthUm", "Case.clearancePositions"],
    }).map(([rule, paths]) => [
      rule,
      paths.map((path) => {
        const [category, field] = path.split(".");
        const parts = catalog.components.filter(
            (c) => c.sku.category === category,
          ),
          records = geometry.records ?? geometry.components;
        const values = parts.map(
          (c) =>
            records.find((r) => r.componentVersionId === c.id)?.fields[field],
        );
        return {
          field: path,
          parts: parts.length,
          verified: values.filter((v) => v?.evidence === "Verified").length,
          unverified: values.filter((v) => v?.evidence === "Unverified").length,
          unknown: values.filter((v) => !v || v.state !== "Known").length,
        };
      }),
    ]),
  ),
  completeConfiguration: {
    status: "Blocked",
    reason:
      "No catalog cooler; exact SKU, installed BIOS, connector topology and storage mapping remain incomplete. User assertions do not complete independent verification.",
  },
  fields,
  identities,
};
mkdirSync("docs/testing/phase7", { recursive: true });
writeFileSync(
  "docs/testing/phase7/data-coverage.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify(
    Object.fromEntries(
      Object.entries(report).filter(
        ([k]) =>
          ![
            "fields",
            "identities",
            "compatibilityRuleCoverage",
            "geometryRuleCoverage",
            "engineRuleIds",
            "geometryPrioritizedSurvey",
          ].includes(k),
      ),
    ),
    null,
    2,
  ),
);
