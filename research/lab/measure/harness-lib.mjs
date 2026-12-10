// Simbly 2.0 feasibility measurement library (scenario runner, environment capture).
import { Worker } from "node:worker_threads";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import { createHash } from "node:crypto";

const WORKER = new URL("./worker.mjs", import.meta.url);
const now = () => performance.timeOrigin + performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

function unitData(spec, units) {
  if (spec.kind === "stream")
    return {
      kind: "stream",
      bytes: units.stream.bytes,
      passes: units.stream.passes,
    };
  // "tile" is a smaller compute unit used by render-like job pools.
  return { kind: "compute", iterations: units[spec.kind].iterations };
}

/** Runs one scenario once. Returns raw timings relative to the foreground go signal. */
export async function runScenario(sc, units) {
  const fg = new SharedArrayBuffer(16),
    bg = new SharedArrayBuffer(16);
  const fgCtl = new Int32Array(fg),
    bgCtl = new Int32Array(bg);
  const background = [];
  for (const b of sc.background ?? [])
    for (let i = 0; i < b.count; i++)
      background.push(
        spawn({ role: "background", control: bg, ...unitData(b, units) }),
      );
  const tasks = [];
  for (const t of sc.tasks ?? [])
    for (let i = 0; i < t.count; i++)
      tasks.push({
        kind: t.kind,
        ...spawn({ role: "task", control: fg, ...unitData(t, units) }),
      });
  const pool = [];
  if (sc.pool) {
    Atomics.store(fgCtl, 3, sc.pool.tiles);
    for (let i = 0; i < sc.pool.workers; i++)
      pool.push(
        spawn({ role: "pool", control: fg, ...unitData(sc.pool, units) }),
      );
  }
  await Promise.all([...background, ...tasks, ...pool].map((x) => x.ready));
  if (background.length) {
    Atomics.store(bgCtl, 0, 1);
    Atomics.notify(bgCtl, 0);
    await sleep(150); // background reaches steady state before the foreground starts
  }
  const go = now();
  Atomics.store(fgCtl, 0, 1);
  Atomics.notify(fgCtl, 0);
  const taskResults = await Promise.all(tasks.map((t) => t.done));
  const poolResults = await Promise.all(pool.map((p) => p.done));
  Atomics.store(bgCtl, 1, 1);
  const bgResults = await Promise.all(background.map((b) => b.done));
  await Promise.all(
    [...background, ...tasks, ...pool].map((x) => x.w.terminate()),
  );
  const rel = (t) => (t - go) / 1000;
  const out = {
    tasks: taskResults.map((r, i) => ({
      kind: tasks[i].kind,
      start: rel(r.start),
      end: rel(r.end),
      duration: (r.end - r.start) / 1000,
      checksum: r.checksum,
    })),
    backgroundRounds: bgResults.map((r) => r.rounds),
  };
  if (sc.pool) {
    const tiles = poolResults.flatMap((p) => p.tiles);
    out.pool = {
      tiles: tiles.length,
      jobSeconds: Math.max(...tiles.map((t) => rel(t.end))),
      meanTileSeconds:
        tiles.reduce((a, t) => a + (t.end - t.start), 0) / tiles.length / 1000,
    };
  }
  out.makespan = Math.max(
    ...out.tasks.map((t) => t.end),
    out.pool?.jobSeconds ?? 0,
  );
  return out;
}

// Seeded shuffle (mulberry32) so scenario order is reproducible but not systematic.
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

function sh(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}
function environment() {
  return {
    model: sh("sysctl", ["-n", "hw.model"]),
    cpu: sh("sysctl", ["-n", "machdep.cpu.brand_string"]),
    performanceCores: Number(sh("sysctl", ["-n", "hw.perflevel0.physicalcpu"])),
    efficiencyCores: Number(sh("sysctl", ["-n", "hw.perflevel1.physicalcpu"])),
    memoryBytes: os.totalmem(),
    os: `${sh("sw_vers", ["-productName"])} ${sh("sw_vers", ["-productVersion"])} (${sh("sw_vers", ["-buildVersion"])})`,
    node: process.version,
    power: sh("pmset", ["-g", "batt"])?.split("\n")[0] ?? null,
    loadAverage: os.loadavg(),
    thermalNote:
      "Fanless MacBook Air class device if model is Mac14,2; sustained load may throttle.",
  };
}

export async function calibrate() {
  const units = {
    compute: { iterations: 200_000_000 },
    stream: { bytes: 64 * 1024 * 1024, passes: 8 },
  };
  for (const kind of ["compute", "stream"]) {
    const xs = [];
    for (let i = 0; i < 3; i++) {
      const r = await runScenario({ tasks: [{ kind, count: 1 }] }, units);
      xs.push(r.tasks[0].duration.toFixed(3));
    }
    console.log(kind, JSON.stringify(units[kind]), xs.join(" "));
  }
}

export async function run(protocolPath, outPath) {
  const protocolBytes = readFileSync(protocolPath);
  const protocol = JSON.parse(protocolBytes);
  const env = { before: environment() };
  const plan = [];
  for (let r = 0; r < protocol.repetitions; r++)
    for (const sc of protocol.scenarios) plan.push({ sc, rep: r });
  const ordered = shuffle(plan, protocol.orderSeed);
  const runs = [];
  const started = new Date().toISOString();
  let i = 0;
  for (const { sc, rep } of ordered) {
    const loadBefore = os.loadavg()[0];
    const result = await runScenario(sc, protocol.units);
    runs.push({ scenario: sc.id, rep, order: i, loadBefore, ...result });
    process.stdout.write(
      `\r${++i}/${ordered.length} ${sc.id.padEnd(22)} ${result.makespan.toFixed(3)}s   `,
    );
    await sleep(protocol.cooldownMs);
  }
  env.after = environment();
  const out = {
    schema: "simbly-v2-measurement-1",
    protocol: protocol.id,
    protocolSha256: createHash("sha256").update(protocolBytes).digest("hex"),
    startedAt: started,
    finishedAt: new Date().toISOString(),
    environment: env,
    dataClass: "Directly Measured Data",
    scope:
      "One development machine. Synthetic controlled kernels only. Not transferable to other CPUs/GPUs or to real applications without separate evidence.",
    runs,
  };
  writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
  console.log(`\nwrote ${outPath} (${runs.length} runs)`);
}

