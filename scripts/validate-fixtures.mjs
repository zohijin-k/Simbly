import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validateContract } from "./schema.mjs";
import { validateComponent } from "../packages/engine-reference/dist/engine-reference/src/index.js";
export function validateDataset(dataset) {
  validateContract("Dataset", dataset);
  if (
    dataset.dataClass !== "fixture" ||
    dataset.components.some((c) => !c.isFixture) ||
    dataset.prices.some((p) => !p.isFixture)
  )
    throw new Error("Fixture boundary violation");
  const sources = new Set(dataset.sources.map((x) => x.id)),
    ids = new Set(),
    skus = new Set(),
    prices = new Set(),
    priced = new Set();
  for (const c of dataset.components) {
    if (
      ids.has(c.id) ||
      skus.has(c.sku.id) ||
      c.dataVersion !== dataset.datasetVersion ||
      !sources.has(c.sourceRef)
    )
      throw new Error("Invalid component identity/source/version");
    ids.add(c.id);
    skus.add(c.sku.id);
    validateComponent(c);
    for (const spec of Object.values(c.specs))
      if (
        spec.state === "Known" &&
        spec.evidenceRefs.some((x) => !sources.has(x))
      )
        throw new Error("Invalid evidence");
  }
  for (const p of dataset.prices) {
    if (
      prices.has(p.id) ||
      priced.has(p.componentVersionId) ||
      !ids.has(p.componentVersionId) ||
      !sources.has(p.sourceRef) ||
      p.datasetVersion !== dataset.datasetVersion
    )
      throw new Error("Invalid price references");
    prices.add(p.id);
    priced.add(p.componentVersionId);
  }
  for (const selections of Object.values(dataset.scenarios)) {
    const slots = new Set();
    for (const x of selections) {
      const c = dataset.components.find((c) => c.id === x.componentVersionId);
      if (!c || c.sku.category !== x.slotKey || slots.has(x.slotKey))
        throw new Error("Invalid scenario selection");
      slots.add(x.slotKey);
    }
  }
  return dataset;
}
if (process.argv[1]?.endsWith("validate-fixtures.mjs")) {
  const raw = readFileSync("datasets/fixtures/hardware.json");
  const data = validateDataset(JSON.parse(raw));
  const manifest = {
    datasetId: "simbly-authored-hardware",
    version: data.datasetVersion,
    dataClass: "fixture",
    schemaVersion: data.schemaVersion,
    sourceRefs: data.sources.map((x) => x.id),
    checksum: createHash("sha256").update(raw).digest("hex"),
    rightsReviewStatus: "self-authored-fixture-only",
  };
  const path = "datasets/manifests/fixture.json";
  if (process.argv.includes("--write-manifest"))
    writeFileSync(
      path,
      await (
        await import("prettier")
      ).format(JSON.stringify(manifest), { parser: "json" }),
    );
  else if (JSON.parse(readFileSync(path)).checksum !== manifest.checksum)
    throw new Error("Manifest checksum mismatch");
  console.log(
    `PASS: ${data.components.length} fixture components, ${data.prices.length} prices, ${Object.keys(data.scenarios).length} scenarios`,
  );
}
