#!/usr/bin/env node
// Measurement-environment check (record only). Uses the SAME precondition functions as the EVP-2 recorder;
// it never changes thresholds, never starts a measurement, and never touches other processes.
//   node research/measure/env-check.mjs [--label text]   → appends one line to research/results/measurement-environment-log.jsonl
// External processes are recorded by executable basename and %CPU only (no arguments, no paths).
import { appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, basename } from "node:path";
import os from "node:os";
import { powerSource, lowPowerMode, externalCpuPercent } from "./record-tiles.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOG = join(ROOT, "research/results/measurement-environment-log.jsonl");
const EXTERNAL_LIMIT = 100; // EVP-2 registered precondition (unchanged)

export function topExternal(n = 5) {
  let out = "";
  try {
    out = execFileSync("ps", ["-A", "-o", "pid=,%cpu=,comm="], { encoding: "utf8" });
  } catch {
    return [];
  }
  return out
    .split("\n")
    .map((l) => /^\s*(\d+)\s+([\d.]+)\s+(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), cpu: Number(m[2]), name: basename(m[3].trim()) }))
    .filter((p) => p.pid !== process.pid)
    .sort((a, b) => b.cpu - a.cpu)
    .slice(0, n)
    .map(({ name, cpu }) => ({ name, cpu }));
}

export async function checkEnvironment({ samples = 3, gapMs = 5000 } = {}) {
  const ext = [];
  for (let i = 0; i < samples; i++) {
    ext.push(Math.round(externalCpuPercent()));
    if (i < samples - 1) await new Promise((r) => setTimeout(r, gapMs));
  }
  const power = powerSource();
  const lpm = lowPowerMode();
  const quiet = ext.every((x) => x <= EXTERNAL_LIMIT);
  return {
    at: new Date().toISOString(),
    power: power.source,
    battery: /(\d+)%/.exec(power.raw ?? "")?.[1] ?? null,
    lowPowerMode: lpm,
    externalCpuSamples: ext,
    externalLimit: EXTERNAL_LIMIT,
    loadAverage: os.loadavg().map((x) => Number(x.toFixed(2))),
    topExternal: topExternal(),
    preconditionsMet: power.source === "AC" && lpm === 0 && quiet,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf("--label");
  const rec = { ...(await checkEnvironment()), label: i > 0 ? process.argv[i + 1] : null };
  appendFileSync(LOG, JSON.stringify(rec) + "\n");
  console.log(JSON.stringify(rec));
}
