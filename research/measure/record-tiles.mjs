#!/usr/bin/env node
// EVP-1 recorder: runs a registered protocol and keeps PER-TILE start/end times.
// Reuses research/lab/measure/worker.mjs and kernels.mjs unchanged (same code as the v2 reference measurements).
//   node research/measure/record-tiles.mjs research/validation/EVP-1.protocol.json [--attempt 1]
import { Worker } from "node:worker_threads";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import os from "node:os";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WORKER = new URL("../lab/measure/worker.mjs", import.meta.url);
const now = () => performance.timeOrigin + performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
};
export const powerSource = () => {
  const s = sh("pmset", ["-g", "batt"]);
  if (!s) return { source: "Unknown", raw: null };
  return { source: /AC Power/.test(s) ? "AC" : /Battery Power/.test(s) ? "Battery" : "Unknown", raw: s.split("\n").slice(0, 2).join(" | ") };
};

export const lowPowerMode = () => {
  const m = /lowpowermode\s+(\d)/.exec(sh("pmset", ["-g"]) ?? "");
  return m ? Number(m[1]) : null;
};
/** %CPU of every process except this recorder (worker threads belong to this pid). */
export function externalCpuPercent() {
  const out = sh("ps", ["-A", "-o", "pid=,%cpu="]) ?? "";
  let sum = 0;
  for (const line of out.split("\n")) {
    const [pid, cpu] = line.trim().split(/\s+/).map(Number);
    if (pid && pid !== process.pid && Number.isFinite(cpu)) sum += cpu;
  }
  return sum;
}
async function waitForQuiet(limit, maxWaitMs) {
  const t0 = Date.now();
  let p = externalCpuPercent();
  while (p > limit && Date.now() - t0 < maxWaitMs) {
    await sleep(5000);
    p = externalCpuPercent();
  }
  return { percent: p, exceeded: p > limit };
}

function spawn(data) {
  const w = new Worker(WORKER, { workerData: data });
  const ready = new Promise((res, rej) => {
    w.once("error", rej);
    w.on("message", (m) => m.type === "ready" && res());
  });
  const done = new Promise((res, rej) => {
    w.once("error", rej);
    w.on("message", (m) => m.type === "done" && res(m));
  });
  return { w, ready, done };
}

const unitData = (kind, units) => (kind === "stream" ? { kind: "stream", bytes: units.stream.bytes, passes: units.stream.passes } : { kind: "compute", iterations: units[kind].iterations });

export async function runScenarioWithTiles(sc, units, settleMs = 150) {
  const fg = new SharedArrayBuffer(16),
    bg = new SharedArrayBuffer(16);
  const fgCtl = new Int32Array(fg),
    bgCtl = new Int32Array(bg);
  const background = [];
  for (const b of sc.background ?? []) for (let i = 0; i < b.count; i++) background.push(spawn({ role: "background", control: bg, ...unitData(b.kind, units) }));
  const tasks = [];
  for (const t of sc.tasks ?? []) for (let i = 0; i < t.count; i++) tasks.push({ kind: t.kind, ...spawn({ role: "task", control: fg, ...unitData(t.kind, units) }) });
  const pool = [];
  if (sc.pool) {
    Atomics.store(fgCtl, 3, sc.pool.tiles);
    for (let i = 0; i < sc.pool.workers; i++) pool.push(spawn({ role: "pool", control: fg, ...unitData(sc.pool.kind, units) }));
  }
  await Promise.all([...background, ...tasks, ...pool].map((x) => x.ready));
  if (background.length) {
    Atomics.store(bgCtl, 0, 1);
    Atomics.notify(bgCtl, 0);
    await sleep(settleMs);
  }
  const go = now();
  Atomics.store(fgCtl, 0, 1);
  Atomics.notify(fgCtl, 0);
  const taskResults = await Promise.all(tasks.map((t) => t.done));
  const poolResults = await Promise.all(pool.map((p) => p.done));
  Atomics.store(bgCtl, 1, 1);
  const bgResults = await Promise.all(background.map((b) => b.done));
  await Promise.all([...background, ...tasks, ...pool].map((x) => x.w.terminate()));
  const rel = (t) => (t - go) / 1000;
  const out = {
    tasks: taskResults.map((r, i) => ({ kind: tasks[i].kind, start: rel(r.start), end: rel(r.end), checksum: r.checksum })),
    tiles: poolResults.flatMap((p, worker) => p.tiles.map((t) => ({ tile: t.tile, worker, start: rel(t.start), end: rel(t.end), checksum: t.checksum }))).sort((a, b) => a.tile - b.tile),
    backgroundRounds: bgResults.map((r) => r.rounds),
  };
  out.jobSeconds = Math.max(...out.tasks.map((t) => t.end), ...out.tiles.map((t) => t.end), 0);
  return out;
}

function shuffle(a, seed) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

async function main() {
  const protoPath = process.argv[2];
  const attempt = Number(process.argv[process.argv.indexOf("--attempt") + 1] || 1) || 1;
  if (!protoPath) throw Error("usage: record-tiles.mjs <protocol.json> [--attempt N]");
  const bytes = readFileSync(protoPath);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const reg = JSON.parse(readFileSync(protoPath.replace(/\.protocol\.json$/, ".REGISTRATION.json"), "utf8"));
  if (reg.sha256 !== digest) throw Error(`protocol SHA256 ${digest} does not match registration ${reg.sha256}; refusing to measure`);
  const protocol = JSON.parse(bytes);
  const session = `${protocol.sessionPrefix ?? "evp1"}-a${attempt}`;
  const out = join(ROOT, "research/data/measurements", `r1-${session}.json`);
  if (existsSync(out)) throw Error(`${relative(ROOT, out)} exists; measurements are never overwritten (use a new --attempt)`);
  const m = protocol.measurement;
  const powerBefore = powerSource();
  if (powerBefore.source === "Battery") throw Error("stop condition: running on battery power (" + powerBefore.raw + ")");
  const pre = m.preconditions ?? null;
  if (pre && lowPowerMode() !== 0) throw Error("stop condition: lowpowermode is not 0");
  const env = {
    identity: `${sh("sysctl", ["-n", "hw.model"])} · ${sh("sysctl", ["-n", "machdep.cpu.brand_string"])} · ${sh("sw_vers", ["-productName"])} ${sh("sw_vers", ["-productVersion"])} · Node ${process.version}`,
    performanceCores: Number(sh("sysctl", ["-n", "hw.perflevel0.physicalcpu"])),
    efficiencyCores: Number(sh("sysctl", ["-n", "hw.perflevel1.physicalcpu"])),
    memoryBytes: os.totalmem(),
    loadAverageBefore: os.loadavg(),
    power: "AC",
    runtime: "Node worker_threads",
  };
  const plan = [];
  for (let r = 0; r < m.repetitions; r++) for (const sc of m.scenarios) plan.push({ sc, rep: r });
  const ordered = shuffle(plan, m.orderSeed);
  const runs = [];
  const startedAt = new Date().toISOString();
  const reasons = [];
  let i = 0;
  for (const { sc, rep } of ordered) {
    const loadBefore = os.loadavg()[0];
    let externalCpu = null;
    if (pre) {
      externalCpu = await waitForQuiet(100, 60_000);
      if (externalCpu.exceeded) {
        reasons.push(`stop: external CPU ${externalCpu.percent.toFixed(0)}% > 100% before ${sc.id} rep ${rep}`);
        break;
      }
    }
    const r = await runScenarioWithTiles(sc, m.units, m.backgroundSettleMs);
    if (sc.pool && r.tiles.length !== sc.pool.tiles) reasons.push(`${sc.id} rep ${rep}: ${r.tiles.length} tiles`);
    if (r.tiles.some((t) => t.checksum !== m.expectedTileChecksum)) reasons.push(`${sc.id} rep ${rep}: tile checksum mismatch`);
    runs.push({ scenario: sc.id, rep, order: i, loadBefore, externalCpuBefore: externalCpu?.percent ?? null, jobSeconds: r.jobSeconds, tiles: r.tiles, tasks: r.tasks, backgroundRounds: r.backgroundRounds });
    process.stdout.write(`\r${++i}/${ordered.length} ${sc.id.padEnd(10)} ${r.jobSeconds.toFixed(3)} s   `);
    await sleep(m.cooldownMs);
  }
  const powerAfter = powerSource();
  if (powerAfter.source !== "AC") reasons.push(`power after session: ${powerAfter.source}`);
  if (pre && lowPowerMode() !== 0) reasons.push("lowpowermode changed during session");
  if (runs.length !== ordered.length) reasons.push(`incomplete: ${runs.length}/${ordered.length} runs`);
  env.loadAverageAfter = os.loadavg();
  const doc = {
    schema: "simbly-v3-tile-recording-1",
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
    scope: "One reference device (R1). Self-authored kernels. Not transferable to other CPUs or real programs.",
    scenarios: m.scenarios.map(({ id, judged }) => ({ id, judged })),
    runs,
  };
  writeFileSync(out, JSON.stringify(doc) + "\n");
  console.log(`\nwrote ${relative(ROOT, out)} · conforming=${doc.conformance.conforming}${reasons.length ? " · " + reasons.join("; ") : ""}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
