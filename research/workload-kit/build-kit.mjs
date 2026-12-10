// Build the Simbly v3 workload kit for the Windows reference laptop R2 (immutable: an existing version is never
// overwritten).
//
//   node research/workload-kit/build-kit.mjs            → research/workload-kit/dist/simbly-v3-workload-kit-<ver>/ , .zip , .zip.sha256
//
// Assembles the kit from its own files (research/workload-kit/kit) plus byte-identical copies of the measured job sources,
// and refuses to build unless every copy equals its source (SHA256), the dev-tsc fixture equals its sealed manifest,
// the Blender scene equals its manifest, and the bundled TypeScript / @types/node are the versions DEV-1 used.
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { RESEARCH_TOOL_DIR } from "../tools/external-toolchain.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, "..", "..");
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const sha256File = (p) => sha256(readFileSync(p));

export const KIT_VERSION = /KIT_VERSION = "([^"]+)"/.exec(readFileSync(join(HERE, "kit", "node/common.mjs"), "utf8"))[1];

/** [kit path, repository source] — copied byte-identically and verified. */
export const IDENTICAL = [
  ["node/kernels.mjs", "research/lab/measure/kernels.mjs"],
  ["node/worker.mjs", "research/lab/measure/worker.mjs"],
  ["node/harness-lib.mjs", "research/lab/measure/harness-lib.mjs"],
  ["node/telemetry.mjs", "research/lab/xplat/kit/node/telemetry.mjs"],
  ["node/metadata.mjs", "research/lab/xplat/kit/node/metadata.mjs"],
  ["windows/collect-metadata.ps1", "research/lab/xplat/kit/windows/collect-metadata.ps1"],
  ["windows/telemetry.ps1", "research/lab/xplat/kit/windows/telemetry.ps1"],
  ["setup-runtime.ps1", "research/lab/xplat/kit/setup-runtime.ps1"],
  ["runtime/README.txt", "research/lab/xplat/kit/runtime/README.txt"],
  ["blender/adapter.mjs", "research/measure/blender/adapter.mjs"],
  ["blender/png.mjs", "research/measure/blender/png.mjs"],
  ["workloads/blender-scene/scene.py", "research/workloads/blender-scene/scene.py"],
  ["workloads/blender-scene/manifest.json", "research/workloads/blender-scene/manifest.json"],
  ["protocol/WK-1.protocol.json", "research/workload-kit/protocol/WK-1.protocol.json"],
  ["protocol/WK-1.REGISTRATION.json", "research/workload-kit/protocol/WK-1.REGISTRATION.json"],
  ["protocol/WK-smoke.json", "research/workload-kit/protocol/WK-smoke.json"],
];
/** [kit dir, repository dir] — whole trees copied byte-identically. */
export const TREES = [
  ["workloads/dev-tsc", "research/workloads/dev-tsc"],
  ["tools/node_modules/typescript", `${RESEARCH_TOOL_DIR}/typescript`],
  ["tools/node_modules/@types/node", `${RESEARCH_TOOL_DIR}/@types/node`],
  ["tools/node_modules/undici-types", `${RESEARCH_TOOL_DIR}/undici-types`],
];
export const THIRD_PARTY = [
  { name: "typescript", version: "5.9.3", license: "Apache-2.0", files: ["tools/node_modules/typescript/LICENSE.txt", "tools/node_modules/typescript/ThirdPartyNoticeText.txt"] },
  { name: "@types/node", version: "26.0.0", license: "MIT", files: ["tools/node_modules/@types/node/LICENSE"] },
  { name: "undici-types", version: "8.3.0", license: "MIT", files: ["tools/node_modules/undici-types/LICENSE"], note: "type-only dependency of @types/node; needed so tsc loads the same program as on R1" },
];

function walk(dir, base = dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p).split("\\").join("/")];
  });
}
const keep = (f) => !f.split("/").some((s) => s === ".DS_Store");

/** Check every precondition; returns the file plan [{ kit, src }] or throws. */
export function planKit({ sourceRoot = REPO } = {}) {
  const kitRoot = join(sourceRoot, "research/workload-kit");
  const kitFiles = join(kitRoot, "kit");
  const plan = [];
  for (const f of walk(kitFiles).filter(keep)) plan.push({ kit: f, src: join(kitFiles, f) });
  for (const [k, s] of IDENTICAL) plan.push({ kit: k, src: join(sourceRoot, s), identical: s });
  for (const [k, s] of TREES) for (const f of walk(join(sourceRoot, s)).filter(keep)) plan.push({ kit: `${k}/${f}`, src: join(sourceRoot, s, f), identical: `${s}/${f}` });
  const dup = plan.map((p) => p.kit).filter((k, i, a) => a.indexOf(k) !== i);
  if (dup.length) throw Error("duplicate kit paths: " + dup.join(", "));
  // dev-tsc fixture vs its sealed manifest (same scheme as research/measure/dev-harness.mjs buildManifest)
  const man = JSON.parse(readFileSync(join(sourceRoot, "research/workloads/dev-tsc/manifest.json"), "utf8"));
  const fx = join(sourceRoot, "research/workloads/dev-tsc/fixture");
  const now = sha256(walk(fx).sort().map((f) => `${f}:${sha256File(join(fx, f))}`).join("\n"));
  if (now !== man.fixtureSha256) throw Error(`dev-tsc fixture ${now} differs from its manifest ${man.fixtureSha256}`);
  const scene = JSON.parse(readFileSync(join(sourceRoot, "research/workloads/blender-scene/manifest.json"), "utf8"));
  const sceneNow = sha256(scene.files.map((f) => `${f.path}:${sha256File(join(sourceRoot, "research/workloads/blender-scene", f.path))}`).join("\n"));
  if (sceneNow !== scene.sceneSha256) throw Error("Blender scene differs from its manifest");
  const proto = JSON.parse(readFileSync(join(kitRoot, "protocol/WK-1.protocol.json"), "utf8"));
  const tw = proto.workloads.find((w) => w.id === "tsc");
  if (tw.fixtureSha256 !== man.fixtureSha256) throw Error("WK-1 fixture SHA differs from the dev-tsc manifest");
  if (proto.workloads.find((w) => w.id === "blender").sceneSha256 !== scene.sceneSha256) throw Error("WK-1 scene SHA differs from the Blender scene manifest");
  for (const t of THIRD_PARTY) {
    const pj = JSON.parse(readFileSync(join(sourceRoot, RESEARCH_TOOL_DIR, t.name, "package.json"), "utf8"));
    if (pj.version !== t.version || pj.license !== t.license) throw Error(`${t.name} is ${pj.version} (${pj.license}), expected ${t.version} (${t.license})`);
  }
  if (tw.typescript !== THIRD_PARTY[0].version || tw.typesNode !== THIRD_PARTY[1].version) throw Error("WK-1 tool versions differ from the bundled ones");
  return { plan, fixtureSha256: man.fixtureSha256, sceneSha256: scene.sceneSha256, protocolSha256: sha256File(join(kitRoot, "protocol/WK-1.protocol.json")) };
}

export function buildKit({ distDir = join(HERE, "dist"), zip = true, log = console.log, sourceRoot = REPO } = {}) {
  const { plan, fixtureSha256, sceneSha256, protocolSha256 } = planKit({ sourceRoot });
  const OUT = join(distDir, KIT_VERSION);
  if (existsSync(OUT) || existsSync(OUT + ".zip")) throw Error(`refusing to overwrite ${OUT}; bump KIT_VERSION in kit/node/common.mjs for a new kit`);
  mkdirSync(OUT, { recursive: true });
  for (const p of plan) {
    mkdirSync(dirname(join(OUT, p.kit)), { recursive: true });
    copyFileSync(p.src, join(OUT, p.kit));
  }
  const equivalence = plan.filter((p) => p.identical).map((p) => ({ kitFile: p.kit, source: p.identical, sha256: sha256File(join(OUT, p.kit)), identical: sha256File(join(OUT, p.kit)) === sha256File(p.src) }));
  const broken = equivalence.filter((e) => !e.identical);
  if (broken.length) throw Error("kit copies differ from sources: " + broken.map((b) => b.kitFile).join(", "));
  writeFileSync(
    join(OUT, "README.txt"),
    [
      `Simbly v3 workload kit (${KIT_VERSION}) - prepared on the Mac, NOT yet run on Windows.`,
      "",
      "Read WINDOWS_V3_GUIDE_KO.md first (Korean).",
      "Short version (PowerShell, inside this folder):",
      "  powershell -NoProfile -ExecutionPolicy Bypass -File .\\setup-runtime.ps1 -Download",
      "  .\\check-environment.cmd",
      "  .\\run-workloads.cmd -Smoke",
      "  .\\run-workloads.cmd                (add -Blender only with a user-provided portable Blender)",
      "Return results\\simbly-v3-wk-result-win-*.zip and its .sha256 file.",
      "",
    ].join("\r\n"),
  );
  writeFileSync(
    join(OUT, "THIRD_PARTY_NOTICES.txt"),
    [
      "Bundled third-party software (unmodified copies of the registered research toolchain):",
      "",
      ...THIRD_PARTY.map((t) => `- ${t.name} ${t.version} (${t.license})${t.note ? " - " + t.note : ""}\r\n  license text: ${t.files.join(", ")}`),
      "",
      "Not bundled: Node.js (downloaded by setup-runtime.ps1 from nodejs.org and SHA256-verified) and Blender (GPL; optional, user-provided, never downloaded by the kit).",
      "",
    ].join("\r\n"),
  );
  const files = walk(OUT).filter(keep).sort();
  const manifest = {
    schema: "simbly-v3-wk-kit-manifest-1",
    kitVersion: KIT_VERSION,
    builtAt: new Date().toISOString(),
    status: "prepared on the Mac; not run on Windows",
    protocol: { id: "simbly-v3-wk-1", file: "protocol/WK-1.protocol.json", sha256: protocolSha256, registration: "registered on the Mac (protocol/WK-1.REGISTRATION.json) before any R2 measurement" },
    workloads: { tsc: { fixtureSha256, typescript: "5.9.3", typesNode: "26.0.0" }, tiles: { source: "research/lab/measure (byte-identical)" }, blender: { sceneSha256, optional: true, bundled: false } },
    runtime: JSON.parse(readFileSync(join(sourceRoot, "research/workload-kit/protocol/WK-1.protocol.json"), "utf8")).runtime,
    workloadEquivalence: { files: equivalence.length, allIdentical: true, sources: [...IDENTICAL.map(([k, s]) => ({ kitFile: k, source: s, sha256: sha256File(join(OUT, k)) })), ...TREES.map(([k, s]) => ({ kitDir: k, source: s, files: equivalence.filter((e) => e.kitFile.startsWith(k + "/")).length }))] },
    files: files.map((f) => ({ path: f, bytes: statSync(join(OUT, f)).size, sha256: sha256File(join(OUT, f)) })),
  };
  writeFileSync(join(OUT, "KIT_MANIFEST.json"), JSON.stringify(manifest, null, 1) + "\n");
  writeFileSync(join(OUT, "SHA256SUMS"), [...files, "KIT_MANIFEST.json"].sort().map((f) => `${sha256File(join(OUT, f))}  ${f}`).join("\n") + "\n");
  const result = { out: OUT, files: files.length + 2, manifestSha256: sha256File(join(OUT, "KIT_MANIFEST.json")) };
  if (zip) {
    execFileSync("zip", ["-q", "-r", "-X", `${KIT_VERSION}.zip`, KIT_VERSION], { cwd: distDir });
    result.zip = OUT + ".zip";
    result.zipSha256 = sha256File(result.zip);
    result.zipBytes = statSync(result.zip).size;
    writeFileSync(OUT + ".zip.sha256", `${result.zipSha256}  ${KIT_VERSION}.zip\n`);
  }
  log(`built ${relative(process.cwd(), OUT)} (${result.files} files)${zip ? `\nzip ${relative(process.cwd(), result.zip)} ${result.zipBytes} bytes\nSHA256 ${result.zipSha256}` : ""}\nKIT_MANIFEST.json ${result.manifestSha256}`);
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildKit();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
