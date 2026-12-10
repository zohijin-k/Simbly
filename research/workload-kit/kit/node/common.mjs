// Shared helpers for the Simbly v3 workload kit (adapted copy of research/lab/xplat/kit/node/common.mjs:
// same shuffle, CPU sampling, sanitizer and PII patterns; new KIT_VERSION and workload plan helpers).
// No dependencies outside the Node standard library.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";
import { execFileSync } from "node:child_process";

export const KIT_VERSION = "simbly-v3-workload-kit-0.2.0";

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
export const sha256File = (p) => sha256(readFileSync(p));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const median = (a) => {
  const s = [...a].sort((x, y) => x - y),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
export const cv = (a) => {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) / m;
};

/**
 * Same seeded Fisher-Yates (mulberry32) as research/lab/measure/harness-lib.mjs.
 * harness-lib does not export it, so it is reproduced here and verified against
 * the recorded Mac run order in research/lab/xplat/tests/equivalence.test.mjs.
 */
export function shuffle(a, seed) {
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

/** Ordered (scenario id, rep) plan exactly as harness-lib run() builds it. */
export function sessionPlan(protocol, seed) {
  const plan = [];
  for (let r = 0; r < protocol.repetitions; r++)
    for (const sc of protocol.scenarios) plan.push({ sc, rep: r });
  return shuffle(plan, seed);
}

/** Threads a scenario starts: foreground tasks + pool workers + background threads. */
export function scenarioThreads(sc) {
  const t = (sc.tasks ?? []).reduce((a, x) => a + x.count, 0);
  const b = (sc.background ?? []).reduce((a, x) => a + x.count, 0);
  return t + (sc.pool?.workers ?? 0) + b;
}

/** Busy fraction of all logical CPUs between two os.cpus() snapshots. */
export function cpuSnapshot() {
  return os.cpus().map((c) => ({ ...c.times }));
}
export function busyFraction(a, b) {
  if (!a || !b || a.length !== b.length) return null;
  let idle = 0,
    total = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (k) => b[i][k] - a[i][k];
    const tot = d("user") + d("nice") + d("sys") + d("idle") + d("irq");
    idle += d("idle");
    total += tot;
  }
  return total > 0 ? Math.max(0, Math.min(1, 1 - idle / total)) : null;
}

/**
 * Remove personal identifiers from free text (error messages, tool output):
 * home directory, user name, host name and absolute user paths.
 */
export function sanitize(text) {
  if (text == null) return text;
  let s = String(text);
  const repl = [[process.cwd(), "<kit>"]]; // longest first: the kit folder lives under the home folder
  try {
    repl.push([os.homedir(), "~"]);
  } catch {}
  try {
    const u = os.userInfo().username;
    if (u && u.length >= 3) repl.push([u, "<user>"]);
  } catch {}
  try {
    const h = os.hostname();
    if (h && h.length >= 4) repl.push([h, "<host>"]);
  } catch {}
  for (const [a, b] of repl) if (a) s = s.split(a).join(b);
  s = s.replace(/[A-Za-z]:\\Users\\[^\\"\s]+/gi, "<userdir>");
  s = s.replace(/\/(Users|home)\/[^/"\s]+/g, "/<userdir>");
  return s;
}

/** Patterns that must never appear in a result package. */
export const PII_PATTERNS = [
  { name: "windows-user-path", re: /[A-Za-z]:(\\\\|\\)Users(\\\\|\\)(?!<)/i },
  { name: "posix-user-path", re: /\/(Users|home)\/(?!<)[A-Za-z0-9._-]+/ },
];

/**
 * Available physical memory (bytes), platform adapter.
 * win32/linux: os.freemem() (Windows: available physical memory).
 * darwin: os.freemem() counts only strictly free pages, so free + inactive +
 * speculative + purgeable pages from vm_stat are used instead.
 */
export function availableMemory() {
  if (process.platform !== "darwin") return os.freemem();
  try {
    const out = execFileSync("vm_stat", { encoding: "utf8", timeout: 3000 });
    const page = Number(out.match(/page size of (\d+) bytes/)?.[1] ?? 16384);
    const get = (k) => Number(out.match(new RegExp(`Pages ${k}:\\s+(\\d+)`))?.[1] ?? 0);
    return (get("free") + get("inactive") + get("speculative") + get("purgeable")) * page;
  } catch {
    return os.freemem();
  }
}

/**
 * Seeded run plan of one workload: every (cell, rep) shuffled with the workload's orderSeed.
 * Cells: tsc → scenario × background, tiles → scenario id, blender → preset × background.
 */
export function workloadCells(w) {
  if (w.id === "tsc") return w.scenarios.flatMap((scenario) => w.background.map((background) => ({ key: `${scenario}.b${background}`, scenario, background })));
  if (w.id === "tiles") return w.scenarios.map((sc) => ({ key: sc.id, scenario: sc.id }));
  if (w.id === "blender") return w.presets.flatMap((preset) => w.background.map((background) => ({ key: `${preset}.b${background}`, preset, background })));
  throw Error(`unknown workload ${w.id}`);
}
export function workloadPlan(w) {
  const plan = [];
  for (let rep = 0; rep < w.repetitions; rep++) for (const c of workloadCells(w)) plan.push({ ...c, rep });
  return shuffle(plan, w.orderSeed);
}

/** Sum of %CPU of the whole system over `ms`, expressed like `ps` (100% = one logical CPU fully busy). */
export async function systemCpuPercent(ms = 1000) {
  const a = cpuSnapshot();
  await sleep(ms);
  const b = busyFraction(a, cpuSnapshot());
  return b === null ? null : b * os.cpus().length * 100;
}
