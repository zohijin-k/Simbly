import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { evaluateRelease } from "./release-policy.mjs";
import { releaseSourceBytes, sourceSha } from "./release-source.mjs";
const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p)) : null);
const { version, evidenceDirectory: evidence } = read("release.config.json");
// Verify actual archive bytes on every invocation. A saved valid:true is insufficient.
const verification = spawnSync(
  "python3",
  [
    "scripts/verify-release.py",
    `.runtime/releases/simbly-${version}.tar.gz`,
    "--current-source",
  ],
  { encoding: "utf8" },
);
let artifact = null;
if (verification.status === 0) artifact = JSON.parse(verification.stdout);
const candidate = artifact?.release ?? null;
if (artifact && sourceSha(releaseSourceBytes()) !== candidate?.sourceSha256)
  artifact.valid = false;
const result = {
  generatedAt: new Date().toISOString(),
  version,
  ...evaluateRelease({
    candidate,
    artifact,
    dataset: read("datasets/production/current.json"),
    local: read(`${evidence}/verification-summary.json`),
    external: read("deploy/approvals.json") ?? {},
  }),
};
writeFileSync(
  `${evidence}/release-gate.json`,
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result, null, 2));
if (process.argv.includes("--expect-blocked")) {
  if (result.status !== "Blocked") process.exitCode = 1;
} else if (result.status === "Blocked") process.exitCode = 1;
