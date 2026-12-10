#!/usr/bin/env node
// DEV-1 recorder: real tsc runs on the frozen fixture, as registered in research/validation/DEV-1.protocol.json.
//   node research/measure/record-dev.mjs --attempt N
// Refuses to run if the protocol SHA differs from its registration, if the fixture differs from its manifest,
// or if the output file exists. Stops (non-conforming) on battery, low-power mode, external CPU > 100%.
import { Worker } from "node:worker_threads";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { join, relative } from "node:path";
import os from "node:os";
import { ROOT, verifyFixture, toolVersions, runDevJob, deviceIdentity, DEV_SCENARIOS, DEV_PROFILES, DEV_HARNESS_VERSION, tsconfigFor } from "./dev-harness.mjs";
import { powerSource, lowPowerMode, externalCpuPercent } from "./record-tiles.mjs";
import { createRng } from "../../engine/core.mjs";

const WORKER = new URL("../lab/measure/worker.mjs", import.meta.url);
const PROBE = join(ROOT, "research/measure/kernel-probe.mjs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startBackground(n) {
  if (!n) return { stop: async () => [] };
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

/** Background workers are this recorder's own threads, so they are excluded from the external-CPU sum (same pid). */
async function waitForQuiet(limit = 100, maxWaitMs = 60_000) {
  const t0 = Date.now();
  let p = externalCpuPercent();
  while (p > limit && Date.now() - t0 < maxWaitMs) {
    await sleep(5000);
    p = externalCpuPercent();
  }
  return { percent: p, exceeded: p > limit };
}

function probe(profile) {
  const pre = DEV_PROFILES[profile].command;
  const [cmd, ...args] = pre.length ? [...pre, process.execPath, PROBE] : [process.execPath, PROBE];
  return new Promise((res, rej) => {
    let out = "";
    const c = spawn(cmd, args, { stdio: ["ignore", "pipe", "inherit"] });
    c.stdout.on("data", (b) => (out += b));
    c.on("error", rej);
    c.on("close", () => res(JSON.parse(out)));
  });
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

async function main() {
  const attempt = Number(process.argv[process.argv.indexOf("--attempt") + 1] || 1) || 1;
  const protoPath = join(ROOT, "research/validation/DEV-1.protocol.json");
  const bytes = readFileSync(protoPath);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const reg = JSON.parse(readFileSync(join(ROOT, "research/validation/DEV-1.REGISTRATION.json"), "utf8"));
  if (reg.sha256 !== digest) throw Error("DEV-1 protocol changed after registration; refusing to measure");
  const protocol = JSON.parse(bytes);
  const manifest = verifyFixture();
  const session = `dev1-a${attempt}`;
  const out = join(ROOT, "research/data/measurements", `r1-${session}.json`);
  if (existsSync(out)) throw Error(`${relative(ROOT, out)} exists; measurements are never overwritten`);
  const powerBefore = powerSource();
  if (powerBefore.source !== "AC") throw Error("stop condition: not on AC power (" + powerBefore.raw + ")");
  if (lowPowerMode() !== 0) throw Error("stop condition: lowpowermode is not 0");

  const d = protocol.design;
  const reasons = [];
  const startedAt = new Date().toISOString();
  const env = { ...deviceIdentity(), tools: toolVersions(), harness: DEV_HARNESS_VERSION, loadAverageBefore: os.loadavg(), power: "AC" };

  // D4 probe (interleaved, 3 each) — exploratory gate for labeling the clamp profile.
  const probes = [];
  for (let i = 0; i < 3; i++)
    for (const p of d.profiles) {
      const q = await waitForQuiet();
      if (q.exceeded) {
        reasons.push(`stop: external CPU ${q.percent.toFixed(0)}% before probe`);
        break;
      }
      probes.push({ profile: p, ...(await probe(p)), externalCpuBefore: q.percent });
      await sleep(500);
    }

  // Warm-up (untimed for judgment, recorded).
  const warmup = [];
  if (!reasons.length)
    for (const p of d.profiles) {
      const r = await runDevJob("full", p);
      warmup.push({ profile: p, wallSeconds: r.wallSeconds, exitCode: r.exitCode });
    }

  const plan = [];
  for (let rep = 0; rep < d.repetitions; rep++) for (const scenario of d.scenarios) for (const profile of d.profiles) for (const background of d.background) plan.push({ scenario, profile, background, rep });
  const ordered = shuffle(plan, d.orderSeed);
  const runs = [];
  let i = 0;
  for (const cell of ordered) {
    if (reasons.length) break;
    const q = await waitForQuiet();
    if (q.exceeded) {
      reasons.push(`stop: external CPU ${q.percent.toFixed(0)}% > 100% before ${cell.scenario}/${cell.profile}/b${cell.background} rep ${cell.rep}`);
      break;
    }
    const loadBefore = os.loadavg()[0];
    const bg = startBackground(cell.background);
    await bg.start?.();
    const events = [];
    const r = await runDevJob(cell.scenario, cell.profile, { onEvent: (e) => events.push(e) });
    const rounds = await bg.stop();
    if (r.exitCode !== 0) reasons.push(`${cell.scenario} rep ${cell.rep}: tsc exit ${r.exitCode}`);
    runs.push({ ...cell, order: i, loadBefore, externalCpuBefore: q.percent, wallSeconds: r.wallSeconds, firstOutputSeconds: r.firstOutputSeconds, exitCode: r.exitCode, output: r.output, diagnostics: r.diagnostics, phases: r.phases, events, backgroundRounds: rounds, command: r.command, log: r.log });
    process.stdout.write(`\r${++i}/${ordered.length} ${cell.scenario.padEnd(11)} ${cell.profile.padEnd(11)} b${cell.background} ${r.wallSeconds.toFixed(3)} s   `);
    await sleep(d.cooldownMs);
  }
  // Output determinism is part of conformance only as a stop condition (D2 is judged by the evaluator).
  for (const sc of d.scenarios) {
    const hashes = new Set(runs.filter((r) => r.scenario === sc).map((r) => r.output?.sha256));
    if (hashes.size > 1) reasons.push(`${sc}: emitted output differs between runs`);
  }
  const powerAfter = powerSource();
  if (powerAfter.source !== "AC") reasons.push(`power after session: ${powerAfter.source}`);
  if (lowPowerMode() !== 0) reasons.push("lowpowermode changed during session");
  if (runs.length !== ordered.length) reasons.push(`incomplete: ${runs.length}/${ordered.length} runs`);
  env.loadAverageAfter = os.loadavg();
  const doc = {
    schema: "simbly-v3-dev-recording-1",
    device: "R1",
    session,
    attempt,
    protocol: protocol.id,
    protocolSha256: digest,
    startedAt,
    finishedAt: new Date().toISOString(),
    environment: env,
    power: { before: powerBefore, after: powerAfter },
    conformance: { conforming: reasons.length === 0, reasons },
    dataClass: "Directly Measured Data",
    scope: "One reference device (R1). One frozen fixture compiled by one pinned tsc version. Not transferable to other projects, tools, versions or devices.",
    workload: { id: manifest.id, fixtureSha256: manifest.fixtureSha256, totals: manifest.totals, scenarios: Object.fromEntries(d.scenarios.map((s) => [s, { ...DEV_SCENARIOS[s], tsconfig: tsconfigFor(DEV_SCENARIOS[s]) }])) },
    profiles: Object.fromEntries(d.profiles.map((p) => [p, DEV_PROFILES[p]])),
    probes,
    warmup,
    runs,
  };
  // Absolute paths of the temp dir / typeRoots are machine-specific; keep them out of the stored tsconfig.
  for (const s of Object.values(doc.workload.scenarios)) s.tsconfig.compilerOptions.typeRoots = ["<repo>/node_modules/@types"];
  writeFileSync(out, JSON.stringify(doc) + "\n");
  console.log(`\nwrote ${relative(ROOT, out)} · conforming=${doc.conformance.conforming}${reasons.length ? " · " + reasons.join("; ") : ""}`);
}

await main();
