// Result validator for a Simbly cross-platform measurement folder.
// Used on the measured device (end of run) and again on the Mac at import.
//
//   node node/validate-result.mjs <result-folder> [--protocol <registered protocol.json>] [--json]
//
// Checks: SHA256SUMS and manifest integrity, no unlisted files, protocol identity,
// run plan/order reproduces the seeded shuffle, every run's checksums and counts,
// session completeness, metadata schema, and that no personal paths are present.
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, sha256File, sessionPlan, PII_PATTERNS } from "./common.mjs";

const REQUIRED_METADATA = [
  "cpuModel",
  "cpuArchitecture",
  "physicalCores",
  "logicalProcessors",
  "topology",
  "smt",
  "memoryCapacityBytes",
  "availableMemoryBytes",
  "osName",
  "osVersion",
  "runtime",
  "jitCompiler",
  "compiler",
  "powerSource",
  "powerPlan",
  "backgroundCpuBusy",
  "cpuFrequency",
  "temperature",
  "workloadVersion",
];
const STATUSES = new Set(["Measured", "Derived", "UserReported", "Unknown"]);
const IGNORED = (f) => f === "SHA256SUMS" || f === "validator-report.json" || f.endsWith(".zip") || f.startsWith("_");

export function validateResultDir(dir, { protocolPath } = {}) {
  const errors = [],
    warnings = [];
  const E = (m) => errors.push(m),
    W = (m) => warnings.push(m);
  const summary = { label: basename(dir), sessions: [], confirmatoryReady: false };
  const read = (f) => readFileSync(join(dir, f));
  const json = (f) => {
    try {
      return JSON.parse(read(f).toString("utf8"));
    } catch (e) {
      E(`${f}: unreadable JSON (${e.message})`);
      return null;
    }
  };
  for (const f of ["SHA256SUMS", "manifest.json", "metadata.json", "protocol.json"])
    if (!existsSync(join(dir, f))) E(`missing ${f}`);
  if (errors.length) return { ok: false, errors, warnings, summary };

  // ---- integrity
  const listed = new Map();
  for (const line of read("SHA256SUMS").toString("utf8").split(/\r?\n/).filter(Boolean)) {
    const m = line.match(/^([0-9a-f]{64}) {2}(.+)$/);
    if (!m) {
      E(`SHA256SUMS: malformed line "${line.slice(0, 80)}"`);
      continue;
    }
    listed.set(m[2], m[1]);
  }
  const present = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile() && !IGNORED(f));
  for (const f of present) if (!listed.has(f)) E(`file not covered by SHA256SUMS: ${f}`);
  for (const [f, h] of listed) {
    if (!existsSync(join(dir, f))) E(`listed file missing: ${f}`);
    else if (sha256File(join(dir, f)) !== h) E(`SHA256 mismatch: ${f}`);
  }
  const manifest = json("manifest.json");
  for (const f of manifest?.files ?? [])
    if (listed.get(f.path) !== f.sha256) E(`manifest hash differs from SHA256SUMS for ${f.path}`);

  // ---- protocol identity
  const protoBytes = read("protocol.json");
  const protoSha = sha256(protoBytes);
  if (protocolPath) {
    const reg = sha256File(protocolPath);
    if (reg !== protoSha) E(`protocol.json (${protoSha.slice(0, 12)}) is not the registered protocol (${reg.slice(0, 12)})`);
  }
  const protocol = JSON.parse(protoBytes.toString("utf8"));
  if (manifest && manifest.protocol?.sha256 !== protoSha) E("manifest protocol hash differs from protocol.json");
  summary.protocol = { id: protocol.id, sha256: protoSha, evidence: protocol.evidence !== false };
  const byId = new Map(protocol.scenarios.map((s) => [s.id, s]));
  const expected = protocol.expectedChecksums;

  // ---- sessions
  const sessionFiles = present.filter((f) => /^session-\d+\.measurement\.json$/.test(f)).sort();
  const partials = present.filter((f) => f.endsWith(".partial.jsonl"));
  if (partials.length) W(`partial run logs present (runner stopped before writing a session file): ${partials.join(", ")}`);
  if (!sessionFiles.length) E("no session measurement files");
  for (const f of sessionFiles) {
    const s = json(f);
    if (!s) continue;
    const tag = `session ${s.session?.index}`;
    if (s.schema !== "simbly-xplat-measurement-1") E(`${f}: schema ${s.schema}`);
    if (s.protocolSha256 !== protoSha) E(`${f}: measured with a different protocol (${String(s.protocolSha256).slice(0, 12)})`);
    const reg = protocol.sessions.find((x) => x.index === s.session?.index);
    if (!reg || reg.orderSeed !== s.session.orderSeed) E(`${f}: session/seed not in protocol`);
    const plan = sessionPlan(protocol, s.session.orderSeed);
    const complete = s.status === "complete";
    if (!complete) W(`${tag}: status ${s.status}${s.abortReason ? " (" + s.abortReason + ")" : ""}`);
    if (complete && s.runs.length !== plan.length) E(`${tag}: complete but ${s.runs.length}/${plan.length} runs`);
    if (s.runs.length > plan.length) E(`${tag}: more runs than planned`);
    let runErrors = 0;
    s.runs.forEach((r, i) => {
      const p = plan[i];
      const err = (m) => {
        if (runErrors++ < 20) E(`${tag} run ${i} (${r.scenario}): ${m}`);
      };
      if (!p) return;
      if (r.order !== i || r.scenario !== p.sc.id || r.rep !== p.rep) err(`order differs from the seeded plan (expected ${p.sc.id} rep ${p.rep})`);
      const sc = byId.get(r.scenario);
      if (!sc) return err("unknown scenario");
      const want = (sc.tasks ?? []).reduce((a, t) => a + t.count, 0);
      if (r.tasks.length !== want) err(`expected ${want} tasks`);
      for (const t of r.tasks) {
        if (t.checksum !== expected[t.kind]) err(`checksum ${t.kind} ${t.checksum}`);
        if (!(t.duration > 0) || !(t.end >= t.start)) err("invalid task timing");
      }
      if (sc.pool && r.pool?.tiles !== sc.pool.tiles) err(`pool tiles ${r.pool?.tiles}`);
      const bg = (sc.background ?? []).reduce((a, b) => a + b.count, 0);
      if (r.backgroundRounds?.length !== bg) err("background thread count");
      const ms = Math.max(...r.tasks.map((t) => t.end), r.pool?.jobSeconds ?? 0);
      if (!(r.makespan > 0) || Math.abs(ms - r.makespan) > 1e-9 * Math.max(1, ms)) err("makespan inconsistent with task/pool ends");
    });
    if (runErrors > 20) E(`${tag}: ${runErrors - 20} further run errors suppressed`);
    for (const w of s.warmup ?? []) {
      for (const t of w.tasks ?? []) if (t.checksum !== expected[t.kind]) E(`${tag} warm-up ${w.scenario}: checksum ${t.kind}`);
    }
    const devs = s.deviations ?? [];
    for (const d of devs) W(`${tag} deviation: ${d.type}${d.detail ? " - " + d.detail : ""}`);
    const conforming =
      complete &&
      !devs.some((d) => ["battery-power", "runtime-version"].includes(d.type) || (d.type === "thermal-pause" && d.recovered === false)) &&
      (s.kitIntegrity?.status === "verified" || protocol.evidence === false);
    if (complete && s.kitIntegrity?.status !== "verified" && protocol.evidence !== false) W(`${tag}: kit integrity ${s.kitIntegrity?.status} (not a packaged kit)`);
    if (s.powerEvidence !== "Measured") W(`${tag}: power evidence ${s.powerEvidence}`);
    summary.sessions.push({ file: f, index: s.session.index, role: s.session.role, status: s.status, runs: s.runs.length, planned: plan.length, conforming, powerEvidence: s.powerEvidence });
  }
  summary.confirmatoryReady = summary.sessions.some((x) => x.index === 1 && x.conforming);

  // ---- metadata
  const md = json("metadata.json");
  if (md) {
    if (md.schema !== "simbly-xplat-hardware-metadata-1") E(`metadata.json: schema ${md.schema}`);
    for (const k of REQUIRED_METADATA) {
      const fld = md.fields?.[k];
      if (!fld) E(`metadata field missing: ${k}`);
      else if (!STATUSES.has(fld.status)) E(`metadata field ${k}: bad status ${fld.status}`);
      else if (fld.status === "Unknown" && fld.value !== null) E(`metadata field ${k}: Unknown with a value`);
      else if (fld.status !== "Unknown" && fld.value === null && k !== "compiler") E(`metadata field ${k}: ${fld.status} without a value`);
    }
    const topo = md.fields?.topology?.value;
    if (!topo) W("CPU topology Unknown: Model B may only use the vendor-spec fallback rule of the protocol");
    summary.platform = md.platform;
    summary.cpu = md.fields?.cpuModel?.value ?? null;
    summary.topology = topo ? { P: topo.performanceCores, E: topo.efficiencyCores, logical: topo.logicalProcessors } : null;
    summary.os = [md.fields?.osName?.value, md.fields?.osVersion?.value, md.fields?.osBuild?.value].filter(Boolean).join(" ");
  }

  // ---- privacy
  for (const f of present) {
    if (!/\.(json|jsonl|txt)$/.test(f) && f !== "SHA256SUMS") continue;
    const text = read(f).toString("utf8");
    for (const p of PII_PATTERNS) if (p.re.test(text)) E(`${f}: contains a personal path (${p.name})`);
  }
  return { ok: errors.length === 0, errors, warnings, summary };
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--protocol");
  const pi = args.indexOf("--protocol");
  if (!dir) {
    console.error("usage: node validate-result.mjs <result-folder> [--protocol <registered protocol.json>] [--json]");
    process.exit(2);
  }
  const r = validateResultDir(dir, { protocolPath: pi >= 0 ? args[pi + 1] : undefined });
  if (args.includes("--json")) console.log(JSON.stringify(r, null, 1));
  else {
    console.log(`result validator: ${r.ok ? "PASS" : "FAIL"}  (${r.summary.label})`);
    for (const e of r.errors) console.log("  error:", e);
    for (const w of r.warnings) console.log("  warning:", w);
    console.log("  sessions:", JSON.stringify(r.summary.sessions));
  }
  process.exit(r.ok ? 0 : 1);
}
