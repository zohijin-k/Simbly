// Simbly v3 workload kit runner (R2 Windows; also runs on macOS for the kit self-test).
//
// Workloads (protocol order): tsc (TypeScript build, same job as DEV-1), tiles (self-made render-tile-32 job via the
// byte-identical v2 harness-lib/worker/kernels), blender (optional Cycles CPU render via the BLD-1 adapter; runs only
// with --blender AND a user-provided Blender, otherwise recorded as not-installed / not-requested and skipped).
// Concurrent work = background 4 compute threads of the same worker.
//
// Safety (as research/lab/xplat): STOP file, Ctrl+C (partial results kept), AC power / battery threshold, background-CPU
// quiet rule before every run, ACPI thermal pause, per-run timeout, per-workload time cap, minimum free memory.
//
//   node node/wk-run.mjs run --protocol protocol/WK-1.protocol.json --out results/<label>
//        [--blender] [--confirm-ac] [--allow-battery] [--allow-node-mismatch]
import { Worker } from "node:worker_threads";
import { mkdirSync, existsSync, readFileSync, writeFileSync, appendFileSync, readdirSync, statSync, copyFileSync, rmSync } from "node:fs";
import { join, resolve, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { runScenario } from "./harness-lib.mjs";
import { KIT_VERSION, sha256, sha256File, sleep, workloadPlan, cpuSnapshot, busyFraction, sanitize, availableMemory, systemCpuPercent } from "./common.mjs";
import { collectMetadata } from "./metadata.mjs";
import { createTelemetry, effectivePerformancePct } from "./telemetry.mjs";
import { validateResultDir } from "./validate-result.mjs";
import * as tsc from "./tsc-harness.mjs";
import { detectBlender, runJob, verifyScene, BLENDER_ADAPTER_VERSION, BLENDER_FIXED_SETTINGS, PROGRESS_RULE } from "../blender/adapter.mjs";

const KIT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WORKER = new URL("./worker.mjs", import.meta.url);
export const EXIT = { ok: 0, invalid: 1, refused: 2, aborted: 3, interrupted: 130 };

function parseArgs(argv) {
  const o = { cmd: argv[0], flags: new Set() };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--protocol" || a === "--out") o[a.slice(2)] = argv[++i];
    else if (["--blender", "--confirm-ac", "--allow-battery", "--allow-node-mismatch"].includes(a)) o.flags.add(a.slice(2));
    else throw Error(`unexpected argument ${a}`);
  }
  return o;
}

let logFile = null;
function log(msg = "") {
  const line = sanitize(msg);
  console.log(line);
  if (logFile) appendFileSync(logFile, line + "\n");
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([promise.finally(() => clearTimeout(timer)), new Promise((_, rej) => (timer = setTimeout(() => rej(Object.assign(Error(`run exceeded ${ms / 1000} s timeout`), { timeout: true })), ms)))]);
}

/** Background compute threads (same worker and parameters as record-dev.mjs on R1). */
function startBackground(n) {
  if (!n) return { start: async () => {}, stop: async () => [] };
  const ctl = new SharedArrayBuffer(16);
  const c = new Int32Array(ctl);
  const ws = Array.from({ length: n }, () => {
    const w = new Worker(WORKER, { workerData: { role: "background", control: ctl, kind: "compute", iterations: 330_000_000 } });
    return { w, ready: new Promise((r) => w.on("message", (m) => m.type === "ready" && r())), done: new Promise((r) => w.on("message", (m) => m.type === "done" && r(m))) };
  });
  return {
    async start() {
      await Promise.all(ws.map((x) => x.ready));
      Atomics.store(c, 0, 1);
      Atomics.notify(c, 0);
      await sleep(150);
    },
    async stop() {
      Atomics.store(c, 1, 1);
      const r = await Promise.all(ws.map((x) => x.done));
      await Promise.all(ws.map((x) => x.w.terminate()));
      return r.map((x) => x.rounds);
    },
  };
}

async function idleCheck(cfg, stopRequested) {
  const t0 = performance.now();
  for (;;) {
    const a = cpuSnapshot();
    await sleep(cfg.sampleSeconds * 1000);
    const b = busyFraction(a, cpuSnapshot());
    const waited = (performance.now() - t0) / 1000;
    if (b === null) return { verdict: "unknown", busyFraction: null, waitedSeconds: waited };
    if (b <= cfg.abortBusyFraction) return { verdict: b > cfg.warnBusyFraction ? "warn" : "ok", busyFraction: b, waitedSeconds: waited };
    if (waited >= cfg.maxWaitSeconds || stopRequested()) return { verdict: "abort", busyFraction: b, waitedSeconds: waited };
    log(`  background CPU busy ${(b * 100).toFixed(0)}% > ${(cfg.abortBusyFraction * 100).toFixed(0)}%; waiting (close other programs)...`);
  }
}

/** Quiet rule before each run: system CPU <= limit (100% = one logical CPU); wait in steps, then give up. */
async function quietBeforeRun(rule, stopRequested) {
  const t0 = Date.now();
  let p = await systemCpuPercent(rule.sampleSeconds * 1000);
  while (rule.enforce && p !== null && p > rule.maxSystemCpuPercent && (Date.now() - t0) / 1000 < rule.maxWaitSeconds && !stopRequested()) {
    await sleep(rule.waitStepSeconds * 1000);
    p = await systemCpuPercent(rule.sampleSeconds * 1000);
  }
  return { percent: p, exceeded: rule.enforce && p !== null && p > rule.maxSystemCpuPercent };
}

function kitBlenderCandidates() {
  const base = join(KIT_ROOT, "blender-portable");
  const exe = process.platform === "win32" ? "blender.exe" : "blender";
  const out = [{ path: join(base, exe), source: "kit:blender-portable" }];
  try {
    for (const d of readdirSync(base).sort()) out.push({ path: join(base, d, exe), source: "kit:blender-portable" });
  } catch {}
  return out;
}

/** Blender step decision: never fails the kit, never downloads. */
export function blenderStepStatus({ requested, detection, requiredVersion = null }) {
  if (!detection.found) return { run: false, status: "not-installed", note: "Blender가 없어 이 단계를 건너뛰었습니다 (키트는 Blender를 내려받지 않음)." };
  if (!detection.usable) return { run: false, status: "not-usable", note: "Blender 실행 파일을 찾았지만 버전 확인에 실패해 건너뛰었습니다." };
  if (requiredVersion && detection.version !== requiredVersion)
    return { run: false, status: "version-mismatch", note: `Blender ${detection.version}을(를) 찾았지만 프로토콜은 ${requiredVersion}만 허용해 건너뛰었습니다 (비교 불가).` };
  if (!requested) return { run: false, status: "not-requested", note: "Blender를 찾았지만 -Blender 옵션이 없어 실행하지 않았습니다." };
  return { run: true, status: "pending" };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.cmd !== "run" || !opts.protocol || !opts.out) {
    console.error("usage: node node/wk-run.mjs run --protocol <protocol.json> --out <results/label> [--blender] [--confirm-ac] [--allow-battery] [--allow-node-mismatch]");
    return EXIT.refused;
  }
  const protocolBytes = readFileSync(opts.protocol);
  const protocol = JSON.parse(protocolBytes);
  const protocolSha256 = sha256(protocolBytes);
  const outDir = opts.out;
  const label = basename(outDir);
  if (!/^[A-Za-z0-9._-]+$/.test(label)) {
    console.error(`unsafe result label ${label}`);
    return EXIT.refused;
  }
  if (existsSync(outDir) && readdirSync(outDir).length) {
    console.error(`refusing to write into non-empty ${outDir}; every attempt gets its own folder`);
    return EXIT.refused;
  }
  const stopFile = join(process.cwd(), "STOP");
  if (existsSync(stopFile)) {
    console.error("A STOP file exists in the kit folder. Delete it to start.");
    return EXIT.refused;
  }
  mkdirSync(outDir, { recursive: true });
  logFile = join(outDir, "run-log.txt");
  const deviations = [];
  log(`Simbly v3 workload kit - ${KIT_VERSION}`);
  log(`protocol ${protocol.id}  sha256 ${protocolSha256}${protocol.status === "draft" ? "  (DRAFT: registration is checked on the Mac at import)" : ""}`);
  if (protocol.evidence === false) log("SMOKE TEST - kit self-check only. These results are NOT evidence.");

  const wantNode = protocol.runtime?.node;
  if (wantNode && process.version !== wantNode) {
    if (!opts.flags.has("allow-node-mismatch")) {
      log(`Node ${process.version} differs from the registered ${wantNode}. Run setup-runtime.ps1, or pass -AllowNodeVersionMismatch (recorded as a deviation).`);
      return EXIT.refused;
    }
    deviations.push({ type: "runtime-version", detail: `${process.version} instead of ${wantNode}` });
  }
  let kitIntegrity = { status: "development-tree", note: "No KIT_MANIFEST.json (not a packaged kit)" };
  const manifestPath = join(KIT_ROOT, "KIT_MANIFEST.json");
  if (existsSync(manifestPath)) {
    const km = JSON.parse(readFileSync(manifestPath, "utf8"));
    const bad = km.files.filter((f) => !existsSync(join(KIT_ROOT, f.path)) || sha256File(join(KIT_ROOT, f.path)) !== f.sha256).map((f) => f.path);
    if (bad.length) {
      log(`Kit files differ from KIT_MANIFEST.json: ${bad.slice(0, 10).join(", ")}${bad.length > 10 ? " ..." : ""}. Re-extract the kit zip.`);
      return EXIT.refused;
    }
    kitIntegrity = { status: "verified", kitVersion: km.kitVersion, manifestSha256: sha256File(manifestPath), files: km.files.length };
  }
  log(`kit integrity: ${kitIntegrity.status}`);
  try {
    tsc.verifyFixture();
  } catch (e) {
    log(`TypeScript fixture check failed: ${e.message}`);
    return EXIT.refused;
  }

  const telemetry = createTelemetry(KIT_ROOT);
  const telStatus = await telemetry.start();
  log(`telemetry: ${telemetry.kind} ${telStatus.available ? "available" : "UNAVAILABLE"}${telStatus.keepAwake ? ", sleep prevented while running" : ""}`);
  const firstSample = await telemetry.sample(15000);
  log("collecting hardware metadata (about 10-30 s)...");
  const metadata = await collectMetadata({ kitRoot: KIT_ROOT, outDir, telemetrySample: firstSample });
  writeFileSync(join(outDir, "metadata.json"), JSON.stringify(metadata, null, 1) + "\n");
  copyFileSync(opts.protocol, join(outDir, "protocol.json"));
  const fv = (k) => metadata.fields[k]?.value;
  log(`  CPU ${fv("cpuModel") ?? "Unknown"} | ${fv("physicalCores") ?? "?"} cores / ${fv("logicalProcessors") ?? "?"} logical | OS ${fv("osName") ?? ""} ${fv("osVersion") ?? ""}`);

  const power = protocol.safety?.power ?? {};
  const ps = firstSample?.powerSource && firstSample.powerSource !== "Unknown" ? firstSample.powerSource : fv("powerSource");
  let powerEvidence = ps ? "Measured" : null;
  if (ps === "Battery" && power.requireAc) {
    if (!opts.flags.has("allow-battery")) {
      log("Running on battery. Connect the AC adapter and run again (the protocol requires AC power).");
      telemetry.close();
      return EXIT.refused;
    }
    deviations.push({ type: "battery-power", detail: "run on battery by explicit override; not conforming" });
  }
  if (!ps) {
    if (!opts.flags.has("confirm-ac")) {
      log("The power source could not be read. Connect AC power and run again with -ConfirmAcPower.");
      telemetry.close();
      return EXIT.refused;
    }
    powerEvidence = "UserReported";
    deviations.push({ type: "power-unverified", detail: "AC power confirmed by the user, not measured" });
  }

  // Environment / dependency snapshot (same checks as node/env-check.mjs).
  const { environmentReport } = await import("./env-check.mjs");
  const envReport = await environmentReport({ kitRoot: KIT_ROOT, protocol, sampleMs: 1000 });
  writeFileSync(join(outDir, "environment.json"), JSON.stringify(envReport, null, 1) + "\n");

  let interrupted = false;
  const stopRequested = () => interrupted || existsSync(stopFile);
  let current = null;
  const fileOf = (id) => join(outDir, `workload-${id}.json`);
  const partialOf = (id) => join(outDir, `workload-${id}.partial.jsonl`);
  const writeWorkload = (rec) => {
    rec.finishedAt = new Date().toISOString();
    writeFileSync(fileOf(rec.workload), JSON.stringify(rec, null, 1) + "\n");
  };
  const finalizeAndExit = (code) => {
    telemetry.close();
    const report = finalize(outDir, { protocol, protocolSha256, kitIntegrity, label });
    process.exitCode = code === EXIT.ok && !report.ok ? EXIT.invalid : code;
    return process.exitCode;
  };
  process.on("SIGINT", () => {
    if (interrupted) process.exit(EXIT.interrupted);
    interrupted = true;
    log("\nInterrupted. Writing partial results...");
    if (current && current.status === "running") {
      current.status = "aborted";
      current.abortReason = "user interrupt (Ctrl+C)";
      writeWorkload(current);
    }
    finalizeAndExit(EXIT.interrupted);
    process.exit(EXIT.interrupted);
  });

  let ranHeavy = false;
  let code = EXIT.ok;
  for (const w of protocol.workloads) {
    if (stopRequested()) break;
    const rec = {
      schema: "simbly-v3-wk-workload-1",
      kitVersion: KIT_VERSION,
      kitIntegrity,
      protocol: protocol.id,
      protocolSha256,
      evidence: protocol.evidence !== false,
      workload: w.id,
      platform: process.platform,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      status: "running",
      abortReason: null,
      powerEvidence,
      deviations: [...deviations],
      dataClass: protocol.evidence === false ? "Kit self-test (not evidence)" : "Directly Measured Data (R2, unregistered until verified at import)",
      orderSeed: w.orderSeed,
      repetitions: w.repetitions,
      preIdle: null,
      job: null,
      warmup: [],
      runs: [],
      telemetry: [],
    };
    current = rec;
    let res;
    if (w.id === "blender") {
      const detection = detectBlender({ extra: kitBlenderCandidates() });
      const step = blenderStepStatus({ requested: opts.flags.has("blender"), detection, requiredVersion: w.blender?.version ?? null });
      rec.detection = { found: detection.found, usable: detection.usable, version: detection.version ?? null, versionLine: detection.versionLine ?? null, buildHash: detection.buildHash ?? null, binarySha256: detection.sha256 ?? null, source: detection.source ?? null };
      if (!step.run) {
        rec.status = step.status;
        rec.note = step.note;
        log(`\n== blender: ${step.status} - skipped`);
        current = null;
        writeWorkload(rec);
        continue;
      }
    }
    if (ranHeavy && protocol.restBetweenWorkloadsSeconds > 0) {
      log(`\nresting ${protocol.restBetweenWorkloadsSeconds} s before ${w.id} (cooldown; create STOP to end)`);
      const until = Date.now() + protocol.restBetweenWorkloadsSeconds * 1000;
      while (Date.now() < until && !stopRequested()) await sleep(1000);
      if (stopRequested()) {
        rec.status = "aborted";
        rec.abortReason = "STOP file or interrupt";
        writeWorkload(rec);
        code = EXIT.aborted;
        break;
      }
    }
    ranHeavy = true;
    try {
      res = await runWorkload(rec, w, protocol, telemetry, stopRequested, partialOf(w.id), outDir);
    } catch (e) {
      rec.status = "failed";
      rec.abortReason = sanitize(e.message);
      res = "failed";
    }
    if (interrupted) return EXIT.interrupted;
    current = null;
    writeWorkload(rec);
    log(`${w.id}: ${rec.status}${rec.abortReason ? " - " + rec.abortReason : ""} (${rec.runs.length} runs)`);
    if (res !== "complete") {
      code = EXIT.aborted;
      break;
    }
  }
  return finalizeAndExit(code);
}

async function runWorkload(rec, w, protocol, telemetry, stopRequested, partial, outDir) {
  const safety = protocol.safety ?? {};
  const perRunMs = (w.perRunTimeoutSeconds ?? 120) * 1000;
  const capMs = (w.perWorkloadSeconds ?? 900) * 1000;
  const every = safety.telemetryEveryRuns ?? 5;
  const quiet = protocol.quietRule ?? { enforce: false, sampleSeconds: 1, maxSystemCpuPercent: 100, waitStepSeconds: 5, maxWaitSeconds: 0 };
  const t0 = performance.now();
  const abort = (status, reason) => {
    rec.status = status;
    rec.abortReason = reason;
    log(`  ${status.toUpperCase()}: ${reason}`);
    return status;
  };
  log(`\n== ${w.id} (${w.label}) seed ${w.orderSeed}`);

  // ---- job definition recorded with the results
  if (w.id === "tsc") {
    const sealed = tsc.verifyFixture();
    const tools = tsc.toolVersions();
    if (tools.typescript !== w.typescript || tools.typesNode !== w.typesNode) return abort("failed", `bundled TypeScript ${tools.typescript} / @types/node ${tools.typesNode} differ from the protocol`);
    rec.job = { fixtureSha256: sealed.fixtureSha256, totals: sealed.totals, tools, harness: tsc.KIT_TSC_HARNESS_VERSION, command: tsc.COMMAND, profile: "default", scenarios: Object.fromEntries(w.scenarios.map((s) => [s, { ...tsc.DEV_SCENARIOS[s], tsconfig: tsc.storedTsconfig(s) }])), notComparable: w.notComparable };
  } else if (w.id === "tiles") {
    rec.job = { units: w.units, expectedChecksums: w.expectedChecksums, scenarios: w.scenarios, workloadFiles: Object.fromEntries(["kernels.mjs", "worker.mjs", "harness-lib.mjs"].map((f) => [f, sha256File(join(KIT_ROOT, "node", f))])), runner: "harness-lib runScenario (completion time only)" };
  } else if (w.id === "blender") {
    const scene = verifyScene(join(KIT_ROOT, "workloads/blender-scene"));
    if (scene.sceneSha256 !== w.sceneSha256) return abort("failed", "Blender scene differs from the protocol");
    rec.job = { sceneSha256: scene.sceneSha256, presets: w.presets, device: "CPU", fixedSettings: BLENDER_FIXED_SETTINGS, adapter: BLENDER_ADAPTER_VERSION, progressRule: PROGRESS_RULE, adapterFiles: Object.fromEntries(["adapter.mjs", "png.mjs"].map((f) => [f, sha256File(join(KIT_ROOT, "blender", f))])) };
  }

  if (safety.preWorkloadIdle) {
    rec.preIdle = await idleCheck(safety.preWorkloadIdle, stopRequested);
    log(`  background busy ${rec.preIdle.busyFraction == null ? "Unknown" : (rec.preIdle.busyFraction * 100).toFixed(1) + "%"} -> ${rec.preIdle.verdict}`);
    if (rec.preIdle.verdict === "abort") return abort("aborted", "background CPU load stayed above the protocol limit; close other programs and re-run");
    if (rec.preIdle.verdict === "warn") rec.deviations.push({ type: "background-load-warning", detail: `pre-workload busy ${(rec.preIdle.busyFraction * 100).toFixed(1)}%` });
  }

  const checkSample = async (s, afterOrder, due) => {
    if (!s) {
      if (due && telemetry.kind !== "none") rec.deviations.push({ type: "telemetry-missing", afterOrder });
      return null;
    }
    rec.telemetry.push({ afterOrder, ...s });
    const prev = rec.telemetry.length > 1 ? rec.telemetry.at(-2) : null;
    if (prev) rec.telemetry.at(-1).effectivePerformancePctSincePrev = effectivePerformancePct(prev, s);
    const pw = safety.power ?? {};
    if (s.powerSource === "Battery" && pw.abortOnSwitchToBattery && !rec.deviations.some((d) => d.type === "battery-power")) return "power source switched to battery";
    if (s.powerSource === "Battery" && s.batteryPercent != null && s.batteryPercent < (pw.abortBelowBatteryPercent ?? 30)) return `battery below ${pw.abortBelowBatteryPercent}%`;
    const th = safety.thermal;
    if (th && s.temperatureC != null && s.temperatureC >= th.pauseAtC) {
      const p0 = performance.now(),
        startC = s.temperatureC;
      log(`  temperature ${startC} C >= ${th.pauseAtC} C: pausing until < ${th.resumeBelowC} C (max ${th.maxPauseSeconds} s)`);
      let cur = s;
      while (cur && cur.temperatureC != null && cur.temperatureC >= th.resumeBelowC) {
        if ((performance.now() - p0) / 1000 >= th.maxPauseSeconds || stopRequested()) {
          rec.deviations.push({ type: "thermal-pause", afterOrder, seconds: (performance.now() - p0) / 1000, startC, endC: cur.temperatureC, recovered: false });
          return `temperature stayed >= ${th.resumeBelowC} C for ${th.maxPauseSeconds} s`;
        }
        await sleep(10000);
        cur = await telemetry.sample(10000);
        if (cur) rec.telemetry.push({ afterOrder, pause: true, ...cur });
      }
      rec.deviations.push({ type: "thermal-pause", afterOrder, seconds: (performance.now() - p0) / 1000, startC, endC: cur?.temperatureC ?? null, recovered: true });
    }
    return null;
  };

  const byId = new Map((w.scenarios ?? []).filter((s) => typeof s === "object").map((s) => [s.id, s]));
  const keptPng = new Set();
  /** One timed run of a plan cell. Returns { run, errs }. */
  const execute = async (cell, { warm = false } = {}) => {
    if (w.id === "tsc") {
      const bg = startBackground(warm ? 0 : cell.background);
      await bg.start();
      let r;
      try {
        r = await tsc.runDevJob(cell.scenario, { timeoutMs: perRunMs });
      } finally {
        cell.backgroundRounds = await bg.stop();
      }
      const errs = [];
      if (r.exitCode !== 0) errs.push(`tsc exit ${r.exitCode}${r.timedOut ? " (timeout)" : ""}`);
      if (!r.output?.sha256) errs.push("no emitted output");
      return { run: { wallSeconds: r.wallSeconds, firstOutputSeconds: r.firstOutputSeconds, exitCode: r.exitCode, timedOut: r.timedOut, output: r.output, diagnostics: r.diagnostics, phases: r.phases, command: r.command, log: sanitize(r.log), backgroundRounds: cell.backgroundRounds }, errs };
    }
    if (w.id === "tiles") {
      const sc = cell.sc ?? byId.get(cell.scenario);
      const r = await withTimeout(runScenario(sc, w.units), perRunMs);
      const errs = [];
      for (const t of r.tasks) if (t.checksum !== w.expectedChecksums[t.kind]) errs.push(`checksum ${t.kind} ${t.checksum} != ${w.expectedChecksums[t.kind]}`);
      if (sc.pool && r.pool?.tiles !== sc.pool.tiles) errs.push(`pool ran ${r.pool?.tiles} of ${sc.pool.tiles} tiles`);
      const bgN = (sc.background ?? []).reduce((a, b) => a + b.count, 0);
      if (r.backgroundRounds.length !== bgN) errs.push("background thread count");
      return { run: r, errs };
    }
    // blender
    const bg = startBackground(warm ? 0 : cell.background);
    await bg.start();
    const keep = !warm && !keptPng.has(cell.preset) ? join(outDir, `blender-${cell.preset}.png`) : null;
    let r;
    try {
      r = await runJob({ preset: cell.preset }, { blenderPath, scenePath: join(KIT_ROOT, "workloads/blender-scene/scene.py"), timeoutMs: perRunMs, keepOutputAs: keep });
    } finally {
      cell.backgroundRounds = await bg.stop();
    }
    if (keep && r.output) keptPng.add(cell.preset);
    const errs = [];
    if (r.exitCode !== 0) errs.push(`Blender exit ${r.exitCode}${r.timedOut ? " (timeout)" : ""}`);
    else if (!r.output?.decoded || !r.output.sizeMatchesPreset) errs.push("output PNG missing, undecodable or wrong size");
    const { log: lines, ...rest } = r;
    return { run: { ...rest, events: rest.events.map((e) => (e.file ? { ...e, file: sanitize(e.file) } : e)), log: lines.map((l) => ({ ...l, text: sanitize(l.text) })), backgroundRounds: cell.backgroundRounds }, errs };
  };

  const blenderPath = w.id === "blender" ? detectBlender({ extra: kitBlenderCandidates(), hash: false }).path : null;
  try {
    // ---- warm-up (unscored)
    const warmCells = w.id === "tsc" ? (w.warmup ?? []).map((s) => ({ scenario: s, background: 0 })) : w.id === "tiles" ? (w.warmupScenarios ?? []).map((sc) => ({ scenario: sc.id, sc })) : (w.warmup ?? []).map((p) => ({ preset: p, background: 0 }));
    for (const c of warmCells) {
      try {
        const { run, errs } = await execute(c, { warm: true });
        rec.warmup.push({ ...c, sc: undefined, wallSeconds: run.wallSeconds ?? run.makespan, exitCode: run.exitCode ?? null, tasks: run.tasks, errors: errs.length ? errs : undefined });
        log(`  warm-up ${c.scenario ?? c.preset}${errs.length ? "  ERROR " + errs.join("; ") : ""}`);
        if (errs.length) return abort("failed", `warm-up: ${errs.join("; ")}`);
      } catch (e) {
        return abort("failed", `warm-up: ${sanitize(e.message)}`);
      }
      await sleep(protocol.cooldownMs);
    }

    const plan = workloadPlan(w);
    for (let i = 0; i < plan.length; i++) {
      const cell = { ...plan[i] };
      if (stopRequested()) return abort("aborted", "STOP file or interrupt");
      if (performance.now() - t0 > capMs) return abort("aborted", `workload exceeded the ${capMs / 1000} s cap`);
      const freeMem = availableMemory();
      if (freeMem < (safety.minFreeMemoryBytes ?? 0)) return abort("aborted", `free memory ${(freeMem / 1024 ** 3).toFixed(2)} GiB below the protocol minimum`);
      const q = await quietBeforeRun(quiet, stopRequested);
      if (q.exceeded) return abort("aborted", `system CPU ${q.percent.toFixed(0)}% > ${quiet.maxSystemCpuPercent}% before ${cell.key} rep ${cell.rep}`);
      let out;
      try {
        out = await execute(cell);
      } catch (e) {
        return abort("failed", `${cell.key} rep ${cell.rep}: ${sanitize(e.message)}`);
      }
      const run = { key: cell.key, scenario: cell.scenario, preset: cell.preset, background: cell.background, rep: cell.rep, order: i, systemCpuBefore: q.percent, freeMemBefore: freeMem, ...out.run };
      rec.runs.push(run);
      appendFileSync(partial, JSON.stringify({ order: i, key: cell.key, rep: cell.rep }) + "\n");
      const secs = run.wallSeconds ?? run.makespan;
      process.stdout.write(`\r  ${String(i + 1).padStart(3)}/${plan.length} ${cell.key.padEnd(16)} ${secs.toFixed(3)} s   `);
      if (out.errs.length) {
        process.stdout.write("\n");
        return abort("failed", `${cell.key} rep ${cell.rep}: ${out.errs.join("; ")}`);
      }
      const sampleNow = (i + 1) % every === 0 || i === plan.length - 1;
      const [, s] = await Promise.all([sleep(protocol.cooldownMs), sampleNow ? telemetry.sample(Math.max(5000, protocol.cooldownMs * 3)) : null]);
      const reason = await checkSample(s, i, sampleNow);
      if (reason) {
        process.stdout.write("\n");
        return abort("aborted", reason);
      }
    }
    process.stdout.write("\n");
    // determinism (stop condition only; judged on the Mac)
    const groups = new Map();
    for (const r of rec.runs) {
      const k = r.scenario ?? r.preset;
      if (!groups.has(k)) groups.set(k, new Set());
      groups.get(k).add(r.output?.sha256 ?? "-");
    }
    if (w.id !== "tiles") for (const [k, set] of groups) if (set.size > 1) return abort("failed", `${k}: output differs between runs`);
    rec.status = "complete";
    rec.workloadSeconds = (performance.now() - t0) / 1000;
    return "complete";
  } finally {
    rmPartial(partial);
  }
}

function rmPartial(p) {
  rmSync(p, { force: true });
}

/** Write manifest.json + SHA256SUMS, then run the result validator. */
function finalize(outDir, { protocol, protocolSha256, kitIntegrity, label }) {
  log("\nsealing result folder (manifest.json, SHA256SUMS)");
  logFile = null;
  const skip = new Set(["SHA256SUMS", "manifest.json", "validator-report.json"]);
  const names = readdirSync(outDir)
    .filter((f) => !skip.has(f) && !f.endsWith(".zip") && !f.startsWith("_") && statSync(join(outDir, f)).isFile())
    .sort();
  const workloads = names
    .filter((f) => /^workload-[a-z]+\.json$/.test(f))
    .map((f) => {
      const s = JSON.parse(readFileSync(join(outDir, f), "utf8"));
      return { file: f, workload: s.workload, status: s.status, abortReason: s.abortReason, runs: s.runs.length };
    });
  const manifest = {
    schema: "simbly-v3-wk-result-manifest-1",
    label,
    createdAt: new Date().toISOString(),
    kitVersion: KIT_VERSION,
    kitIntegrity,
    platform: process.platform,
    protocol: { id: protocol.id, sha256: protocolSha256, file: "protocol.json", evidence: protocol.evidence !== false, status: protocol.status ?? null },
    workloads,
    files: names.map((f) => ({ path: f, bytes: statSync(join(outDir, f)).size, sha256: sha256File(join(outDir, f)) })),
  };
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  const sums = [...names, "manifest.json"].sort().map((f) => `${sha256File(join(outDir, f))}  ${f}`);
  writeFileSync(join(outDir, "SHA256SUMS"), sums.join("\n") + "\n");
  const report = validateResultDir(outDir);
  writeFileSync(join(outDir, "validator-report.json"), JSON.stringify(report, null, 1) + "\n");
  log(`\nresult validator: ${report.ok ? "PASS" : "FAIL"}`);
  for (const e of report.errors) log(`  error: ${e}`);
  for (const wn of report.warnings.slice(0, 20)) log(`  warning: ${wn}`);
  log(`\nReturn this folder (or its zip) to the Mac: ${relative(process.cwd(), resolve(outDir)) || outDir}`);
  return report;
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase())
  main().then(
    (code) => setTimeout(() => process.exit(typeof code === "number" ? code : (process.exitCode ?? 0)), 100),
    (e) => {
      log(`fatal: ${sanitize(e?.stack ?? e)}`);
      setTimeout(() => process.exit(EXIT.aborted), 100);
    },
  );
