// Import a result package returned from the measured device.
//
//   node research/lab/xplat/analysis/import-result.mjs <simbly-xplat-result-*.zip | result-folder>
//
// 1. extracts a zip into a fresh scratch folder (zip contents are treated as untrusted data:
//    nothing from it is executed; only JSON/text is read),
// 2. verifies the optional <zip>.sha256 sidecar, SHA256SUMS, manifest, registered protocol,
//    run plan, checksums, metadata and privacy (kit/node/validate-result.mjs),
// 3. copies the verified files to research/lab/xplat/results/devices/<label>/ (never overwrites),
// 4. writes import-record.json next to them.
// Failed packages are NOT copied; the validator report is printed instead.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, copyFileSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, basename, relative } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { sha256File } from "../kit/node/common.mjs";
import { validateResultDir } from "../kit/node/validate-result.mjs";
import { XPLAT, REPO, REGISTERED_PROTOCOL } from "./evaluate.mjs";

const ALLOWED = /^(SHA256SUMS|manifest\.json|metadata\.json|protocol\.json|run-log\.txt|validator-report\.json|session-\d+\.measurement\.json|session-\d+\.partial\.jsonl)$/;

export function importResult(input, { destRoot = join(XPLAT, "results", "devices") } = {}) {
  const src = resolve(input);
  let dir = src,
    scratch = null,
    zipSha = null,
    sidecar = null;
  if (statSync(src).isFile()) {
    if (!src.endsWith(".zip")) throw Error("expected a .zip or a result folder");
    zipSha = sha256File(src);
    if (existsSync(src + ".sha256")) {
      const want = readFileSync(src + ".sha256", "utf8").trim().split(/\s+/)[0].toLowerCase();
      sidecar = { expected: want, match: want === zipSha };
      if (!sidecar.match) throw Error(`zip SHA256 ${zipSha} does not match ${basename(src)}.sha256 (${want}); copy the file again`);
    }
    scratch = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "simbly-xplat-import-"));
    const listing = execFileSync("unzip", ["-Z1", src], { encoding: "utf8" }).split("\n").filter(Boolean);
    for (const n of listing) if (n.includes("..") || n.startsWith("/") || n.includes("\\") || n.includes("/")) throw Error(`unexpected path in zip: ${n}`);
    execFileSync("unzip", ["-q", "-o", src, "-d", scratch]);
    dir = scratch;
  }
  try {
    const files = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile());
    const unexpected = files.filter((f) => !ALLOWED.test(f));
    if (unexpected.length) throw Error(`unexpected files in result package: ${unexpected.join(", ")}`);
    const report = validateResultDir(dir, { protocolPath: REGISTERED_PROTOCOL });
    const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
    if (!report.ok) return { imported: false, report };
    if (!/^[A-Za-z0-9._-]+$/.test(manifest.label)) throw Error(`unsafe label ${manifest.label}`);
    const dest = join(destRoot, manifest.label);
    if (existsSync(dest)) throw Error(`${relative(REPO, dest)} already exists; imports never overwrite`);
    mkdirSync(dest, { recursive: true });
    for (const f of files) copyFileSync(join(dir, f), join(dest, f));
    const record = {
      schema: "simbly-xplat-import-record-1",
      importedAt: new Date().toISOString(),
      source: basename(src),
      zipSha256: zipSha,
      zipSidecar: sidecar,
      label: manifest.label,
      manifestSha256: sha256File(join(dest, "manifest.json")),
      registeredProtocolSha256: sha256File(REGISTERED_PROTOCOL),
      validator: { ok: report.ok, warnings: report.warnings, summary: report.summary },
    };
    writeFileSync(join(dest, "import-record.json"), JSON.stringify(record, null, 1) + "\n");
    return { imported: true, dest, report, record };
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const input = process.argv[2];
  if (!input) {
    console.error("usage: import-result.mjs <simbly-xplat-result-*.zip | result-folder>");
    process.exit(2);
  }
  const r = importResult(input);
  console.log(`validator: ${r.report.ok ? "PASS" : "FAIL"}`);
  for (const e of r.report.errors) console.log("  error:", e);
  for (const w of r.report.warnings) console.log("  warning:", w);
  console.log("  summary:", JSON.stringify(r.report.summary));
  if (r.imported) {
    console.log(`imported -> ${relative(REPO, r.dest)}`);
    console.log(`next: node research/lab/xplat/analysis/evaluate.mjs device ${relative(REPO, r.dest)}`);
  } else process.exit(1);
}
