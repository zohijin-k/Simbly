// Import a result package returned from the Windows laptop (R2). Run on the Mac by an operator ONLY.
//
//   node research/workload-kit/tools/import-result.mjs <simbly-v3-wk-result-*.zip>                  # verify only (default)
//   node research/workload-kit/tools/import-result.mjs <zip> --import [--allow-unregistered]       # verify + store
//
// 1. requires <zip>.sha256 and checks it, 2. lists the zip (flat, allowed names only; contents are untrusted data —
// nothing from it is executed), 3. extracts into a fresh scratch folder and runs the kit validator against the Mac's
// copy of the protocol, 4. refuses smoke results (not evidence), unregistered results (unless --allow-unregistered,
// then marked exploratory) and duplicates (same label, zip SHA or manifest SHA), 5. with --import only, copies the
// verified files to research/data/measurements/r2-wk1/<label>/ and writes import-record.json. Never overwrites.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, copyFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, basename, relative, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { validateResultDir, RESULT_FILE } from "../kit/node/validate-result.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, "..", "..", "..");
export const DEFAULT_DEST = join(REPO, "research/data/measurements/r2-wk1");
export const DEFAULT_RAW = join(REPO, "research/data/raw/r2");
export const BLD1_REGISTRATION = join(REPO, "research/validation/BLD-1.REGISTRATION.json");
export const PROTOCOL = join(REPO, "research/workload-kit/protocol/WK-1.protocol.json");
export const REGISTRATION = join(REPO, "research/workload-kit/protocol/WK-1.REGISTRATION.json");
const sha256File = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

/** Registration status of a result: registered only if the registration pins this protocol and predates the result. */
export function registrationStatus(protocolSha256, resultCreatedAt, registrationPath = REGISTRATION) {
  if (!existsSync(registrationPath)) return { registered: false, reason: "WK-1 is not registered" };
  const reg = JSON.parse(readFileSync(registrationPath, "utf8"));
  if (reg.sha256 !== protocolSha256) return { registered: false, reason: "result protocol differs from the registered WK-1" };
  if (!(Date.parse(reg.registeredAt) < Date.parse(resultCreatedAt))) return { registered: false, reason: "result predates the registration" };
  return { registered: true, registeredAt: reg.registeredAt };
}

/**
 * Blender admission (WK-1 final, Phase 5): R2 Blender values enter v3 evidence only when the step ran on CPU with the
 * pinned version, BLD-1 was registered before the result was created, and the binary matches the registered build.
 * Never a refusal of the whole package: the other workloads are unaffected.
 */
export function blenderAdmission(dir, { createdAt, protocol, bld1RegistrationPath = BLD1_REGISTRATION } = {}) {
  const f = join(dir, "workload-blender.json");
  if (!existsSync(f)) return { status: "absent", reasons: ["no Blender workload file"] };
  const w = JSON.parse(readFileSync(f, "utf8"));
  if (w.status !== "complete") return { status: "not-run", reasons: [`step status ${w.status}`] };
  const reasons = [];
  const want = protocol?.workloads?.find((x) => x.id === "blender")?.blender?.version ?? null;
  if (w.job?.device !== "CPU") reasons.push(`device ${w.job?.device ?? "unknown"} is not CPU (CPU and GPU results are never mixed)`);
  if (want && w.detection?.version !== want) reasons.push(`Blender ${w.detection?.version ?? "unknown"} differs from the pinned ${want}`);
  if (!existsSync(bld1RegistrationPath)) reasons.push("BLD-1 is not registered");
  else {
    const reg = JSON.parse(readFileSync(bld1RegistrationPath, "utf8"));
    if (!(Date.parse(reg.registeredAt) < Date.parse(createdAt))) reasons.push("result predates the BLD-1 registration");
    const pinned = reg.windowsExecutableSha256 ?? null;
    if (pinned && w.detection?.binarySha256 !== pinned) reasons.push("blender.exe SHA256 differs from the BLD-1 registered Windows build");
  }
  return reasons.length ? { status: "exploratory", reasons } : { status: "admitted", reasons: [] };
}

function alreadyImported(destRoot, zipSha, manifestSha) {
  if (!existsSync(destRoot)) return null;
  for (const d of readdirSync(destRoot)) {
    const p = join(destRoot, d, "import-record.json");
    if (!existsSync(p)) continue;
    const r = JSON.parse(readFileSync(p, "utf8"));
    if (r.zipSha256 === zipSha || r.manifestSha256 === manifestSha) return d;
  }
  return null;
}

export function importResult(zipPath, { destRoot = DEFAULT_DEST, rawRoot = DEFAULT_RAW, commit = false, allowUnregistered = false, protocolPath = PROTOCOL, registrationPath = REGISTRATION, bld1RegistrationPath = BLD1_REGISTRATION } = {}) {
  const src = resolve(zipPath);
  if (!existsSync(src) || !statSync(src).isFile() || !src.endsWith(".zip")) throw Error("expected a result .zip file");
  const zipSha = sha256File(src);
  if (!existsSync(src + ".sha256")) throw Error(`missing ${basename(src)}.sha256; copy it together with the zip`);
  const want = readFileSync(src + ".sha256", "utf8").trim().split(/\s+/)[0].toLowerCase();
  if (want !== zipSha) throw Error(`zip SHA256 ${zipSha} does not match ${basename(src)}.sha256 (${want}); copy the file again`);
  const listing = execFileSync("unzip", ["-Z1", src], { encoding: "utf8" }).split("\n").filter(Boolean);
  for (const n of listing) {
    if (n.includes("..") || n.startsWith("/") || n.includes("\\") || n.includes("/")) throw Error(`unexpected path in zip: ${n}`);
    if (!RESULT_FILE.test(n)) throw Error(`unexpected file in result package: ${n}`);
  }
  const scratch = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-wk-import-"));
  try {
    execFileSync("unzip", ["-q", "-o", src, "-d", scratch]);
    let early = null;
    try {
      early = JSON.parse(readFileSync(join(scratch, "manifest.json"), "utf8"));
    } catch {}
    if (early?.protocol?.evidence === false) throw Error("smoke results are a kit self-test, not evidence; they are never imported");
    const report = validateResultDir(scratch, { protocolPath });
    if (!report.ok) return { imported: false, verified: false, report };
    const manifest = JSON.parse(readFileSync(join(scratch, "manifest.json"), "utf8"));
    if (manifest.protocol?.evidence === false || report.summary.protocol?.evidence === false) throw Error("smoke results are a kit self-test, not evidence; they are never imported");
    if (!/^[A-Za-z0-9._-]+$/.test(manifest.label)) throw Error(`unsafe label ${manifest.label}`);
    const manifestSha = sha256File(join(scratch, "manifest.json"));
    const reg = registrationStatus(report.summary.protocol.sha256, manifest.createdAt, registrationPath);
    if (!reg.registered && !allowUnregistered) throw Error(`${reg.reason}; refusing (re-run with --allow-unregistered to store it as an exploratory, unjudged attempt)`);
    const dest = join(destRoot, manifest.label);
    if (existsSync(dest)) throw Error(`${relative(REPO, dest)} already exists; imports never overwrite`);
    const dupe = alreadyImported(destRoot, zipSha, manifestSha);
    if (dupe) throw Error(`this result was already imported as ${dupe}; imports never duplicate`);
    const record = {
      schema: "simbly-v3-wk-import-record-1",
      importedAt: new Date().toISOString(),
      source: basename(src),
      zipSha256: zipSha,
      label: manifest.label,
      manifestSha256: manifestSha,
      protocolSha256: report.summary.protocol.sha256,
      registration: reg,
      judgeable: reg.registered,
      dataClass: reg.registered ? "Directly Measured Data (R2)" : "Exploratory (unregistered protocol) — not judged",
      validator: { ok: report.ok, warnings: report.warnings, summary: report.summary },
      blender: blenderAdmission(scratch, { createdAt: manifest.createdAt, protocol: JSON.parse(readFileSync(protocolPath, "utf8")), bld1RegistrationPath }),
      raw: { path: relative(REPO, join(rawRoot, basename(src))), sha256: zipSha, note: "raw package kept byte-for-byte; the folder below is the validated, unpacked copy used for normalization" },
      scope: "R2 (one laptop, its recorded power mode). Not transferable to other devices or the market.",
    };
    if (!commit) return { imported: false, verified: true, report, record, dest };
    const rawDest = join(rawRoot, basename(src));
    if (existsSync(rawDest)) throw Error(`${relative(REPO, rawDest)} already exists; raw packages are never overwritten`);
    mkdirSync(rawRoot, { recursive: true });
    copyFileSync(src, rawDest);
    copyFileSync(src + ".sha256", rawDest + ".sha256");
    if (sha256File(rawDest) !== zipSha) throw Error("raw copy SHA256 mismatch");
    mkdirSync(dest, { recursive: true });
    for (const f of readdirSync(scratch).filter((f) => statSync(join(scratch, f)).isFile())) copyFileSync(join(scratch, f), join(dest, f));
    writeFileSync(join(dest, "import-record.json"), JSON.stringify(record, null, 1) + "\n");
    return { imported: true, verified: true, dest, report, record };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const zip = args.find((a) => !a.startsWith("--"));
  if (!zip) {
    console.error("usage: import-result.mjs <simbly-v3-wk-result-*.zip> [--import] [--allow-unregistered]");
    process.exit(2);
  }
  try {
    const r = importResult(zip, { commit: args.includes("--import"), allowUnregistered: args.includes("--allow-unregistered") });
    console.log(`validator: ${r.report.ok ? "PASS" : "FAIL"}`);
    for (const e of r.report.errors) console.log("  error:", e);
    for (const w of r.report.warnings) console.log("  warning:", w);
    if (!r.verified) process.exit(1);
    console.log(`registration: ${r.record.registration.registered ? "registered" : "UNREGISTERED — " + r.record.registration.reason}`);
    if (r.imported) console.log(`imported -> ${relative(REPO, r.dest)}\nnext: node research/workload-kit/tools/evaluate-comparability.mjs ${relative(REPO, r.dest)}`);
    else console.log(`verified only (nothing stored). Add --import to store under ${relative(REPO, r.dest)}`);
  } catch (e) {
    console.error(`refused: ${e.message}`);
    process.exit(1);
  }
}
