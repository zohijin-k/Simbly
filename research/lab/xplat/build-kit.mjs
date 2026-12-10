// Build the Windows measurement kit package (immutable: an existing version is never overwritten).
//
//   node research/lab/xplat/build-kit.mjs
//
// Output: research/lab/xplat/dist/simbly-xplat-kit-<ver>/ , .zip , .zip.sha256
// Refuses to build unless the workload sources are byte-identical to research/lab/measure
// and the kit protocols are byte-identical to the registered ones.
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { KIT_VERSION, sha256File } from "./kit/node/common.mjs";

const XPLAT = dirname(fileURLToPath(import.meta.url));
const V2 = resolve(XPLAT, "..");
const KIT = join(XPLAT, "kit");
const DIST = join(XPLAT, "dist");
const NAME = KIT_VERSION;
const OUT = join(DIST, NAME);

const IDENTICAL = [
  ["node/kernels.mjs", join(V2, "measure", "kernels.mjs")],
  ["node/worker.mjs", join(V2, "measure", "worker.mjs")],
  ["node/harness-lib.mjs", join(V2, "measure", "harness-lib.mjs")],
  ["protocol/xplat-protocol-1.json", join(XPLAT, "protocol", "xplat-protocol-1.json")],
  ["protocol/xplat-smoke.json", join(XPLAT, "protocol", "xplat-smoke.json")],
];

function walk(dir, base = dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p).split("\\").join("/")];
  });
}

const equivalence = IDENTICAL.map(([k, src]) => {
  const a = sha256File(join(KIT, k)),
    b = sha256File(src);
  return { kitFile: k, source: relative(resolve(V2, "..", ".."), src), sha256: a, identical: a === b };
});
const broken = equivalence.filter((e) => !e.identical);
if (broken.length) {
  console.error("refusing to build: kit files differ from their sources:", broken.map((b) => b.kitFile).join(", "));
  process.exit(1);
}
if (existsSync(OUT) || existsSync(OUT + ".zip")) {
  console.error(`refusing to overwrite ${relative(process.cwd(), OUT)}; bump KIT_VERSION in kit/node/common.mjs for a new kit`);
  process.exit(1);
}

const files = walk(KIT).filter((f) => !f.endsWith(".DS_Store")).sort();
mkdirSync(OUT, { recursive: true });
for (const f of files) {
  mkdirSync(dirname(join(OUT, f)), { recursive: true });
  copyFileSync(join(KIT, f), join(OUT, f));
}
writeFileSync(
  join(OUT, "README.txt"),
  [
    `Simbly cross-platform measurement kit (${NAME})`,
    "",
    "Read WINDOWS_MEASUREMENT_GUIDE.md first.",
    "Short version (PowerShell, inside this folder):",
    "  powershell -NoProfile -ExecutionPolicy Bypass -File .\\setup-runtime.ps1 -Download",
    "  .\\run-measurement.cmd -Smoke",
    "  .\\run-measurement.cmd",
    "Return results\\simbly-xplat-result-win-*.zip and its .sha256 file.",
    "",
  ].join("\r\n"),
);
const all = [...files, "README.txt"].sort();
const manifest = {
  schema: "simbly-xplat-kit-manifest-1",
  kitVersion: NAME,
  builtAt: new Date().toISOString(),
  registeredProtocol: { id: "simbly-v2-xplat-protocol-1", sha256: sha256File(join(XPLAT, "protocol", "xplat-protocol-1.json")) },
  runtime: JSON.parse(readFileSync(join(XPLAT, "protocol", "xplat-protocol-1.json"), "utf8")).runtime,
  workloadEquivalence: equivalence,
  files: all.map((f) => ({ path: f, bytes: statSync(join(OUT, f)).size, sha256: sha256File(join(OUT, f)) })),
};
writeFileSync(join(OUT, "KIT_MANIFEST.json"), JSON.stringify(manifest, null, 1) + "\n");
const sums = [...all, "KIT_MANIFEST.json"].sort().map((f) => `${sha256File(join(OUT, f))}  ${f}`);
writeFileSync(join(OUT, "SHA256SUMS"), sums.join("\n") + "\n");
execFileSync("zip", ["-q", "-r", "-X", `${NAME}.zip`, NAME], { cwd: DIST });
const zsha = sha256File(OUT + ".zip");
writeFileSync(OUT + ".zip.sha256", `${zsha}  ${NAME}.zip\n`);
console.log(`built ${relative(process.cwd(), OUT)}.zip  (${statSync(OUT + ".zip").size} bytes, ${all.length + 2} files)`);
console.log(`SHA256 ${zsha}`);
console.log(`KIT_MANIFEST.json ${sha256File(join(OUT, "KIT_MANIFEST.json"))}`);
