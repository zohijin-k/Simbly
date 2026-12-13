#!/usr/bin/env node
// EVP-3 browser run (registered: research/validation/EVP-3.protocol.json). A separate input-latency measurement.
// It does not re-judge or replace EVP-1 V6. This is a NEW runner written from run-fx1.mjs / run-fx2.mjs;
// it is not the code that ran the EVP-1 browser measurement (that code is not in this repository).
//   node research/validation/run-evp3.mjs --check   setup + input counting only: reads no latency value, writes no result
//   node research/validation/run-evp3.mjs           the invocation (waits for a quiet machine, then measures once)
import { chromium } from "@playwright/test";
import { appendFileSync, existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import os from "node:os";
import { join } from "node:path";
import { startServer } from "../../server.mjs";
import { ROOT } from "../../tests/helpers.mjs";
import { meanFrameMs } from "../../engine/frame-engine.mjs";
import { externalCpuPercent } from "../measure/record-tiles.mjs";

const CHECK = process.argv.includes("--check");
const proto = readFileSync(join(ROOT, "research/validation/EVP-3.protocol.json"));
const reg = JSON.parse(readFileSync(join(ROOT, "research/validation/EVP-3.REGISTRATION.json"), "utf8"));
const sha = createHash("sha256").update(proto).digest("hex");
if (sha !== reg.sha256) throw Error("EVP-3 protocol changed after registration; refusing to run");
const P = JSON.parse(proto.toString("utf8"));
const CONDITIONS = P.conditions.lanes.map((l) => l.id);
const INPUTS = P.conditions.inputsPerCondition;

const RES = join(ROOT, "research/results");
const judgedPath = join(RES, "evp3-browser-run1.json");
const checksPath = join(RES, "evp3-runner-checks.jsonl");
const lockPath = join(RES, ".measuring");
const noVerdict = () => readdirSync(RES).filter((f) => /^evp3-invocation-\d+-no-verdict\.json$/.test(f)).sort();
if (existsSync(judgedPath)) {
  console.error("EVP-3 already has its judged run (research/results/evp3-browser-run1.json); later invocations are refused.");
  process.exit(2);
}
if (!CHECK && noVerdict().length >= 2) {
  console.error("EVP-3: two invocations ended without a verdict; L1 stays not judged (registered limit).");
  process.exit(2);
}
const invocation = noVerdict().length + 1;

const PORT = 4321;
const BASE = `http://127.0.0.1:${PORT}/research/`;
const MAX_SETUP = 3;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
};
const onAc = () => /AC Power/.test(sh("pmset", ["-g", "batt"]) ?? "");
class NoVerdict extends Error {}

// Precondition (registered): AC power, and external CPU <= 100% on 3 consecutive checks 15 s apart, within 30 minutes.
async function quiet() {
  const log = [];
  const t0 = Date.now();
  let streak = 0;
  while (Date.now() - t0 < 30 * 60_000) {
    const percent = externalCpuPercent();
    log.push({ at: new Date().toISOString(), externalCpu: Math.round(percent) });
    streak = percent <= 100 ? streak + 1 : 0;
    if (streak >= 3) return { ok: true, log };
    await wait(15_000);
  }
  return { ok: false, log };
}

const setupLog = [];
let page;
// Before the script only the lane ids and the input count are read from the page.
const published = () =>
  page.evaluate(() => {
    const s = JSON.parse(document.querySelector(".frame-stage").dataset.frameStats);
    return { laneIds: s.lanes.map((l) => l.condition.id), inputEvents: s.inputEvents };
  });

async function open() {
  for (let attempt = 1; attempt <= MAX_SETUP; attempt++) {
    await page.goto(BASE + "#/studio/frame-experience");
    await page.waitForSelector("html[data-ready=true]");
    await page.evaluate((conditions) => {
      const s = JSON.parse(localStorage.getItem("simbly.v3.state.2") ?? "{}");
      localStorage.setItem("simbly.v3.state.2", JSON.stringify({ ...s, frameConditions: conditions, frameView: "side" }));
    }, CONDITIONS);
    await page.reload();
    await page.waitForSelector("html[data-ready=true]");
    await page.waitForFunction(
      () => {
        const raw = document.querySelector(".frame-stage")?.dataset.frameStats;
        return raw && JSON.parse(raw).display;
      },
      null,
      { timeout: 10_000 },
    );
    const got = (await published()).laneIds;
    const ok = JSON.stringify(got) === JSON.stringify(CONDITIONS);
    setupLog.push({ attempt, expected: CONDITIONS, got, ok });
    if (ok) return;
  }
  throw new NoVerdict(`setup could not be verified after ${MAX_SETUP} attempts`);
}

/** Focus the first scene (logs no input) and confirm that nothing has been logged yet. */
async function focusScene() {
  const scene = page.locator(".frame-stage canvas.scene").first();
  await scene.focus();
  const focused = await scene.evaluate((el) => document.activeElement === el);
  if (!focused) throw new NoVerdict("the scene canvas did not take focus");
  const before = (await published()).inputEvents;
  if (before !== 0) throw new NoVerdict(`the page had ${before} logged inputs before the script`);
}

/** n key presses, alternating KeyA and KeyD: keydown, 160 ms, keyup, 140 ms. Each keydown and keyup is one input. */
async function presses(n) {
  for (let k = 0; k < n; k++) {
    const key = k % 2 ? "KeyD" : "KeyA";
    await page.keyboard.down(key);
    await wait(160);
    await page.keyboard.up(key);
    await wait(140);
  }
}

/**
 * Poll the published statistics until every lane has `expected` latency samples (at most 5 s).
 * Only counts leave the page until they are complete; the full snapshot is returned with `withSnapshot` alone.
 */
async function waitForCounts(expected, withSnapshot) {
  const t0 = Date.now();
  let counts = null;
  while (Date.now() - t0 < 5000) {
    const r = await page.evaluate(
      ([n, full]) => {
        const s = JSON.parse(document.querySelector(".frame-stage").dataset.frameStats);
        const counts = { inputEvents: s.inputEvents, latencySamples: s.lanes.map((l) => l.stats.inputLatencySamples) };
        const complete = counts.inputEvents === n && counts.latencySamples.every((x) => x === n);
        return { counts, complete, snapshot: complete && full ? s : null };
      },
      [expected, withSnapshot],
    );
    counts = r.counts;
    if (r.complete) return r;
    await wait(100);
  }
  throw new NoVerdict(`expected ${expected} logged inputs and ${expected} latency samples per lane, got ${JSON.stringify(counts)}`);
}

async function withBrowser(fn) {
  const server = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: "light" });
    page = await ctx.newPage();
    return await fn(browser);
  } finally {
    await browser.close();
    server.close();
  }
}

// ---------------------------------------------------------------- check: setup + input counting, no latency value
if (CHECK) {
  const rec = { at: new Date().toISOString(), ok: false };
  try {
    await withBrowser(async () => {
      await open();
      await focusScene();
      await presses(2);
      const { counts } = await waitForCounts(4, false);
      Object.assign(rec, { ok: true, laneIds: setupLog.at(-1).got, setupAttempts: setupLog.length, ...counts });
    });
  } catch (e) {
    rec.error = String(e.message ?? e).slice(0, 300);
  }
  appendFileSync(checksPath, JSON.stringify(rec) + "\n");
  console.log("EVP-3 runner check:", JSON.stringify(rec));
  process.exit(rec.ok ? 0 : 1);
}

// ---------------------------------------------------------------- the invocation
if (!onAc()) {
  console.error("EVP-3: not on AC power; the browser is not started and this is not an invocation.");
  process.exit(4);
}
const q = await quiet();
if (!q.ok) {
  console.error("EVP-3: the machine did not become quiet within 30 minutes; the browser is not started and this is not an invocation.");
  process.exit(4);
}

const out = {
  schema: "simbly-v3-evp3-run-1",
  protocol: { id: P.id, sha256: sha },
  invocation,
  runner: "research/validation/run-evp3.mjs — a new runner written from run-fx1.mjs / run-fx2.mjs; NOT the code that ran the EVP-1 browser measurement",
  ranAt: new Date().toISOString(),
  environment: {
    hwModel: sh("sysctl", ["-n", "hw.model"]),
    platform: `${os.platform()} ${os.release()}`,
    headless: true,
    viewport: "1280x900, devicePixelRatio 1",
    acPower: true,
    gitCommit: sh("git", ["-C", ROOT, "rev-parse", "HEAD"]),
    quietChecks: q.log,
    externalCpuBefore: externalCpuPercent(),
    loadAverageBefore: os.loadavg(),
  },
  runnerChecks: existsSync(checksPath) ? readFileSync(checksPath, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [],
  earlierInvocationsWithoutVerdict: noVerdict(),
  setupAttempts: setupLog,
  input: { keyPresses: INPUTS / 2, keys: "KeyA, KeyD alternating", holdMs: 160, gapMs: 140, expectedLoggedInputs: INPUTS },
};

let failure = null;
writeFileSync(lockPath, "evp3\n");
try {
  await withBrowser(async (browser) => {
    out.environment.chromium = browser.version();
    await open();
    await focusScene();
    await wait(1000);
    out.input.startedAt = new Date().toISOString();
    await presses(INPUTS / 2);
    out.input.endedAt = new Date().toISOString();
    const { snapshot: s } = await waitForCounts(INPUTS, true);
    out.display = s.display;
    out.browser = s.browser;
    out.inputEvents = s.inputEvents;
    out.lanes = s.lanes.map((l) => ({
      id: l.condition.id,
      addedLatencyMs: l.condition.latencyMs,
      meanFrameMs: meanFrameMs(l.condition),
      latencyMedianMs: l.stats.inputLatencyMedianMs,
      latencySamples: l.stats.inputLatencySamples,
      presentedIntervalMeanMs: l.stats.presentedIntervalMeanMs,
      presentedIntervalMedianMs: l.stats.presentedIntervalMedianMs,
      representable: l.representability?.representable ?? null,
      inputFingerprint: l.inputFingerprint,
    }));
  });
} catch (e) {
  failure = { kind: e instanceof NoVerdict ? "no-verdict" : "runner-error", cause: String(e.message ?? e).slice(0, 300) };
} finally {
  out.environment.loadAverageAfter = os.loadavg();
  out.environment.externalCpuAfter = externalCpuPercent();
  try {
    unlinkSync(lockPath);
  } catch {}
}

if (failure) {
  // No verdict: the cause is kept, and no latency value is stored.
  for (const k of ["display", "browser", "inputEvents", "lanes"]) delete out[k];
  out.verdict = "NO-VERDICT";
  out.noVerdict = failure;
  const p = join(RES, `evp3-invocation-${invocation}-no-verdict.json`);
  writeFileSync(p, JSON.stringify(out, null, 1) + "\n", { flag: "wx" });
  console.log(`EVP-3 invocation ${invocation}: NO VERDICT (${failure.cause}) → ${p}`);
  process.exit(3);
}
writeFileSync(judgedPath, JSON.stringify(out, null, 1) + "\n", { flag: "wx" });
console.log(`EVP-3 invocation ${invocation}: measured → ${judgedPath} (judge with research/validation/evaluate-evp3.mjs)`);
