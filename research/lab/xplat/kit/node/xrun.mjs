// Simbly cross-platform measurement runner.
//
// The timed code path is NOT reimplemented: every run calls runScenario() from
// harness-lib.mjs, which together with worker.mjs and kernels.mjs is a byte-identical
// copy of research/lab/measure (verified by SHA256 in KIT_MANIFEST.json and the lab tests).
// This file only adds: protocol sessions, warm-up, safety stops, between-run telemetry,
// checksum verification, metadata, result manifest and SHA256 sums.
//
// Usage (run from the kit folder; all recorded paths are relative):
//   node node/xrun.mjs run --protocol protocol/xplat-protocol-1.json --out results/<label>
//        [--sessions 1,2] [--confirm-ac] [--allow-battery] [--allow-node-mismatch]
import { runScenario } from "./harness-lib.mjs";
import { mkdirSync, existsSync, readFileSync, writeFileSync, appendFileSync, readdirSync, rmSync, statSync, copyFileSync } from "node:fs";
import { join, resolve, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { KIT_VERSION, sha256, sha256File, sleep, sessionPlan, cpuSnapshot, busyFraction, sanitize, availableMemory } from "./common.mjs";
import { collectMetadata } from "./metadata.mjs";
import { createTelemetry, effectivePerformancePct } from "./telemetry.mjs";
import { validateResultDir } from "./validate-result.mjs";

const KIT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXIT = { ok: 0, invalid: 1, refused: 2, aborted: 3, interrupted: 130 };

function parseArgs(argv) {
  const o = { cmd: argv[0], flags: new Set() };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--protocol" || a === "--out" || a === "--sessions") o[a.slice(2)] = argv[++i];
    else if (a.startsWith("--")) o.flags.add(a.slice(2));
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

function verifyRun(result, sc, expected) {
  const errs = [];
  const want = (sc.tasks ?? []).reduce((a, t) => a + t.count, 0);
  if (result.tasks.length !== want) errs.push(`expected ${want} tasks, got ${result.tasks.length}`);
  for (const t of result.tasks)
    if (t.checksum !== expected[t.kind]) errs.push(`checksum mismatch for ${t.kind}: ${t.checksum} != ${expected[t.kind]}`);
  if (sc.pool && result.pool?.tiles !== sc.pool.tiles) errs.push(`pool ran ${result.pool?.tiles} of ${sc.pool.tiles} tiles`);
  const bg = (sc.background ?? []).reduce((a, b) => a + b.count, 0);
  if (result.backgroundRounds.length !== bg) errs.push(`expected ${bg} background threads, got ${result.backgroundRounds.length}`);
  if (!(Number.isFinite(result.makespan) && result.makespan > 0)) errs.push(`invalid makespan ${result.makespan}`);
  return errs;
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, rej) => (timer = setTimeout(() => rej(Object.assign(Error(`run exceeded ${ms / 1000} s timeout`), { timeout: true })), ms))),
  ]);
}

function envSnapshot(telemetrySample) {
  return {
    t: new Date().toISOString(),
    freeMemBytes: availableMemory(),
    loadAverage: os.loadavg(),
    telemetry: telemetrySample ?? null,
  };
}

async function idleCheck(cfg, stopRequested) {
  const t0 = performance.now();
  const samples = [];
  for (;;) {
    const a = cpuSnapshot();
    await sleep(cfg.sampleSeconds * 1000);
    const b = busyFraction(a, cpuSnapshot());
    samples.push(b);
    const waited = (performance.now() - t0) / 1000;
    if (b === null) return { verdict: "unknown", busyFraction: null, waitedSeconds: waited, samples };
    if (b <= cfg.abortBusyFraction) return { verdict: b > cfg.warnBusyFraction ? "warn" : "ok", busyFraction: b, waitedSeconds: waited, samples };
    if (waited >= cfg.maxWaitSeconds || stopRequested()) return { verdict: "abort", busyFraction: b, waitedSeconds: waited, samples };
    log(`  background CPU busy ${(b * 100).toFixed(0)}% > ${(cfg.abortBusyFraction * 100).toFixed(0)}%; waiting for it to drop (close other programs)...`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.cmd !== "run" || !opts.protocol || !opts.out) {
    console.error("usage: node node/xrun.mjs run --protocol <protocol.json> --out <results/label> [--sessions 1,2] [--confirm-ac] [--allow-battery] [--allow-node-mismatch]");
    return EXIT.refused;
  }
  const protocolBytes = readFileSync(opts.protocol);
  const protocol = JSON.parse(protocolBytes);
  const protocolSha256 = sha256(protocolBytes);
  const outDir = opts.out;
  const label = basename(outDir);
  if (existsSync(outDir) && readdirSync(outDir).length) {
    console.error(`refusing to write into non-empty ${outDir}; every attempt gets its own folder`);
    return EXIT.refused;
  }
  mkdirSync(outDir, { recursive: true });
  logFile = join(outDir, "run-log.txt");
  const deviations = [];
  const stopFile = join(process.cwd(), "STOP");
  if (existsSync(stopFile)) {
    log("A STOP file exists in the kit folder. Delete it to start a measurement.");
    return EXIT.refused;
  }

  log(`Simbly cross-platform measurement - ${KIT_VERSION}`);
  log(`protocol ${protocol.id}  sha256 ${protocolSha256}`);
  log(`result folder ${relative(process.cwd(), resolve(outDir)) || outDir}`);
  if (protocol.evidence === false) log("SMOKE TEST - kit self-check only. These results are NOT evidence.");

  // ---------------------------------------------------------------- preflight
  const wantNode = protocol.runtime?.node;
  if (wantNode && process.version !== wantNode) {
    if (!opts.flags.has("allow-node-mismatch")) {
      log(`Node ${process.version} differs from the registered ${wantNode}. Install the registered runtime (setup-runtime.ps1) or pass -AllowNodeVersionMismatch (recorded as a deviation).`);
      return EXIT.refused;
    }
    deviations.push({ type: "runtime-version", detail: `${process.version} instead of ${wantNode}` });
  }
  if (os.totalmem() < 4 * 1024 ** 3) {
    log("Less than 4 GiB RAM; refusing to run the memory-streaming scenarios.");
    return EXIT.refused;
  }
  let kitIntegrity = { status: "development-tree", note: "No KIT_MANIFEST.json (running from the repository, not a packaged kit)" };
  const manifestPath = join(KIT_ROOT, "KIT_MANIFEST.json");
  if (existsSync(manifestPath)) {
    const km = JSON.parse(readFileSync(manifestPath, "utf8"));
    const bad = km.files.filter((f) => !existsSync(join(KIT_ROOT, f.path)) || sha256File(join(KIT_ROOT, f.path)) !== f.sha256).map((f) => f.path);
    if (bad.length) {
      log(`Kit files differ from KIT_MANIFEST.json: ${bad.join(", ")}. Re-extract the kit zip.`);
      return EXIT.refused;
    }
    kitIntegrity = { status: "verified", kitVersion: km.kitVersion, manifestSha256: sha256File(manifestPath), files: km.files.length };
  }
  log(`kit integrity: ${kitIntegrity.status}`);

  const telemetry = createTelemetry(KIT_ROOT);
  const telStatus = await telemetry.start();
  log(`telemetry: ${telemetry.kind} ${telStatus.available ? "available" : "UNAVAILABLE"}${telStatus.keepAwake ? ", sleep prevented while running" : ""}`);
  if (process.platform === "win32" && !telStatus.keepAwake) log("  WARNING: could not prevent sleep. Set the screen/sleep timeout to 'Never' while measuring.");
  const firstSample = await telemetry.sample(15000);

  log("collecting hardware metadata (about 10-30 s)...");
  const metadata = await collectMetadata({ kitRoot: KIT_ROOT, outDir, telemetrySample: firstSample });
  writeFileSync(join(outDir, "metadata.json"), JSON.stringify(metadata, null, 1) + "\n");
  copyFileSync(opts.protocol, join(outDir, "protocol.json"));
  const fv = (k) => metadata.fields[k]?.value;
  const topo = fv("topology");
  log(`  CPU ${fv("cpuModel") ?? "Unknown"} | ${fv("physicalCores") ?? "?"} cores / ${fv("logicalProcessors") ?? "?"} logical`);
  log(`  topology ${topo ? `${topo.performanceCores}P (${topo.performanceLogical} logical) + ${topo.efficiencyCores}E (${topo.efficiencyLogical} logical)` : "Unknown"}`);
  log(`  OS ${fv("osName") ?? ""} ${fv("osVersion") ?? ""} build ${fv("osBuild") ?? "?"} | Node ${process.version} | ${fv("jitCompiler")}`);
  log(`  power ${fv("powerSource") ?? "Unknown"} | plan ${fv("powerPlan")?.name ?? fv("powerPlan")?.guid ?? "Unknown"} | mode ${fv("powerMode")?.ac?.name ?? "Unknown"}`);
  log(`  temperature ${fv("temperature")?.maxZoneC != null ? fv("temperature").maxZoneC + " C (ACPI zone)" : "Unknown"}`);
  for (const e of metadata.collectionErrors) log(`  metadata note: ${e}`);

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

  // ---------------------------------------------------------------- sessions
  const selected = opts.sessions ? opts.sessions.split(",").map(Number) : protocol.sessions.map((s) => s.index);
  const sessions = selected.map((i) => {
    const s = protocol.sessions.find((x) => x.index === i);
    if (!s) throw Error(`protocol has no session ${i}`);
    return s;
  });
  let current = null;
  let interrupted = false;
  const stopRequested = () => interrupted || existsSync(stopFile);
  const sessionFile = (s) => join(outDir, `session-${s.index}.measurement.json`);
  const partialFile = (s) => join(outDir, `session-${s.index}.partial.jsonl`);
  const writeSession = (rec) => {
    rec.finishedAt = new Date().toISOString();
    rec.environment.after = envSnapshot(rec.telemetry.at(-1) ?? null);
    writeFileSync(sessionFile(rec.session), JSON.stringify(rec, null, 1) + "\n");
    rmSync(partialFile(rec.session), { force: true });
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
      writeSession(current);
    }
    finalizeAndExit(EXIT.interrupted);
    process.exit(EXIT.interrupted);
  });

  for (let si = 0; si < sessions.length; si++) {
    const session = sessions[si];
    if (si > 0 && protocol.restBetweenSessionsSeconds > 0) {
      log(`\nresting ${protocol.restBetweenSessionsSeconds} s before session ${session.index} (mandatory cooldown; create STOP to end)`);
      const until = Date.now() + protocol.restBetweenSessionsSeconds * 1000;
      while (Date.now() < until && !stopRequested()) {
        await sleep(1000);
        const left = Math.ceil((until - Date.now()) / 1000);
        if (left % 30 === 0 && left > 0) log(`  ${left} s left`);
      }
      if (stopRequested()) break;
    }
    const rec = {
      schema: "simbly-xplat-measurement-1",
      kitVersion: KIT_VERSION,
      kitIntegrity,
      protocol: protocol.id,
      protocolSha256,
      evidence: protocol.evidence !== false,
      session,
      platform: process.platform,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      status: "running",
      abortReason: null,
      powerEvidence,
      deviations: [...deviations],
      dataClass: protocol.evidence === false ? "Kit self-test (not evidence)" : "Directly Measured Data",
      scope: "One device. Synthetic controlled kernels only. Not transferable to other CPUs/GPUs or to real applications without separate evidence.",
      environment: { before: envSnapshot(firstSample) },
      preIdle: null,
      warmup: [],
      runs: [],
      telemetry: [],
    };
    current = rec;
    const res = await runSession(rec, protocol, telemetry, stopRequested, partialFile(session));
    if (interrupted) return EXIT.interrupted; // SIGINT handler already wrote everything
    writeSession(rec);
    current = null;
    log(`session ${session.index}: ${rec.status}${rec.abortReason ? " - " + rec.abortReason : ""} (${rec.runs.length} runs)`);
    if (res !== "complete") return finalizeAndExit(EXIT.aborted);
  }
  return finalizeAndExit(EXIT.ok);
}

async function runSession(rec, protocol, telemetry, stopRequested, partial) {
  const safety = protocol.safety ?? {};
  const expected = protocol.expectedChecksums;
  const perRunMs = (protocol.timeouts?.perRunSeconds ?? 60) * 1000;
  const capMs = (protocol.timeouts?.perSessionSeconds ?? 1800) * 1000;
  const every = safety.telemetryEveryRuns ?? 5;
  const byId = new Map(protocol.scenarios.map((s) => [s.id, s]));
  const t0 = performance.now();
  const abort = (status, reason) => {
    rec.status = status;
    rec.abortReason = reason;
    log(`  ${status.toUpperCase()}: ${reason}`);
    return status;
  };

  log(`\n== session ${rec.session.index} (${rec.session.role}, seed ${rec.session.orderSeed})`);
  if (safety.preSessionIdle) {
    log(`  checking background CPU load (${safety.preSessionIdle.sampleSeconds} s)...`);
    rec.preIdle = await idleCheck(safety.preSessionIdle, stopRequested);
    log(`  background busy ${rec.preIdle.busyFraction == null ? "Unknown" : (rec.preIdle.busyFraction * 100).toFixed(1) + "%"} -> ${rec.preIdle.verdict}`);
    if (rec.preIdle.verdict === "abort") return abort("aborted", "background CPU load stayed above the protocol limit; close other programs and re-run");
    if (rec.preIdle.verdict === "warn") rec.deviations.push({ type: "background-load-warning", detail: `pre-session busy ${(rec.preIdle.busyFraction * 100).toFixed(1)}%` });
  }

  /** Safety evaluation of one telemetry sample; may pause (thermal) or return an abort reason. */
  const checkSample = async (s, afterOrder, due) => {
    if (!s) {
      // Missing telemetry means the battery/thermal stops are blind: never silent.
      if (due && telemetry.kind !== "none") {
        if (!rec.deviations.some((d) => d.type === "telemetry-missing")) log(`\n  WARNING: telemetry sample missing after run ${afterOrder}; battery/thermal checks are blind for this interval`);
        rec.deviations.push({ type: "telemetry-missing", afterOrder });
      }
      return null;
    }
    rec.telemetry.push({ afterOrder, ...s });
    const prev = rec.telemetry.length > 1 ? rec.telemetry.at(-2) : null;
    if (prev) rec.telemetry.at(-1).effectivePerformancePctSincePrev = effectivePerformancePct(prev, s);
    const pw = safety.power ?? {};
    if (s.powerSource === "Battery" && pw.abortOnSwitchToBattery && !rec.deviations.some((d) => d.type === "battery-power"))
      return "power source switched to battery";
    if (s.powerSource === "Battery" && s.batteryPercent != null && s.batteryPercent < (pw.abortBelowBatteryPercent ?? 30))
      return `battery below ${pw.abortBelowBatteryPercent}%`;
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

  const execute = async (sc) => {
    const r = await withTimeout(runScenario(sc, protocol.units), perRunMs);
    const errs = verifyRun(r, sc, expected);
    return { r, errs };
  };

  // Warm-up (unscored)
  for (const id of protocol.warmup?.scenarios ?? []) {
    const sc = byId.get(id);
    try {
      const { r, errs } = await execute(sc);
      rec.warmup.push({ scenario: id, ...r, errors: errs.length ? errs : undefined });
      log(`  warm-up ${id.padEnd(10)} ${r.makespan.toFixed(3)} s${errs.length ? "  ERROR " + errs.join("; ") : ""}`);
      if (errs.length) return abort("failed", `warm-up ${id}: ${errs.join("; ")}`);
    } catch (e) {
      return abort("failed", `warm-up ${id}: ${sanitize(e.message)}`);
    }
    await sleep(protocol.cooldownMs);
  }

  const plan = sessionPlan(protocol, rec.session.orderSeed);
  let snap = cpuSnapshot(),
    restStart = performance.now();
  for (let i = 0; i < plan.length; i++) {
    const { sc, rep } = plan[i];
    if (stopRequested()) return abort("aborted", "STOP file or interrupt");
    if (performance.now() - t0 > capMs) return abort("aborted", `session exceeded the ${capMs / 1000} s cap`);
    const freeMemBefore = availableMemory();
    if (freeMemBefore < (safety.minFreeMemoryBytes ?? 0)) return abort("aborted", `free memory ${(freeMemBefore / 1024 ** 3).toFixed(2)} GiB below the protocol minimum`);
    const cpuBusyBefore = busyFraction(snap, cpuSnapshot());
    const restMsBefore = performance.now() - restStart;
    const loadBefore = os.loadavg()[0]; // kept for Mac format compatibility; always 0 on Windows (use cpuBusyBefore)
    let r, errs;
    try {
      ({ r, errs } = await execute(sc));
    } catch (e) {
      return abort("failed", `${sc.id} rep ${rep}: ${sanitize(e.message)}`);
    }
    const startSkew = r.tasks.length ? Math.max(...r.tasks.map((t) => t.start)) : null;
    const run = { scenario: sc.id, rep, order: i, loadBefore, cpuBusyBefore, restMsBefore, freeMemBefore, ...r, startSkew };
    rec.runs.push(run);
    appendFileSync(partial, JSON.stringify(run) + "\n");
    process.stdout.write(`\r  ${String(i + 1).padStart(3)}/${plan.length} ${sc.id.padEnd(10)} ${r.makespan.toFixed(3)} s   `);
    if (errs.length) {
      process.stdout.write("\n");
      return abort("failed", `${sc.id} rep ${rep}: ${errs.join("; ")}`);
    }
    restStart = performance.now();
    snap = cpuSnapshot();
    const sampleNow = (i + 1) % every === 0 || i === plan.length - 1;
    const [, s] = await Promise.all([sleep(protocol.cooldownMs), sampleNow ? telemetry.sample(Math.max(5000, protocol.cooldownMs * 3)) : null]);
    const reason = await checkSample(s, i, sampleNow);
    if (reason) {
      process.stdout.write("\n");
      return abort("aborted", reason);
    }
  }
  process.stdout.write("\n");
  rec.status = "complete";
  rec.sessionSeconds = (performance.now() - t0) / 1000;
  return "complete";
}

/** Write manifest.json + SHA256SUMS, then run the result validator. */
function finalize(outDir, { protocol, protocolSha256, kitIntegrity, label }) {
  log("\nsealing result folder (manifest.json, SHA256SUMS)");
  logFile = null; // run-log.txt is hashed below; later messages go to the console (and validator-report.json) only
  const skip = new Set(["SHA256SUMS", "manifest.json", "validator-report.json"]);
  const names = readdirSync(outDir)
    .filter((f) => !skip.has(f) && !f.endsWith(".zip") && !f.startsWith("_") && statSync(join(outDir, f)).isFile())
    .sort();
  const sessions = names
    .filter((f) => /^session-\d+\.measurement\.json$/.test(f))
    .map((f) => {
      const s = JSON.parse(readFileSync(join(outDir, f), "utf8"));
      return { file: f, index: s.session.index, role: s.session.role, status: s.status, abortReason: s.abortReason, runs: s.runs.length };
    });
  const manifest = {
    schema: "simbly-xplat-result-manifest-1",
    label,
    createdAt: new Date().toISOString(),
    kitVersion: KIT_VERSION,
    kitIntegrity,
    platform: process.platform,
    protocol: { id: protocol.id, sha256: protocolSha256, file: "protocol.json", evidence: protocol.evidence !== false },
    sessions,
    files: names.map((f) => ({ path: f, bytes: statSync(join(outDir, f)).size, sha256: sha256File(join(outDir, f)) })),
  };
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  const sums = [...names, "manifest.json"].sort().map((f) => `${sha256File(join(outDir, f))}  ${f}`);
  writeFileSync(join(outDir, "SHA256SUMS"), sums.join("\n") + "\n");
  const report = validateResultDir(outDir);
  writeFileSync(join(outDir, "validator-report.json"), JSON.stringify(report, null, 1) + "\n");
  log(`\nresult validator: ${report.ok ? "PASS" : "FAIL"}`);
  for (const e of report.errors) log(`  error: ${e}`);
  for (const w of report.warnings.slice(0, 20)) log(`  warning: ${w}`);
  if (report.summary?.confirmatoryReady === false && protocol.evidence !== false) log("  note: no complete conforming session 1 yet - see warnings.");
  log(`\nReturn this folder (or its zip) to the Mac: ${relative(process.cwd(), resolve(outDir)) || outDir}`);
  return report;
}

// Explicit exit: after a timeout the stuck worker threads would otherwise keep the process alive.
main().then(
  (code) => setTimeout(() => process.exit(typeof code === "number" ? code : process.exitCode ?? 0), 100),
  (e) => {
    log(`fatal: ${sanitize(e?.stack ?? e)}`);
    setTimeout(() => process.exit(EXIT.aborted), 100);
  },
);
