#!/usr/bin/env node
// Phase 5 measurement queue (replaces the step loops of phase4-queue.sh, which is kept as a record).
//
// Control rules (each one has a regression test in tests/research/queue.test.mjs):
//   1. One queue at a time: a lock file holding {pid,startedAt}. A second queue refuses while that pid lives.
//      A lock whose pid is dead is recorded as stale, then replaced.
//   2. A step whose registered result is already judged is skipped — never re-run.
//   3. Preflight (browser executable, dependencies, inputs) runs before any invocation. A failed preflight stops the
//      queue with an incident; the runner is never started.
//   4. The ONLY automatic retry is waiting for the pre-declared environment condition (quiet CPU), bounded by
//      maxQuietPasses and the deadline. The runner itself is invoked at most once per queue run.
//   5. Any runner outcome that is not a recorded result (abnormal exit, signal, missing result file, timeout)
//      is a runner defect: the queue stops immediately and writes an incident with the cause. No retry.
//   6. A recorded FAIL is a result like a PASS: it is never re-run to obtain a different verdict.
//   7. Max runtime per step: SIGTERM, then SIGKILL after a grace period; recorded as a timeout incident.
//   8. User interrupt (SIGINT/SIGTERM/SIGHUP): the child is terminated, locks removed, an incident is written.
//
//   node research/measure/queue.mjs --steps xplat --deadline <epoch_s>     (production steps: see PHASE5_STEPS)
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const EXIT = { ok: 0, defect: 4, refused: 5, preflight: 6, interrupted: 130 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/** Acquire the queue lock. Returns {ok, stale?} or {ok:false, holder}. */
export function acquireLock(path) {
  mkdirSync(dirname(path), { recursive: true });
  let stale = null;
  if (existsSync(path)) {
    let holder = null;
    try {
      holder = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      holder = { pid: null, unreadable: true };
    }
    if (pidAlive(holder.pid)) return { ok: false, holder };
    stale = holder;
    unlinkSync(path);
  }
  try {
    writeFileSync(path, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }) + "\n", { flag: "wx" });
  } catch {
    return { ok: false, holder: { pid: null, race: true } };
  }
  return { ok: true, stale };
}

export function releaseLock(path) {
  try {
    const h = JSON.parse(readFileSync(path, "utf8"));
    if (h.pid === process.pid) unlinkSync(path);
  } catch {
    /* already gone */
  }
}

// ---------- preflight checks (pure, testable) ----------
export const checks = {
  /** Playwright browser executable present (FX-2 incident: cache deleted → 700 crashed launches). */
  browserExecutable(resolvePath) {
    return () => {
      let p = null;
      try {
        p = resolvePath();
      } catch (e) {
        return { ok: false, detail: `browser path not resolvable: ${String(e.message ?? e).slice(0, 160)}` };
      }
      return existsSync(p ?? "") ? { ok: true, detail: p } : { ok: false, detail: `browser executable missing: ${p}` };
    };
  },
  /** Node modules resolvable from `fromDir`. */
  dependencies(names, fromDir = ROOT) {
    return () => {
      const req = createRequire(join(fromDir, "noop.js"));
      const missing = names.filter((n) => {
        try {
          req.resolve(n);
          return false;
        } catch {
          return true;
        }
      });
      return missing.length ? { ok: false, detail: `missing dependencies: ${missing.join(", ")}` } : { ok: true, detail: names.join(", ") };
    };
  },
  files(paths) {
    return () => {
      const missing = paths.filter((p) => !existsSync(p));
      return missing.length ? { ok: false, detail: `missing files: ${missing.join(", ")}` } : { ok: true, detail: `${paths.length} files` };
    };
  },
};

/** Default playwright chromium path resolver (no launch). */
export function playwrightChromiumPath() {
  const req = createRequire(join(ROOT, "noop.js"));
  const { chromium } = req("playwright-core");
  return chromium.executablePath();
}

// ---------- the queue ----------
/**
 * @param {object} o
 * @param {Array} o.steps  [{id, judged():bool, preflight:[{name,fn}], cmd:[exe,...args], cwd, maxRuntimeMs,
 *                          needsQuiet:bool, classify({code,signal}) → {recorded:bool, detail}}]
 * @param {string} o.lockPath, o.logPath, o.incidentPath
 * @param {() => number} o.externalCpu    sampler (percent)
 * @param {number} o.quietLimit           pre-declared limit (registered; never changed here)
 * @param {number} o.quietChecks          consecutive quiet samples required
 * @param {number} o.quietGapMs, o.maxQuietPasses (each pass = maxSamplesPerPass samples)
 * @param {number} o.deadline             epoch ms
 */
export async function runQueue(o) {
  const log = (m) => appendFileSync(o.logPath, `${new Date().toISOString()} ${m}\n`);
  const incident = (rec) => {
    appendFileSync(o.incidentPath, JSON.stringify({ schema: "simbly-v3-queue-incident-1", at: new Date().toISOString(), ...rec }) + "\n");
    log(`INCIDENT ${rec.kind} ${rec.step ?? ""}: ${rec.cause}`);
  };
  mkdirSync(dirname(o.logPath), { recursive: true });

  const lock = acquireLock(o.lockPath);
  if (!lock.ok) {
    log(`refused: another queue holds the lock (pid ${lock.holder?.pid})`);
    return { exit: EXIT.refused, results: [], reason: "duplicate" };
  }
  if (lock.stale) incident({ kind: "stale-lock", cause: `previous queue pid ${lock.stale.pid} no longer running; lock replaced` });

  let child = null;
  let interrupted = null;
  const onSignal = (sig) => {
    interrupted = sig;
    if (child && child.exitCode === null) child.kill("SIGTERM");
  };
  const sigs = ["SIGINT", "SIGTERM", "SIGHUP"];
  if (o.handleSignals !== false) sigs.forEach((s) => process.on(s, onSignal));
  const results = [];
  let exit = EXIT.ok;

  const finish = (code) => {
    if (o.handleSignals !== false) sigs.forEach((s) => process.off(s, onSignal));
    if (o.measuringPath) {
      try {
        unlinkSync(o.measuringPath);
      } catch {
        /* none */
      }
    }
    releaseLock(o.lockPath);
    return { exit: code, results };
  };
  const stopIfInterrupted = (stepId) => {
    if (!interrupted) return false;
    incident({ kind: "interrupted", step: stepId, cause: `user interrupt (${interrupted})` });
    exit = EXIT.interrupted;
    return true;
  };

  log(`queue start pid=${process.pid} steps=${o.steps.map((s) => s.id).join(",")}`);
  for (const step of o.steps) {
    if (stopIfInterrupted(step.id)) return finish(exit);
    if (step.judged?.()) {
      log(`${step.id}: already judged — skipped (never re-run)`);
      results.push({ id: step.id, status: "skipped-judged" });
      continue;
    }
    for (const pf of step.preflight ?? []) {
      const r = pf.fn();
      if (!r.ok) {
        incident({ kind: "preflight-failed", step: step.id, check: pf.name, cause: r.detail, runnerStarted: false });
        results.push({ id: step.id, status: "preflight-failed", check: pf.name, detail: r.detail });
        return finish(EXIT.preflight);
      }
    }
    let invocation = 0;
    invoke: for (;;) {
    invocation++;
    if (step.needsQuiet) {
      const q = await waitQuiet(o, () => interrupted);
      if (stopIfInterrupted(step.id)) return finish(exit);
      if (!q.ok) {
        log(`${step.id}: environment precondition not met (${q.reason}); not started`);
        results.push({ id: step.id, status: "not-started", reason: q.reason });
        return finish(EXIT.ok);
      }
    }
    // One invocation (a further one only for a registered environment re-attempt, see step.again).
    const cmd = typeof step.cmd === "function" ? step.cmd() : step.cmd;
    const stdoutPath = typeof step.stdoutPath === "function" ? step.stdoutPath() : step.stdoutPath;
    if (o.measuringPath) writeFileSync(o.measuringPath, `${step.id}\n`);
    log(`${step.id}: start ${cmd.join(" ")}`);
    const t0 = Date.now();
    const out = await new Promise((res) => {
      let timedOut = false;
      let killTimer = null;
      child = spawn(cmd[0], cmd.slice(1), { cwd: step.cwd ?? ROOT, stdio: ["ignore", stdoutPath ? "pipe" : "ignore", stdoutPath ? "pipe" : "ignore"] });
      if (stdoutPath) {
        writeFileSync(stdoutPath, "");
        child.stdout.on("data", (d) => appendFileSync(stdoutPath, d));
        child.stderr.on("data", (d) => appendFileSync(stdoutPath, d));
      }
      const tm = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
        killTimer = setTimeout(() => child.kill("SIGKILL"), o.killGraceMs ?? 5000);
      }, step.maxRuntimeMs);
      child.on("error", (e) => {
        clearTimeout(tm);
        res({ code: null, signal: null, spawnError: String(e.message ?? e), timedOut });
      });
      child.on("exit", (code, signal) => {
        clearTimeout(tm);
        clearTimeout(killTimer);
        res({ code, signal, timedOut });
      });
    });
    child = null;
    if (o.measuringPath) {
      try {
        unlinkSync(o.measuringPath);
      } catch {
        /* none */
      }
    }
    const seconds = (Date.now() - t0) / 1000;
    log(`${step.id}: exit code=${out.code} signal=${out.signal} after ${seconds.toFixed(1)} s`);
    if (stopIfInterrupted(step.id)) {
      results.push({ id: step.id, status: "interrupted" });
      return finish(exit);
    }
    if (out.timedOut) {
      incident({ kind: "timeout", step: step.id, cause: `exceeded max runtime ${step.maxRuntimeMs} ms`, invocations: 1 });
      results.push({ id: step.id, status: "timeout" });
      return finish(EXIT.defect);
    }
    if (out.spawnError) {
      incident({ kind: "runner-spawn-failed", step: step.id, cause: out.spawnError, invocations: 1 });
      results.push({ id: step.id, status: "defect" });
      return finish(EXIT.defect);
    }
    const c = step.classify(out);
    if (!c.recorded) {
      incident({ kind: "runner-defect", step: step.id, cause: c.detail, exitCode: out.code, signal: out.signal, invocations: 1 });
      results.push({ id: step.id, status: "defect", detail: c.detail });
      return finish(EXIT.defect);
    }
    // A registered environment re-attempt (e.g. BLD-1: the attempt stopped on external CPU/power → attempt N+1) is the
    // only way a step runs again. A recorded verdict — PASS or FAIL, or a program failure — never is.
    if (step.again?.() && invocation < (step.maxInvocations ?? 1)) {
      log(`${step.id}: recorded a NON-CONFORMING attempt (environment) — registered rule allows the next attempt (${invocation}/${step.maxInvocations})`);
      results.push({ id: step.id, status: "recorded-nonconforming", detail: c.detail });
      continue invoke;
    }
    log(`${step.id}: recorded result (${c.detail}) — not re-run regardless of verdict`);
    results.push({ id: step.id, status: "recorded", detail: c.detail });
    break;
    }
  }
  log("queue finished");
  return finish(exit);
}

/** The only automatic retry: sampling the pre-declared environment condition. */
export async function waitQuiet(o, isInterrupted = () => false) {
  const perPass = o.maxSamplesPerPass ?? 120;
  for (let pass = 0; pass < (o.maxQuietPasses ?? 1); pass++) {
    let ok = 0;
    for (let i = 0; i < perPass; i++) {
      if (isInterrupted()) return { ok: false, reason: "interrupted" };
      if (Date.now() >= o.deadline) return { ok: false, reason: "deadline" };
      const p = o.externalCpu();
      ok = p <= o.quietLimit ? ok + 1 : 0;
      if (o.quietLogPath) appendFileSync(o.quietLogPath, `${new Date().toISOString()} external=${Math.round(p)}% quiet_checks=${ok}\n`);
      if (ok >= o.quietChecks) return { ok: true };
      await sleep(o.quietGapMs);
    }
  }
  return { ok: false, reason: "quiet window not found within the allowed passes" };
}

// ---------- production steps ----------
/** A node --test run is a recorded result when TAP summary lines exist (pass or fail); otherwise a runner defect. */
export function tapClassifier(path) {
  return (out) => {
    const txt = existsSync(path) ? readFileSync(path, "utf8") : "";
    const pass = /^(?:#|ℹ) pass (\d+)/m.exec(txt);
    const fail = /^(?:#|ℹ) fail (\d+)/m.exec(txt);
    if (out.signal) return { recorded: false, detail: `test runner killed by ${out.signal}` };
    if (!pass || !fail) return { recorded: false, detail: "no TAP summary written (runner did not complete)" };
    if (![0, 1].includes(out.code)) return { recorded: false, detail: `unexpected exit code ${out.code}` };
    return { recorded: true, detail: `pass ${pass[1]} fail ${fail[1]}` };
  };
}

const MEAS = join(ROOT, "research/data/measurements");
export const bldAttempts = () =>
  (existsSync(MEAS) ? readdirSync(MEAS) : [])
    .map((f) => /^r1-bld1-a(\d+)\.json$/.exec(f))
    .filter(Boolean)
    .map((m) => ({ n: Number(m[1]), doc: JSON.parse(readFileSync(join(MEAS, m[0]), "utf8")) }))
    .sort((a, b) => a.n - b.n);
const BLD_MAX_ATTEMPTS = 5; // BLD-1 conformance.nextAttempt

export function phase5Steps() {
  const xplatLog = join(ROOT, "research/results/xplat-tests-phase5.log");
  const recorder = join(ROOT, "research/measure/blender/record-blender.mjs");
  const nextAttempt = () => (bldAttempts().at(-1)?.n ?? 0) + 1;
  let lastAttempt = null;
  return {
    bld1: {
      id: "bld1-measure",
      judged: () => bldAttempts().some((a) => a.doc.conformance?.conforming === true),
      preflight: [
        { name: "attempt limit", fn: () => (bldAttempts().length < BLD_MAX_ATTEMPTS ? { ok: true, detail: `${bldAttempts().length} attempts so far` } : { ok: false, detail: `BLD-1 attempt limit ${BLD_MAX_ATTEMPTS} reached; BLD-1 stays not judged` }) },
        {
          name: "recorder preconditions (Blender 4.5.17 binary, BLD-1 registration, scene)",
          fn: () => {
            const r = spawnSync(process.execPath, [recorder, "--check"], { cwd: ROOT, encoding: "utf8", timeout: 120000 });
            return r.status === 0 ? { ok: true, detail: "record-blender --check ok" } : { ok: false, detail: `record-blender --check: ${(r.stdout + r.stderr).slice(0, 300)}` };
          },
        },
      ],
      needsQuiet: true,
      cmd: () => ((lastAttempt = nextAttempt()), [process.execPath, recorder, "--attempt", String(lastAttempt)]),
      stdoutPath: () => join(ROOT, `research/results/bld1-attempt${nextAttempt()}.log`),
      maxRuntimeMs: 4 * 3600 * 1000,
      classify: (out) => {
        const a = bldAttempts().find((x) => x.n === lastAttempt);
        if (out.signal) return { recorded: false, detail: `recorder killed by ${out.signal}` };
        if (out.code !== 0 || !a) return { recorded: false, detail: `recorder exit ${out.code}${a ? "" : ", no recording file"}` };
        return { recorded: true, detail: `a${a.n} conforming=${a.doc.conformance.conforming}${a.doc.outcome?.programFailures?.length ? " program failures: " + a.doc.outcome.programFailures.length : ""}` };
      },
      again: () => {
        const a = bldAttempts().find((x) => x.n === lastAttempt);
        return Boolean(a) && a.doc.conformance?.conforming === false && bldAttempts().length < BLD_MAX_ATTEMPTS;
      },
      maxInvocations: BLD_MAX_ATTEMPTS,
    },
    "bld1-finish": {
      id: "bld1-finish",
      judged: () => existsSync(join(ROOT, "research/results/bld1-evaluation.json")),
      preflight: [{ name: "conforming BLD-1 attempt", fn: () => (bldAttempts().some((a) => a.doc.conformance?.conforming) ? { ok: true, detail: "found" } : { ok: false, detail: "no conforming BLD-1 attempt to evaluate" }) }],
      needsQuiet: false,
      cmd: [process.execPath, join(ROOT, "research/tools/finish-bld1.mjs")],
      stdoutPath: join(ROOT, "research/results/bld1-finish.log"),
      maxRuntimeMs: 20 * 60 * 1000,
      classify: (out) => (out.code === 0 && existsSync(join(ROOT, "research/results/bld1-evaluation.json")) ? { recorded: true, detail: "evaluated and applied" } : { recorded: false, detail: `finish-bld1 exit ${out.code}` }),
    },
    xplat: {
      id: "xplat-tests",
      judged: () => existsSync(xplatLog) && tapClassifier(xplatLog)({ code: 0 }).recorded,
      preflight: [
        { name: "dependencies", fn: checks.dependencies([]) },
        { name: "test files", fn: checks.files(["analysis", "equivalence", "kit"].map((n) => join(ROOT, `research/lab/xplat/tests/${n}.test.mjs`))) },
      ],
      needsQuiet: true,
      cmd: [process.execPath, "--test", "--test-reporter=tap", "research/lab/xplat/tests/"],
      stdoutPath: xplatLog,
      maxRuntimeMs: 20 * 60 * 1000,
      classify: tapClassifier(xplatLog),
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k, d) => {
    const i = process.argv.indexOf(k);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const { externalCpuPercent } = await import("./record-tiles.mjs");
  const all = phase5Steps();
  const names = arg("--steps", "xplat").split(",");
  const steps = names.map((n) => all[n] ?? (console.error(`unknown step ${n}`), process.exit(2)));
  const r = await runQueue({
    steps,
    lockPath: join(ROOT, "research/results/.queue.lock"),
    measuringPath: join(ROOT, "research/results/.measuring"),
    logPath: join(ROOT, "research/results/phase5-queue.log"),
    incidentPath: join(ROOT, "research/results/queue-incidents.jsonl"),
    quietLogPath: join(ROOT, "research/results/phase5-quiet.log"),
    externalCpu: externalCpuPercent,
    quietLimit: 100, // registered EVP-2/DEV-1 precondition, unchanged
    quietChecks: 3,
    quietGapMs: 15000,
    maxSamplesPerPass: 120,
    maxQuietPasses: Number(arg("--passes", "20")),
    deadline: Number(arg("--deadline", String(Math.floor(Date.now() / 1000) + 8 * 3600))) * 1000,
  });
  console.log(JSON.stringify(r));
  process.exit(r.exit);
}
