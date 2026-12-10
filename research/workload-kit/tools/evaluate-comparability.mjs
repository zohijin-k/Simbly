// Comparability report: an IMPORTED Windows (R2) workload-kit result vs the Mac (R1) DEV-1 / EVP / BLD-1 records.
//
//   node research/workload-kit/tools/evaluate-comparability.mjs                      # status: which imported results exist
//   node research/workload-kit/tools/evaluate-comparability.mjs <imported-dir> [--json]
//
// Per workload: "comparable" | "comparable-with-caveats" | "not-comparable", judged on the JOB (input SHA, program
// versions, settings, method). OS / runtime / hardware differences are listed separately and become caveats.
// It refuses to describe anything as measured on Windows unless the folder is an actual imported result
// (import-record.json bound to manifest.json, validator PASS). Nothing is written; no value enters the registry.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve, dirname, relative } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { validateResultDir } from "../kit/node/validate-result.mjs";
import { DEFAULT_DEST, PROTOCOL } from "./import-result.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, "..", "..", "..");
const sha256File = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
export const VERDICTS = ["comparable", "comparable-with-caveats", "not-comparable"];

/** Load an imported result; throws unless it is a genuine, intact import. */
export function loadImportedResult(dir, { protocolPath = PROTOCOL } = {}) {
  const rec = join(dir, "import-record.json");
  if (!existsSync(rec)) throw Error("not an imported Windows result (no import-record.json): nothing here may be called measured on Windows");
  const record = readJson(rec);
  if (record.manifestSha256 !== sha256File(join(dir, "manifest.json"))) throw Error("import-record.json does not match manifest.json (tampered or re-sealed after import)");
  const report = validateResultDir(dir, { protocolPath });
  const extra = report.errors.filter((e) => e !== "unexpected file: import-record.json" && e !== "file not covered by SHA256SUMS: import-record.json");
  if (extra.length) throw Error("imported result no longer validates: " + extra.join("; "));
  const wl = (id) => (existsSync(join(dir, `workload-${id}.json`)) ? readJson(join(dir, `workload-${id}.json`)) : null);
  return { label: record.label, record, metadata: readJson(join(dir, "metadata.json")), protocol: readJson(join(dir, "protocol.json")), workloads: { tsc: wl("tsc"), tiles: wl("tiles"), blender: wl("blender") } };
}

/** Mac (R1) references from the repository: DEV-1 recording, tile records + EVP-2 units, BLD-1 recording (if any). */
export function loadMacReferences(repo = REPO) {
  const meas = join(repo, "research/data/measurements");
  const files = existsSync(meas) ? readdirSync(meas) : [];
  const devDocs = files.filter((f) => /^r1-dev1-a\d+\.json$/.test(f)).map((f) => ({ f, d: readJson(join(meas, f)) }));
  const dev = devDocs.find((x) => x.d.conformance?.conforming) ?? devDocs.at(-1) ?? null;
  let tsc = null;
  if (dev) {
    const runs = dev.d.runs.filter((r) => r.profile === "default");
    const outputs = {};
    for (const r of runs) (outputs[r.scenario] ??= new Set()).add(r.output?.sha256);
    tsc = {
      source: `research/data/measurements/${dev.f}`,
      session: dev.d.session,
      conforming: dev.d.conformance?.conforming === true,
      fixtureSha256: dev.d.workload.fixtureSha256,
      tools: dev.d.environment.tools,
      command: runs[0]?.command ?? null,
      programFiles: runs[0]?.diagnostics?.Files ?? null,
      scenarios: dev.d.workload.scenarios,
      profiles: Object.keys(dev.d.profiles ?? {}),
      outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, [...v]])),
      environment: dev.d.environment,
    };
  }
  const reg = existsSync(join(repo, "research/data/evidence/registry.json")) ? readJson(join(repo, "research/data/evidence/registry.json")) : { records: [] };
  const tileRecs = reg.records.filter((r) => r.kind === "measurement" && r.workload === "render-tile-32" && r.device === "R1" && ((r.preference ?? 0) > 0 || r.deviation === null));
  const evp = existsSync(join(repo, "research/validation/EVP-2.protocol.json")) ? readJson(join(repo, "research/validation/EVP-2.protocol.json")) : null;
  const tiles = {
    records: tileRecs.map((r) => ({ id: r.id, condition: r.condition, protocol: r.source.protocol })),
    units: evp?.measurement?.units ?? null,
    expectedTileChecksum: evp?.measurement?.expectedTileChecksum ?? null,
    workloadFiles: Object.fromEntries(["kernels.mjs", "worker.mjs", "harness-lib.mjs"].map((f) => [f, sha256File(join(repo, "research/lab/measure", f))])),
  };
  const bld = files.filter((f) => /^r1-bld1-a\d+\.json$/.test(f)).map((f) => ({ f, d: readJson(join(meas, f)) }));
  const b = bld.find((x) => x.d.conformance?.conforming) ?? bld.at(-1) ?? null;
  const blender = b ? { source: `research/data/measurements/${b.f}`, conforming: b.d.conformance?.conforming === true, version: b.d.blender?.version, sceneSha256: b.d.workload?.sceneSha256, presets: Object.keys(b.d.workload?.presets ?? {}), outputs: Object.fromEntries(Object.keys(b.d.workload?.presets ?? {}).map((p) => [p, [...new Set(b.d.runs.filter((r) => r.preset === p).map((r) => r.output?.pixelSha256))]])) } : null;
  return { tsc, tiles, blender, environment: tsc?.environment ?? null };
}

const verdictOf = (mismatches, caveats) => (mismatches.length ? "not-comparable" : caveats.length ? "comparable-with-caveats" : "comparable");
const stripTypeRoots = (cfg) => {
  const c = structuredClone(cfg ?? {});
  if (c.compilerOptions) delete c.compilerOptions.typeRoots;
  return c;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Platform / runtime / hardware differences (listed separately from the job comparison). */
export function environmentDifferences(winMeta, macEnv) {
  const f = (k) => winMeta?.fields?.[k]?.value ?? null;
  const macPlatform = macEnv?.platform ?? null; // e.g. "darwin 25.6.0 arm64"
  const diffs = [];
  const winOs = [f("osName"), f("osVersion")].filter(Boolean).join(" ") || winMeta?.platform || "Unknown";
  if (!macPlatform || !macPlatform.startsWith(winMeta?.platform ?? "?")) diffs.push({ kind: "os", r1: macPlatform ?? "Unknown", r2: winOs });
  const winArch = f("runtimeArch") ?? f("cpuArchitecture");
  const macArch = macPlatform?.split(" ").at(-1) ?? null;
  if (winArch && macArch && String(winArch).toLowerCase() !== macArch.toLowerCase()) diffs.push({ kind: "cpu-architecture", r1: macArch, r2: winArch });
  diffs.push({ kind: "cpu", r1: macEnv?.identity ?? "Unknown", r2: f("cpuModel") ?? "Unknown" });
  const topo = f("topology");
  diffs.push({ kind: "cores", r1: `${macEnv?.performanceCores ?? "?"}P+${macEnv?.efficiencyCores ?? "?"}E`, r2: topo ? `${topo.performanceCores}P+${topo.efficiencyCores}E (${topo.logicalProcessors} logical)` : `${f("physicalCores") ?? "?"} cores / ${f("logicalProcessors") ?? "?"} logical` });
  diffs.push({ kind: "memory", r1: macEnv?.memoryBytes ?? null, r2: f("memoryCapacityBytes") });
  const winNode = f("runtime");
  if (winNode !== (macEnv?.tools?.node ?? null)) diffs.push({ kind: "runtime", r1: macEnv?.tools?.node ?? "Unknown", r2: winNode ?? "Unknown" });
  diffs.push({ kind: "power-policy", r1: "macOS (AC, low-power mode off)", r2: JSON.stringify({ source: f("powerSource"), plan: f("powerPlan")?.name ?? null, mode: f("powerMode")?.ac?.name ?? null }) });
  return diffs;
}

/** Pure comparison. `win` = loadImportedResult(), `mac` = loadMacReferences(). */
export function compareWorkloads(win, mac) {
  const env = environmentDifferences(win.metadata, mac.environment);
  const crossOs = env.some((d) => d.kind === "os");
  const crossArch = env.some((d) => d.kind === "cpu-architecture");
  const out = {};

  // ---- TypeScript build
  {
    const m = [],
      c = [],
      ok = [];
    const w = win.workloads.tsc;
    const r = mac.tsc;
    if (!w) m.push("Windows: TypeScript workload not present in the result");
    else if (w.status !== "complete") m.push(`Windows: TypeScript workload ${w.status}${w.abortReason ? " (" + w.abortReason + ")" : ""}`);
    if (!r) m.push("Mac: no DEV-1 recording");
    if (w?.job && r) {
      (w.job.fixtureSha256 === r.fixtureSha256 ? ok : m).push(`input fixture SHA256 ${w.job.fixtureSha256 === r.fixtureSha256 ? "equal" : `differs (${w.job.fixtureSha256?.slice(0, 12)} vs ${r.fixtureSha256?.slice(0, 12)})`}`);
      for (const k of ["typescript", "typesNode", "node"]) (w.job.tools?.[k] === r.tools?.[k] ? ok : m).push(`${k} ${w.job.tools?.[k]}${w.job.tools?.[k] === r.tools?.[k] ? " equal" : ` vs R1 ${r.tools?.[k]}`}`);
      (w.job.command === r.command ? ok : m).push(`command ${w.job.command === r.command ? "equal" : "differs"}`);
      for (const sc of Object.keys(w.job.scenarios ?? {})) {
        const a = w.job.scenarios[sc],
          b = r.scenarios?.[sc];
        if (!b) m.push(`scenario ${sc}: no R1 definition`);
        else {
          (same(stripTypeRoots(a.tsconfig), stripTypeRoots(b.tsconfig)) ? ok : m).push(`scenario ${sc}: tsconfig ${same(stripTypeRoots(a.tsconfig), stripTypeRoots(b.tsconfig)) ? "equal (typeRoots path differs by machine)" : "differs"}`);
          (same(a.edit, b.edit) && a.incremental === b.incremental ? ok : m).push(`scenario ${sc}: edit/incremental ${same(a.edit, b.edit) && a.incremental === b.incremental ? "equal" : "differ"}`);
        }
      }
      const wRuns = w.runs ?? [];
      const files = [...new Set(wRuns.map((x) => x.diagnostics?.Files))];
      if (files.length === 1 && files[0] === r.programFiles) ok.push(`tsc program files ${files[0]} equal`);
      else m.push(`tsc program files ${files.join("/")} vs R1 ${r.programFiles} (different program input)`);
      for (const sc of Object.keys(w.job.scenarios ?? {})) {
        const hs = [...new Set(wRuns.filter((x) => x.scenario === sc).map((x) => x.output?.sha256))];
        if (hs.length === 1 && (r.outputs[sc] ?? []).length === 1 && hs[0] === r.outputs[sc][0]) ok.push(`emitted output ${sc} identical to R1`);
        else m.push(`emitted output ${sc} differs from R1 (${hs.map((h) => h?.slice(0, 12)).join("/")} vs ${(r.outputs[sc] ?? []).map((h) => h?.slice(0, 12)).join("/")})`);
      }
      if (!r.conforming) c.push(`R1 reference ${r.session} is non-conforming`);
    }
    if (crossOs) c.push("different OS: file-system, antivirus scanning and process start-up costs are part of the measured time");
    if (crossArch) c.push("different CPU architecture: the same JavaScript (tsc) runs as different machine code");
    out.tsc = { workload: "tsc", verdict: verdictOf(m, c), matches: ok, mismatches: m, caveats: c, macReference: r?.source ?? null, notComparableProfiles: { "ecore-clamp": "macOS QoS clamp has no Windows equivalent — R1 ecore-clamp cells are not comparable with R2" } };
  }

  // ---- Tile render job
  {
    const m = [],
      c = [],
      ok = [];
    const w = win.workloads.tiles;
    const r = mac.tiles;
    if (!w) m.push("Windows: tile workload not present in the result");
    else if (w.status !== "complete") m.push(`Windows: tile workload ${w.status}${w.abortReason ? " (" + w.abortReason + ")" : ""}`);
    if (!r?.records?.length) m.push("Mac: no conforming R1 render-tile-32 records");
    if (w?.job && r) {
      for (const f of Object.keys(r.workloadFiles)) (w.job.workloadFiles?.[f] === r.workloadFiles[f] ? ok : m).push(`${f} ${w.job.workloadFiles?.[f] === r.workloadFiles[f] ? "byte-identical" : "differs"}`);
      (w.job.units?.tile?.iterations === r.units?.tile?.iterations ? ok : m).push(`tile unit ${w.job.units?.tile?.iterations} iterations${w.job.units?.tile?.iterations === r.units?.tile?.iterations ? " equal" : ` vs R1 ${r.units?.tile?.iterations}`}`);
      (w.job.expectedChecksums?.tile === r.expectedTileChecksum ? ok : m).push(`tile checksum ${w.job.expectedChecksums?.tile === r.expectedTileChecksum ? "equal" : "differs"}`);
      const winNode = win.metadata?.fields?.runtime?.value;
      (winNode === mac.environment?.tools?.node ? ok : m).push(`node ${winNode}${winNode === mac.environment?.tools?.node ? " equal" : ` vs R1 ${mac.environment?.tools?.node}`}`);
      for (const sc of w.job.scenarios ?? []) {
        const cond = { workers: sc.pool?.workers, background: (sc.background ?? []).reduce((a, b) => a + b.count, 0) };
        const hit = r.records.filter((x) => x.condition.workers === cond.workers && x.condition.background === cond.background);
        if (hit.length && sc.pool?.tiles === 32) ok.push(`${sc.id}: R1 records ${hit.map((x) => x.id).join(", ")}`);
        else m.push(`${sc.id}: no R1 record for workers ${cond.workers} / background ${cond.background}`);
      }
      c.push("R1 v2 records used harness-lib runScenario (same as the kit); R1 EVP records used the record-tiles wrapper around the same worker/kernels (same go-signal → last-tile definition)");
      c.push("R2 records completion time only (no per-tile timeline)");
    }
    if (crossArch) c.push("different CPU architecture: V8 JIT emits different machine code for the same kernels");
    if (crossOs) c.push("different OS thread scheduler (hybrid P/E core placement differs)");
    out.tiles = { workload: "tiles", verdict: verdictOf(m, c), matches: ok, mismatches: m, caveats: c, macReference: "registry render-tile-32 (R1)" };
  }

  // ---- Blender (optional)
  {
    const m = [],
      c = [],
      ok = [];
    const w = win.workloads.blender;
    const r = mac.blender;
    if (!w || w.status !== "complete") m.push(`Windows: Blender step ${w ? w.status : "absent"} — not run on Windows`);
    if (!r) m.push("Mac: no BLD-1 recording (Blender not installed / not measured on R1)");
    if (w?.status === "complete" && r) {
      (w.detection?.version === r.version ? ok : m).push(`Blender ${w.detection?.version}${w.detection?.version === r.version ? " equal" : ` vs R1 ${r.version}`}`);
      (w.job?.sceneSha256 === r.sceneSha256 ? ok : m).push(`scene SHA256 ${w.job?.sceneSha256 === r.sceneSha256 ? "equal" : "differs"}`);
      for (const p of w.job?.presets ?? []) {
        if (!r.presets.includes(p)) m.push(`preset ${p}: no R1 record`);
        const hs = [...new Set((w.runs ?? []).filter((x) => x.preset === p).map((x) => x.output?.pixelSha256))];
        if (hs.length === 1 && r.outputs[p]?.length === 1 && hs[0] === r.outputs[p][0]) ok.push(`${p}: decoded pixels identical to R1`);
        else c.push(`${p}: pixels differ from R1 — compare the PNGs with png.mjs compareImages (tolerance, not identity)`);
      }
      if (crossOs || crossArch) c.push("different OS/CPU: Cycles CPU kernels differ by instruction set");
    }
    out.blender = { workload: "blender", verdict: verdictOf(m, c), matches: ok, mismatches: m, caveats: c, macReference: r?.source ?? null, gpu: "never compared (not measured on either device)" };
  }
  return { workloads: out, environmentDifferences: env };
}

export function evaluateComparability(dir, { repo = REPO } = {}) {
  const win = loadImportedResult(dir);
  const mac = loadMacReferences(repo);
  const cmp = compareWorkloads(win, mac);
  return {
    schema: "simbly-v3-wk-comparability-1",
    evaluatedAt: new Date().toISOString(),
    windowsResult: { label: win.label, imported: true, registration: win.record.registration, judgeable: win.record.judgeable === true, dataClass: win.record.dataClass },
    measuredOnWindows: Object.fromEntries(Object.entries(win.workloads).map(([k, v]) => [k, v?.status === "complete"])),
    ...cmp,
    note: "Comparability of the JOB only. Windows values are never merged into R1 evidence and are not shown in the app by this tool.",
  };
}

/** Status without an imported result: says plainly that nothing was measured on Windows. */
export function windowsStatus(destRoot = DEFAULT_DEST) {
  const imported = existsSync(destRoot) ? readdirSync(destRoot).filter((d) => existsSync(join(destRoot, d, "import-record.json"))) : [];
  return imported.length ? { measuredOnWindows: true, imported } : { measuredOnWindows: false, imported: [], message: "Windows (R2): 가져온 결과 없음 — Windows에서 측정된 값이 없습니다. 키트는 준비만 되었고 Windows에서 실행되지 않았습니다." };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--"));
  if (!dir) {
    console.log(JSON.stringify(windowsStatus(), null, 1));
    process.exit(0);
  }
  try {
    const r = evaluateComparability(resolve(dir));
    if (args.includes("--json")) console.log(JSON.stringify(r, null, 1));
    else {
      console.log(`Windows result ${r.windowsResult.label} (${r.windowsResult.dataClass})`);
      for (const w of Object.values(r.workloads)) {
        console.log(`\n${w.workload}: ${w.verdict}`);
        for (const x of w.mismatches) console.log("  not comparable:", x);
        for (const x of w.caveats) console.log("  caveat:", x);
      }
      console.log("\nenvironment differences (listed separately):");
      for (const d of r.environmentDifferences) console.log(`  ${d.kind}: R1 ${d.r1} | R2 ${d.r2}`);
    }
  } catch (e) {
    console.error(`refused: ${e.message} (${relative(REPO, resolve(dir))})`);
    process.exit(1);
  }
}
