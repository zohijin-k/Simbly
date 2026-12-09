/** Local CLI only. Corrections create a new immutable version with an explicit review trail. */
import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { validateContract } from "./schema.mjs";
import { validateCatalog } from "../packages/engine-reference/dist/engine-reference/src/solver.js";
import { sha, rollback } from "./hardware-data.mjs";
import { verifyHardware } from "./data-integrity.mjs";
const read = (p) => JSON.parse(readFileSync(p));
const [command, input] = process.argv.slice(2),
  directory = "datasets/real",
  pointer = read(directory + "/current.json"),
  catalog = read(directory + "/" + pointer.file);
if (command === "inspect") {
  const manifest = read(`${directory}/${pointer.version}.manifest.json`);
  console.log(JSON.stringify(manifest, null, 2));
} else if (command === "history") {
  const { readdirSync } = await import("node:fs");
  console.log(readdirSync(directory).filter((p) => p.startsWith("history-")));
} else if (command === "rollback") rollback(directory, input);
else if (command === "correct") {
  verifyHardware(directory, read("datasets/source-registry.json"));
  const correction = read(input);
  if (
    !correction.reviewer ||
    !correction.reason ||
    !correction.sourceReference?.startsWith("https://") ||
    !Number.isFinite(Date.parse(correction.observedAt))
  )
    throw Error(
      "Explicit reviewer, reason, observation date and source reference required",
    );
  const target = catalog.components.find(
    (c) => c.id === correction.componentVersionId,
  );
  if (!target || !Object.hasOwn(target.specs, correction.field))
    throw Error("Unknown component/field");
  const version =
    pointer.version + "-review-" + sha(JSON.stringify(correction)).slice(0, 12);
  const oldValue = target.specs[correction.field];
  target.specs[correction.field] = correction.spec;
  target.provenance[correction.field] = {
    sourceReference: correction.sourceReference,
    observedValue: correction.spec.value ?? null,
    normalizedValue: correction.spec.value ?? null,
    verificationStatus: "ManualReview",
    observedAt: correction.observedAt,
    specificationVersion: version,
    previousEvidence: oldValue,
    reviewer: correction.reviewer,
    reason: correction.reason,
  };
  for (const c of catalog.components) {
    c.id = c.sku.id + "@" + version;
    c.dataVersion = version;
    c.quality.missingFields = Object.keys(c.specs).filter(
      (k) => c.specs[k].state !== "Known",
    );
  }
  catalog.datasetVersion = version;
  validateContract("EngineCatalog", catalog);
  validateCatalog(catalog);
  const file = version + ".json",
    text = JSON.stringify(catalog, null, 2) + "\n";
  if (existsSync(directory + "/" + file)) throw Error("Version exists");
  writeFileSync(directory + "/" + file, text, { flag: "wx" });
  const manifest = {
    ...read(`${directory}/${pointer.version}.manifest.json`),
    version,
    parentVersion: pointer.version,
    normalizedSha256: sha(text),
    manualCorrection: correction,
    benchmarkMapping:
      "Requires reimport; old profiles are not relinked automatically",
  };
  writeFileSync(
    `${directory}/${version}.manifest.json`,
    JSON.stringify(manifest, null, 2) + "\n",
    { flag: "wx" },
  );
  writeFileSync(
    `${directory}/history-${version}.json`,
    JSON.stringify(
      { version, previousVersion: pointer.version, correction },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  writeFileSync(
    directory + "/current.tmp",
    JSON.stringify({ version, file }) + "\n",
  );
  renameSync(directory + "/current.tmp", directory + "/current.json");
  console.log(version);
} else
  throw Error(
    "Usage: catalog-admin.mjs inspect | history | rollback VERSION | correct review.json",
  );
