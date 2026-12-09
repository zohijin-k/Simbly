/** Immutable local candidate packaging. Refuse existing versions before copying anything. */
import {
  readFileSync,
  writeFileSync,
  cpSync,
  mkdirSync,
  existsSync,
  readdirSync,
  lstatSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { releaseSourceBytes } from "./release-source.mjs";
const config = JSON.parse(readFileSync("release.config.json"));
const version = process.argv[2] ?? config.version;
if (!/^\d+\.\d+\.\d+-rc\.\d+$/.test(version))
  throw Error("Expected release candidate version");
const out = `.runtime/releases/simbly-${version}`,
  archive = out + ".tar.gz";
if ([out, archive, archive + ".sha256"].some(existsSync))
  throw Error(
    "Immutable release already exists; choose a new candidate version",
  );
const evidence = config.evidenceDirectory;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sourceBytes = releaseSourceBytes();
mkdirSync(out, { recursive: true });
const copy = (from, to) => {
  if (!existsSync(from)) throw Error("Missing build artifact " + from);
  cpSync(from, join(out, to), { recursive: true, dereference: true });
};
copy("apps/api/target/simbly-api-0.1.0.jar", "api.jar");
copy("packages/engine-reference/dist", "packages/engine-reference/dist");
copy("apps/web/.next/standalone", "web");
copy("apps/web/.next/static", "web/apps/web/.next/static");
copy("apps/api/src/main/resources/db/migration", "migrations");
copy("datasets/production/current.json", "datasets/production/current.json");
copy(
  `datasets/production/release-${version}.manifest.json`,
  `datasets/production/release-${version}.manifest.json`,
);
const dataset = JSON.parse(readFileSync("datasets/production/current.json"));
if (dataset.status === "Published")
  throw Error(
    "Public dataset bundle requires independently reviewed packaging acceptance; do not infer clearance",
  );
copy("datasets/schemas", "datasets/schemas");
for (const file of ["package.json", "package-lock.json"]) copy(file, file);
// Copy deployment examples only; real approvals and secrets never enter the candidate.
for (const name of readdirSync("deploy"))
  if (name !== "approvals.json" && !name.startsWith("."))
    copy("deploy/" + name, "deploy/" + name);
copy("docs/release/THIRD_PARTY_NOTICES.md", "THIRD_PARTY_NOTICES.md");
for (const name of ["npm", "maven"])
  copy(`${evidence}/${name}-sbom.json`, `sbom/${name}.json`);
for (const name of [
  "ajv",
  "ajv-formats",
  "fast-deep-equal",
  "fast-uri",
  "json-schema-traverse",
  "require-from-string",
])
  copy("node_modules/" + name, "node_modules/" + name);
for (const file of ["schema.mjs", "data-integrity.mjs", "geometry-data.mjs"])
  copy("scripts/" + file, "scripts/" + file);
const git = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
const metadata = {
  productVersion: version,
  sourceCommit: git.status === 0 ? git.stdout.trim() : null,
  sourceSha256: sha(sourceBytes),
  sourceIdentity:
    "SHA256 of source-files.json; excludes generated files and documentation; not a Git commit",
  buildDate: new Date().toISOString(),
  apiVersion: "0.1.0",
  releaseStatus: "Release Candidate",
  status: "Internal release candidate; public deployment blocked",
  coreEngineVersion: "simbly-1.1.0",
  constraintRuleVersion: "constraints-1.0.0",
  dataset,
  benchmarkVersion: null,
  geometryVersion: null,
  developmentOnlyVersions: {
    benchmark: "blender-2026-11-25-cpu-v3",
    geometry: "geometry-1-2041d4be22f00269",
  },
  migrations: readdirSync("apps/api/src/main/resources/db/migration").sort(),
  platform: process.platform + "-" + process.arch,
  supportedFeatures: [
    "Independent constraint/solver CLI",
    "Immutable Revision/Branch",
    "Configured OIDC/ownership/sharing",
  ],
  knownLimitations: [
    "No approved production catalog",
    "No Git commit/remote CI in supplied workspace",
    "No HTTPS staging",
    "GPU/FPS/live prices unsupported",
    "No complete real reference build",
    "Privacy/terms/operator approval pending",
  ],
  testResults: JSON.parse(
    readFileSync(`${evidence}/verification-summary.json`),
  ),
  releaseGateStatus: "Blocked",
};
writeFileSync(
  join(out, "release.json"),
  JSON.stringify(metadata, null, 2) + "\n",
);
writeFileSync(join(out, "source-files.json"), sourceBytes);
const entries = [];
function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name),
      st = lstatSync(path);
    if (st.isSymbolicLink()) throw Error("Package links are not allowed");
    if (st.isDirectory()) walk(path);
    else if (name !== "SHA256SUMS")
      entries.push(sha(readFileSync(path)) + "  " + relative(out, path));
  }
}
walk(out);
writeFileSync(join(out, "SHA256SUMS"), entries.join("\n") + "\n");
const packed = spawnSync(
  "tar",
  ["-czf", archive, "-C", ".runtime/releases", "simbly-" + version],
  { stdio: "inherit", env: { ...process.env, COPYFILE_DISABLE: "1" } },
);
if (packed.status !== 0) throw Error("Archive creation failed");
writeFileSync(
  archive + ".sha256",
  sha(readFileSync(archive)) + "  simbly-" + version + ".tar.gz\n",
  { flag: "wx" },
);
const checked = spawnSync("python3", ["scripts/verify-release.py", archive], {
  encoding: "utf8",
  maxBuffer: 4 * 1024 * 1024,
});
if (checked.status !== 0) throw Error(checked.stderr);
writeFileSync(`${evidence}/artifact-verification.json`, checked.stdout);
writeFileSync(
  `${evidence}/release-artifact.json`,
  JSON.stringify(
    {
      version,
      archive,
      sourceCommit: metadata.sourceCommit,
      sourceSha256: metadata.sourceSha256,
      fileCount: entries.length,
      status: metadata.status,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({
    version,
    archive,
    files: entries.length,
    status: metadata.status,
  }),
);
