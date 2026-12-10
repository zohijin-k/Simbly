#!/usr/bin/env node
// BLD-1 recorder: real Blender Cycles CPU renders of the self-authored scene, as registered in
// research/validation/BLD-1.protocol.json (only a DRAFT exists today: research/validation/BLD-1.protocol.draft.json).
//   node research/measure/blender/record-blender.mjs --attempt N        # measure (refuses unless every precondition holds)
//   node research/measure/blender/record-blender.mjs --check            # report preconditions only, run nothing
//
// Refuses (exit 2, nothing written) when: no Blender binary is found (nothing is ever installed), BLD-1 is not
// registered or its SHA differs from the registration, the detected Blender version / binary SHA differ from the
// registered ones, the scene differs from its manifest, or the output file exists.
// Stops (non-conforming) on battery, low-power mode, external CPU > 100% (same rule as DEV-1).
import { Worker } from "node:worker_threads";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { detectBlender, verifyScene, runJob, BLENDER_PRESETS, BLENDER_FIXED_SETTINGS, BLENDER_ADAPTER_VERSION, PROGRESS_RULE, BLENDER_WORKLOAD_ID } from "./adapter.mjs";
import { ROOT, deviceIdentity } from "../dev-harness.mjs";
import { powerSource, lowPowerMode, externalCpuPercent } from "../record-tiles.mjs";
import { createRng } from "../../../engine/core.mjs";

const WORKER = new URL("../../lab/measure/worker.mjs", import.meta.url);
const SCENE_DIR = join(ROOT, "research/workloads/blender-scene");
const PROTOCOL = join(ROOT, "research/validation/BLD-1.protocol.json");
const REGISTRATION = join(ROOT, "research/validation/BLD-1.REGISTRATION.json");
const DRAFT = join(ROOT, "research/validation/BLD-1.protocol.draft.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EXIT_REFUSED = 2;

function refuse(msg) {
  console.error(`BLD-1 recorder refused: ${msg}`);
  process.exit(EXIT_REFUSED);
}

function startBackground(n) {
  if (!n) return { start: async () => {}, stop: async () => [] };
  const ctl = new SharedArrayBuffer(16);
  const c = new Int32Array(ctl);
  const ws = Array.from({ length: n }, () => {
    const w = new Worker(WORKER, { workerData: { role: "background", control: ctl, kind: "compute", iterations: 330_000_000 } });
    const ready = new Promise((r) => w.on("message", (m) => m.type === "ready" && r()));
    const done = new Promise((r) => w.on("message", (m) => m.type === "done" && r(m)));
    return { w, ready, done };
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

/** Background workers are this recorder's own threads (same pid), so they are excluded. Blender is not running between runs. */
async function waitForQuiet(limit = 100, maxWaitMs = 60_000) {
  const t0 = Date.now();
  let p = externalCpuPercent();
  while (p > limit && Date.now() - t0 < maxWaitMs) {
    await sleep(5000);
    p = externalCpuPercent();
  }
  return { percent: p, exceeded: p > limit };
}

function shuffle(a, seed) {
  const rnd = createRng(seed);
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/** Every refusal condition that can be checked without running anything. */
export function preconditions({ blender = detectBlender() } = {}) {
  const problems = [];
  if (!blender.found) problems.push("Blender not found (searched: " + blender.searched.join(", ") + "). Nothing is installed by Simbly; owner approval is required to install an official Blender build.");
  else if (!blender.usable) problems.push("Blender binary found but not usable: " + (blender.error ?? "unknown error"));
  let protocol = null,
    digest = null;
  if (!existsSync(PROTOCOL) || !existsSync(REGISTRATION)) problems.push(`BLD-1 is not registered (only the draft ${relative(ROOT, DRAFT)} exists). Registration happens after owner approval and before the first measurement.`);
  else {
    const bytes = readFileSync(PROTOCOL);
    digest = createHash("sha256").update(bytes).digest("hex");
    const reg = JSON.parse(readFileSync(REGISTRATION, "utf8"));
    if (reg.sha256 !== digest) problems.push("BLD-1 protocol changed after registration");
    protocol = JSON.parse(bytes);
    const pin = protocol.workload?.blender ?? {};
    if (!pin.version || !pin.binarySha256) problems.push("registered protocol does not pin a Blender version and binary SHA256");
    else if (blender.usable && (pin.version !== blender.version || pin.binarySha256 !== blender.sha256)) problems.push(`detected Blender ${blender.version} (${blender.sha256?.slice(0, 12)}…) differs from registered ${pin.version} (${pin.binarySha256.slice(0, 12)}…)`);
  }
  let scene = null;
  try {
    scene = verifyScene(SCENE_DIR);
  } catch (e) {
    problems.push(e.message);
  }
  return { ok: problems.length === 0, problems, blender, protocol, protocolSha256: digest, scene };
}

async function main() {
  const argv = process.argv.slice(2);
  // Blender first: without a binary nothing else matters, and nothing is ever installed.
  const blender = detectBlender();
  if (!blender.found) refuse("Blender not found. Install an official Blender build only after owner approval, then register BLD-1. Searched: " + blender.searched.join(", "));
  const pre = preconditions({ blender });
  if (argv.includes("--check")) {
    console.log(JSON.stringify({ ok: pre.ok, problems: pre.problems, blender: { ...blender, path: blender.path ? "<detected>" : null } }, null, 1));
    process.exit(pre.ok ? 0 : EXIT_REFUSED);
  }
  if (!pre.ok) refuse(pre.problems.join(" | "));
  const ai = argv.indexOf("--attempt");
  const attempt = ai >= 0 ? Number(argv[ai + 1]) : NaN;
  if (!Number.isInteger(attempt) || attempt < 1) refuse("usage: record-blender.mjs --attempt N (N >= 1)");
  const { protocol, protocolSha256, scene } = pre;
  const session = `bld1-a${attempt}`;
  const out = join(ROOT, "research/data/measurements", `r1-${session}.json`);
  const outputsDir = join(ROOT, "research/data/measurements", `r1-${session}-outputs`);
  if (existsSync(out) || existsSync(outputsDir)) refuse(`${relative(ROOT, out)} exists; measurements are never overwritten`);
  const powerBefore = powerSource();
  if (powerBefore.source !== "AC") refuse("stop condition: not on AC power (" + powerBefore.raw + ")");
  if (lowPowerMode() !== 0) refuse("stop condition: lowpowermode is not 0");

  const d = protocol.design;
  for (const p of d.presets) if (!BLENDER_PRESETS[p]) refuse(`protocol preset ${p} is not an adapter preset`);
  const scenePath = join(SCENE_DIR, "scene.py");
  const timeoutMs = (d.perRunTimeoutSeconds ?? 900) * 1000;
  // Phase 5 (before registration): conformance = ENVIRONMENT only (power, low-power mode, external CPU).
  // Blender/output failures are RESULTS of a conforming attempt (judged under B2), never a reason to try again.
  const reasons = []; // environment → non-conforming (the registered rule allows the next attempt)
  const failures = []; // program/output → recorded and judged; the session stops, the attempt stays conforming
  const startedAt = new Date().toISOString();
  const env = { ...deviceIdentity(), node: process.version, loadAverageBefore: os.loadavg(), power: "AC" };
  const blenderMeta = { version: blender.version, versionLine: blender.versionLine, buildHash: blender.buildHash, buildDate: blender.buildDate, buildPlatform: blender.buildPlatform, binarySha256: blender.sha256, binaryBytes: blender.bytes, source: blender.source };

  const warmup = [];
  {
    const q = await waitForQuiet();
    if (q.exceeded) reasons.push(`stop: external CPU ${q.percent.toFixed(0)}% before warm-up`);
    else {
      const r = await runJob({ preset: d.presets[0] }, { blenderPath: blender.path, scenePath, timeoutMs });
      warmup.push({ preset: d.presets[0], wallSeconds: r.wallSeconds, exitCode: r.exitCode, outputSha256: r.output?.sha256 ?? null });
      if (r.exitCode !== 0) failures.push(`warm-up: Blender exit ${r.exitCode}${r.timedOut ? " (timeout)" : ""}`);
    }
  }

  const plan = [];
  for (let rep = 0; rep < d.repetitions; rep++) for (const preset of d.presets) for (const profile of d.profiles) for (const background of d.background) plan.push({ preset, profile, background, rep });
  const ordered = shuffle(plan, d.orderSeed);
  const runs = [];
  const kept = new Set();
  mkdirSync(outputsDir, { recursive: true });
  let i = 0;
  for (const cell of ordered) {
    if (reasons.length || failures.length) break;
    const q = await waitForQuiet();
    if (q.exceeded) {
      reasons.push(`stop: external CPU ${q.percent.toFixed(0)}% > 100% before ${cell.preset}/b${cell.background} rep ${cell.rep}`);
      break;
    }
    const loadBefore = os.loadavg()[0];
    const bg = startBackground(cell.background);
    await bg.start();
    const keepOutputAs = kept.has(cell.preset) ? null : join(outputsDir, `${cell.preset}.png`);
    const r = await runJob({ preset: cell.preset }, { blenderPath: blender.path, scenePath, timeoutMs, keepOutputAs });
    const rounds = await bg.stop();
    if (keepOutputAs && r.output) kept.add(cell.preset);
    if (r.exitCode !== 0) failures.push(`${cell.preset} rep ${cell.rep}: Blender exit ${r.exitCode}${r.timedOut ? " (timeout)" : ""}`);
    else if (!r.output?.decoded || !r.output.sizeMatchesPreset) failures.push(`${cell.preset} rep ${cell.rep}: output PNG missing, undecodable or wrong size`);
    runs.push({ ...cell, order: i, loadBefore, externalCpuBefore: q.percent, backgroundRounds: rounds, ...r });
    process.stdout.write(`\r${++i}/${ordered.length} ${cell.preset.padEnd(12)} b${cell.background} ${r.wallSeconds.toFixed(2)} s ${r.progress.mode}   `);
    await sleep(d.cooldownMs);
  }
  for (const p of d.presets) {
    const hashes = new Set(runs.filter((r) => r.preset === p).map((r) => r.output?.sha256));
    if (hashes.size > 1) failures.push(`${p}: output PNG differs between runs`);
  }
  const powerAfter = powerSource();
  if (powerAfter.source !== "AC") reasons.push(`power after session: ${powerAfter.source}`);
  if (lowPowerMode() !== 0) reasons.push("lowpowermode changed during session");
  if (runs.length !== ordered.length && !reasons.length) failures.push(`incomplete after a program failure: ${runs.length}/${ordered.length} runs`);
  else if (runs.length !== ordered.length) reasons.push(`incomplete: ${runs.length}/${ordered.length} runs`);
  env.loadAverageAfter = os.loadavg();
  const doc = {
    schema: "simbly-v3-blender-recording-1",
    device: "R1",
    session,
    attempt,
    protocol: protocol.id,
    protocolSha256,
    startedAt,
    finishedAt: new Date().toISOString(),
    environment: env,
    power: { before: powerBefore, after: powerAfter },
    conformance: { conforming: reasons.length === 0, reasons, definition: "environment preconditions held for the whole session (power AC, low-power mode 0, external CPU <= 100% before every run)" },
    outcome: { programFailures: failures, note: failures.length ? "Blender/output failure inside a conforming attempt: judged as recorded (B2), never retried" : "no program failure" },
    dataClass: "Directly Measured Data",
    scope: "One reference device (R1). One self-authored procedural scene rendered by one pinned Blender build with Cycles on CPU. Not transferable to other scenes, versions, GPU/Eevee or devices.",
    workload: { id: BLENDER_WORKLOAD_ID, sceneSha256: scene.sceneSha256, sceneFiles: scene.files, presets: Object.fromEntries(d.presets.map((p) => [p, BLENDER_PRESETS[p]])), fixedSettings: BLENDER_FIXED_SETTINGS, device: "CPU", engine: "CYCLES" },
    blender: blenderMeta,
    adapter: BLENDER_ADAPTER_VERSION,
    progressRule: PROGRESS_RULE,
    outputsDir: relative(ROOT, outputsDir),
    warmup,
    runs,
  };
  writeFileSync(out, JSON.stringify(doc) + "\n");
  console.log(`\nwrote ${relative(ROOT, out)} · conforming=${doc.conformance.conforming}${reasons.length ? " · " + reasons.join("; ") : ""}${failures.length ? " · program failures: " + failures.join("; ") : ""}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();
