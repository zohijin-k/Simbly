/** Public-data acceptance, separate from historical development source approvals. */
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { validateContract } from "./schema.mjs";
import {
  validateCatalog,
  snapshotFromSelections,
} from "../packages/engine-reference/dist/engine-reference/src/solver.js";
import { validateBuild } from "../packages/engine-reference/dist/engine-reference/src/constraints.js";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const required = {
  CPU: [
    "socket",
    "supportId",
    "supportedMemoryGenerations",
    "memoryMaxBytes",
    "powerLimitMw",
  ],
  Motherboard: [
    "socket",
    "chipset",
    "memoryGeneration",
    "maxCapacityBytes",
    "formFactor",
    "supportedCpuIds",
    "biosSupportedCpuIds",
    "eps8Required",
    "supportedStorageInterfaces",
    "storageInterface",
    "storageSlots",
    "storageSlotsWithGpu",
  ],
  Memory: ["generation", "totalCapacityBytes"],
  GPU: [
    "lengthUm",
    "tgpMw",
    "pcie8Required",
    "thicknessSlots",
    "pciePlacement",
  ],
  Storage: ["bus", "protocol", "capacityBytes"],
  PSU: ["formFactor", "ratedDcPowerMw", "pcie8Available", "eps8Available"],
  Case: [
    "supportedBoardForms",
    "supportedPsuForms",
    "gpuSlots",
    "maxGpuLengthUm",
    "maxCoolerHeightUm",
  ],
  Cooler: ["supportedSockets", "heightUm", "coolerType"],
};
export function verifyProductionBundle(input, reviews) {
  validateContract("EngineCatalog", input.catalog);
  validateCatalog(input.catalog);
  if (
    input.catalog.dataClass !== "real" ||
    input.catalog.components.some((c) => c.isFixture)
  )
    throw Error("Production requires real, non-fixture data");
  if (!input.catalog.datasetVersion.match(/^real-pc-[a-zA-Z0-9.-]+$/))
    throw Error("Invalid version");
  for (const source of input.sources ?? []) {
    const review = reviews.find((r) => r.id === source.id);
    if (
      !review ||
      review.redistribution !== "Approved" ||
      review.commercial !== "Approved" ||
      !review.reviewer ||
      !review.reviewedAt ||
      !review.evidenceUrl?.startsWith("https://") ||
      review.modification !== "Approved" ||
      !Number.isFinite(Date.parse(review.reviewedAt))
    )
      throw Error("Explicit public source clearance missing: " + source.id);
  }
  for (const c of input.catalog.components)
    if (!input.sources?.some((s) => s.id === c.sourceRef))
      throw Error("Missing cleared component source");
  // Every published Known spec needs exact-version evidence, including non-reference SKUs.
  const keys = new Set();
  for (const o of input.observations ?? []) {
    const key = o.componentVersionId + "/" + o.fieldName;
    if (keys.has(key)) throw Error("Duplicate field observation");
    keys.add(key);
  }
  for (const c of input.catalog.components) {
    for (const field of [
      "sku.mpn",
      ...Object.keys(c.specs).filter((f) => c.specs[f].state === "Known"),
    ]) {
      const o = input.observations?.find(
        (o) => o.componentVersionId === c.id && o.fieldName === field,
      );
      const v = field === "sku.mpn" ? c.sku.mpn : c.specs[field].value;
      if (
        !o ||
        o.verificationStatus !== "Verified" ||
        o.datasetVersion !== input.catalog.datasetVersion ||
        !Number.isFinite(Date.parse(o.verifiedAt)) ||
        !o.sourceUrl?.startsWith("https://") ||
        !isDeepStrictEqual(o.normalizedValue, v)
      )
        throw Error("Unverified published field " + c.id + "/" + field);
      const path = realpathSync(resolve(o.evidence?.rawPath ?? ""));
      if (
        !path.startsWith(realpathSync("datasets") + "/") ||
        sha(readFileSync(path)) !== o.evidence?.sha256
      )
        throw Error("Invalid field evidence");
    }
  }
  // Market price feeds require their own rights/provenance acceptance, currently unavailable.
  if (input.catalog.prices.length)
    throw Error("Public prices require separate clearance");
  const config = input.verifiedConfiguration;
  if (!config || config.status !== "Verified" || !config.reviewer)
    throw Error("Verified reference configuration required");
  for (const [category, fields] of Object.entries(required)) {
    const part = input.catalog.components.find(
      (c) =>
        c.id === config.components?.[category] && c.sku.category === category,
    );
    if (!part) throw Error("Missing reference component " + category);
    for (const field of ["sku.mpn", ...fields]) {
      if (
        field === "sku.mpn"
          ? !part.sku.mpn
          : part.specs[field]?.state !== "Known"
      )
        throw Error(
          "Unknown required reference field " + category + "." + field,
        );
      if (!keys.has(part.id + "/" + field))
        throw Error("Unverified reference field " + category + "." + field);
    }
  }
  const selections = Object.entries(config.components).map(
    ([slotKey, componentVersionId]) => ({
      slotKey,
      componentVersionId,
      quantity: 1,
    }),
  );
  const report = validateBuild(
    snapshotFromSelections(input.catalog, selections),
  );
  if (
    !report.complete ||
    !report.verified ||
    report.results.some(
      (r) => !["Compatible", "NotApplicable"].includes(r.status),
    )
  )
    throw Error(
      "Reference configuration has incompatible, unknown or warning constraints",
    );
  if (
    !config.biosEvidence ||
    !config.connectorReview ||
    !config.storageMappingReview ||
    !config.geometryReview ||
    !config.reviewedAt
  )
    throw Error("Reference configuration contextual reviews missing");
  return { ...input.catalog, sources: input.sources };
}
