/** Single-writer production publication. Operator reviews are explicit inputs, never inferred. */
import {
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  openSync,
  closeSync,
  unlinkSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { verifyProductionBundle } from "./production-policy.mjs";
const root = "datasets/production",
  sha = (x) => createHash("sha256").update(x).digest("hex"),
  read = (p) => JSON.parse(readFileSync(p));
const verify = (input) =>
  verifyProductionBundle(
    input,
    read("datasets/production/source-reviews.json").sources,
  );
const [action = "dry-run", file] = process.argv.slice(2);
if (!["dry-run", "publish", "rollback"].includes(action))
  throw Error("Use dry-run|publish REVIEW_BUNDLE or rollback VERSION");
if (!file) {
  console.log(
    JSON.stringify({
      status: "Blocked",
      reason:
        "No public-cleared review bundle; current catalog is internal only",
    }),
  );
  process.exitCode = 2;
} else if (action === "rollback") {
  if (!file.match(/^real-pc-[a-zA-Z0-9.-]+$/))
    throw Error("Invalid rollback version");
  const lock = openSync(join(root, ".publish.lock"), "wx");
  try {
    activate(read(join(root, file + ".publication.json")));
  } finally {
    closeSync(lock);
    unlinkSync(join(root, ".publish.lock"));
  }
} else {
  const input = read(file),
    dataset = verify(input),
    bytes = JSON.stringify(dataset, null, 2) + "\n",
    name = "catalog-" + input.catalog.datasetVersion + ".json";
  let manifest = {
    schemaVersion: "1.0.0",
    status: "Published",
    version: dataset.datasetVersion,
    file: name,
    sha256: sha(bytes),
    publicRedistributionApproved: true,
    coreConfigurationVerified: true,
    catalogComponents: dataset.components.length,
    publishedAt: new Date().toISOString(),
    reviewBundleSha256: sha(readFileSync(file)),
  };
  if (existsSync(join(root, dataset.datasetVersion + ".publication.json"))) {
    const prior = read(
      join(root, dataset.datasetVersion + ".publication.json"),
    );
    if (
      prior.sha256 !== manifest.sha256 ||
      prior.reviewBundleSha256 !== manifest.reviewBundleSha256
    )
      throw Error("Immutable publication differs");
    manifest = prior;
  }
  if (action === "dry-run")
    console.log(
      JSON.stringify({ status: "Validated", manifest, writePerformed: false }),
    );
  else {
    mkdirSync(root, { recursive: true });
    const lock = openSync(join(root, ".publish.lock"), "wx");
    try {
      for (const [path, body] of [
        [join(root, name), bytes],
        [
          join(root, dataset.datasetVersion + ".review.json"),
          JSON.stringify(input, null, 2) + "\n",
        ],
        [
          join(root, dataset.datasetVersion + ".publication.json"),
          JSON.stringify(manifest, null, 2) + "\n",
        ],
      ]) {
        if (existsSync(path)) {
          if (readFileSync(path, "utf8") !== body)
            throw Error("Immutable publication differs");
        } else writeFileSync(path, body, { flag: "wx" });
      }
      activate(manifest);
    } finally {
      closeSync(lock);
      unlinkSync(join(root, ".publish.lock"));
    }
  }
}
function activate(manifest) {
  const input = read(join(root, manifest.version + ".review.json"));
  const dataset = verify(input),
    bytes = readFileSync(join(root, manifest.file));
  if (
    sha(bytes) !== manifest.sha256 ||
    !isDeepStrictEqual(JSON.parse(bytes), dataset)
  )
    throw Error("Publication reproduction mismatch");
  const before = existsSync(join(root, "current.json"))
    ? read(join(root, "current.json"))
    : null;
  writeFileSync(
    join(
      root,
      "history-" +
        Date.now() +
        "-" +
        sha(JSON.stringify(manifest)).slice(0, 12) +
        ".json",
    ),
    JSON.stringify({ before, after: manifest }, null, 2) + "\n",
    { flag: "wx" },
  );
  writeFileSync(
    join(root, "current.json.tmp"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  renameSync(join(root, "current.json.tmp"), join(root, "current.json"));
  console.log(
    JSON.stringify({ status: "Published", version: manifest.version }),
  );
}
