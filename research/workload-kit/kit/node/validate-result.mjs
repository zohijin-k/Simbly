// Result validator for a v3 workload kit result folder. Used on the device at the end of a run and again on the Mac
// at import. Checks: SHA256SUMS + manifest integrity, no unlisted or unexpected files, protocol identity, each workload
// file (schema, status, seeded plan order, exit codes, checksums, output determinism), metadata schema, privacy.
//
//   node node/validate-result.mjs <result-folder> [--protocol <protocol.json>] [--json]
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, sha256File, workloadPlan, PII_PATTERNS } from "./common.mjs";

export const RESULT_FILE = /^(SHA256SUMS|manifest\.json|metadata\.json|protocol\.json|environment\.json|run-log\.txt|validator-report\.json|workload-(tsc|tiles|blender)\.json|workload-(tsc|tiles|blender)\.partial\.jsonl|blender-res\d+-s\d+\.png)$/;
const STATUSES = new Set(["complete", "aborted", "failed", "not-installed", "not-requested", "not-usable", "version-mismatch", "running"]);
const SKIPPED = new Set(["not-installed", "not-requested", "not-usable", "version-mismatch"]);
const IGNORED = (f) => f === "SHA256SUMS" || f === "validator-report.json" || f.endsWith(".zip") || f.startsWith("_");

export function validateResultDir(dir, { protocolPath } = {}) {
  const errors = [],
    warnings = [];
  const E = (m) => errors.push(m),
    W = (m) => warnings.push(m);
  const summary = { label: basename(dir), workloads: [] };
  const read = (f) => readFileSync(join(dir, f));
  const json = (f) => {
    try {
      return JSON.parse(read(f).toString("utf8"));
    } catch (e) {
      E(`${f}: unreadable JSON (${e.message})`);
      return null;
    }
  };
  for (const f of ["SHA256SUMS", "manifest.json", "metadata.json", "protocol.json"]) if (!existsSync(join(dir, f))) E(`missing ${f}`);
  if (errors.length) return { ok: false, errors, warnings, summary };

  const present = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile());
  for (const f of present) if (!RESULT_FILE.test(f) && !f.endsWith(".zip")) E(`unexpected file: ${f}`);
  const listed = new Map();
  for (const line of read("SHA256SUMS").toString("utf8").split(/\r?\n/).filter(Boolean)) {
    const m = line.match(/^([0-9a-f]{64}) {2}(.+)$/);
    if (!m) E(`SHA256SUMS: malformed line "${line.slice(0, 80)}"`);
    else listed.set(m[2], m[1]);
  }
  for (const f of present.filter((x) => !IGNORED(x))) if (!listed.has(f)) E(`file not covered by SHA256SUMS: ${f}`);
  for (const [f, h] of listed) {
    if (!existsSync(join(dir, f))) E(`listed file missing: ${f}`);
    else if (sha256File(join(dir, f)) !== h) E(`SHA256 mismatch: ${f}`);
  }
  const manifest = json("manifest.json");
  if (manifest && manifest.schema !== "simbly-v3-wk-result-manifest-1") E(`manifest.json: schema ${manifest.schema}`);
  for (const f of manifest?.files ?? []) if (listed.get(f.path) !== f.sha256) E(`manifest hash differs from SHA256SUMS for ${f.path}`);

  const protoBytes = read("protocol.json");
  const protoSha = sha256(protoBytes);
  if (protocolPath) {
    const reg = sha256File(protocolPath);
    if (reg !== protoSha) E(`protocol.json (${protoSha.slice(0, 12)}) is not the expected protocol (${reg.slice(0, 12)})`);
  }
  if (manifest && manifest.protocol?.sha256 !== protoSha) E("manifest protocol hash differs from protocol.json");
  const protocol = JSON.parse(protoBytes.toString("utf8"));
  summary.protocol = { id: protocol.id, sha256: protoSha, evidence: protocol.evidence !== false, status: protocol.status ?? null };

  for (const w of protocol.workloads ?? []) {
    const f = `workload-${w.id}.json`;
    if (!existsSync(join(dir, f))) {
      W(`${f} missing (run stopped before this workload)`);
      continue;
    }
    const s = json(f);
    if (!s) continue;
    const tag = w.id;
    if (s.schema !== "simbly-v3-wk-workload-1") E(`${f}: schema ${s.schema}`);
    if (s.protocolSha256 !== protoSha) E(`${f}: measured with a different protocol`);
    if (!STATUSES.has(s.status)) E(`${f}: status ${s.status}`);
    if (SKIPPED.has(s.status)) {
      if (w.id !== "blender") E(`${f}: only the optional Blender step may be skipped`);
      if (s.runs?.length) E(`${f}: skipped step has runs`);
      summary.workloads.push({ workload: w.id, status: s.status, runs: 0, planned: 0, conforming: false });
      continue;
    }
    if (s.orderSeed !== w.orderSeed) E(`${f}: seed differs from protocol`);
    const plan = workloadPlan(w);
    const complete = s.status === "complete";
    if (!complete) W(`${tag}: status ${s.status}${s.abortReason ? " (" + s.abortReason + ")" : ""}`);
    if (complete && s.runs.length !== plan.length) E(`${tag}: complete but ${s.runs.length}/${plan.length} runs`);
    if (s.runs.length > plan.length) E(`${tag}: more runs than planned`);
    let n = 0;
    const err = (i, m) => n++ < 20 && E(`${tag} run ${i}: ${m}`);
    const outputs = new Map();
    s.runs.forEach((r, i) => {
      const p = plan[i];
      if (!p) return;
      if (r.order !== i || r.key !== p.key || r.rep !== p.rep) err(i, `order differs from the seeded plan (expected ${p.key} rep ${p.rep})`);
      if (w.id === "tsc" || w.id === "blender") {
        if (r.exitCode !== 0) err(i, `exit ${r.exitCode}`);
        if (!/^[0-9a-f]{64}$/.test(r.output?.sha256 ?? "")) err(i, "no output hash");
        if (!(r.wallSeconds > 0)) err(i, "invalid wall time");
        const k = r.scenario ?? r.preset;
        if (!outputs.has(k)) outputs.set(k, new Set());
        outputs.get(k).add(r.output?.sha256);
      } else {
        const sc = w.scenarios.find((x) => x.id === r.scenario);
        if (!sc) err(i, "unknown scenario");
        else if (sc.pool && r.pool?.tiles !== sc.pool.tiles) err(i, `pool tiles ${r.pool?.tiles}`);
        for (const t of r.tasks ?? []) if (t.checksum !== w.expectedChecksums[t.kind]) err(i, `checksum ${t.kind}`);
        if (!(r.makespan > 0)) err(i, "invalid makespan");
      }
    });
    if (n > 20) E(`${tag}: ${n - 20} further run errors suppressed`);
    for (const [k, set] of outputs) if (set.size > 1) E(`${tag}: ${k} output differs between runs`);
    for (const wu of s.warmup ?? []) for (const t of wu.tasks ?? []) if (t.checksum !== w.expectedChecksums?.[t.kind]) E(`${tag} warm-up: checksum ${t.kind}`);
    for (const d of s.deviations ?? []) W(`${tag} deviation: ${d.type}${d.detail ? " - " + d.detail : ""}`);
    const conforming = complete && !(s.deviations ?? []).some((d) => ["battery-power", "runtime-version", "power-unverified"].includes(d.type) || (d.type === "thermal-pause" && d.recovered === false)) && (s.kitIntegrity?.status === "verified" || protocol.evidence === false);
    if (complete && s.kitIntegrity?.status !== "verified" && protocol.evidence !== false) W(`${tag}: kit integrity ${s.kitIntegrity?.status} (not a packaged kit)`);
    summary.workloads.push({ workload: w.id, status: s.status, runs: s.runs.length, planned: plan.length, conforming });
  }

  const md = json("metadata.json");
  if (md) {
    if (md.schema !== "simbly-xplat-hardware-metadata-1") E(`metadata.json: schema ${md.schema}`);
    for (const k of ["cpuModel", "logicalProcessors", "osName", "runtime", "powerSource"]) if (!md.fields?.[k]) E(`metadata field missing: ${k}`);
    summary.platform = md.platform;
    summary.cpu = md.fields?.cpuModel?.value ?? null;
    summary.os = [md.fields?.osName?.value, md.fields?.osVersion?.value].filter(Boolean).join(" ");
  }
  for (const f of present) {
    if (!/\.(json|jsonl|txt)$/.test(f) && f !== "SHA256SUMS") continue;
    const text = read(f).toString("utf8");
    for (const p of PII_PATTERNS) if (p.re.test(text)) E(`${f}: contains a personal path (${p.name})`);
  }
  return { ok: errors.length === 0, errors, warnings, summary };
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const args = process.argv.slice(2);
  const pi = args.indexOf("--protocol");
  const dir = args.find((a, i) => !a.startsWith("--") && i !== pi + 1);
  if (!dir) {
    console.error("usage: node validate-result.mjs <result-folder> [--protocol <protocol.json>] [--json]");
    process.exit(2);
  }
  const r = validateResultDir(dir, { protocolPath: pi >= 0 ? args[pi + 1] : undefined });
  if (args.includes("--json")) console.log(JSON.stringify(r, null, 1));
  else {
    console.log(`result validator: ${r.ok ? "PASS" : "FAIL"}  (${r.summary.label})`);
    for (const e of r.errors) console.log("  error:", e);
    for (const w of r.warnings) console.log("  warning:", w);
  }
  process.exit(r.ok ? 0 : 1);
}
