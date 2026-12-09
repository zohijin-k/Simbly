// Cross-hardware transfer test on the existing internal Blender CPU profiles.
// Question: given measured throughput for some CPUs, can a simple rule predict an
// unmeasured CPU? Leave-one-device-out, profiles with >= 5 submissions only.
// This tests ONE throughput metric (Blender 4.3.0 monster, Windows, CPU). It does not
// test concurrency, memory contention, or any other application.
// Usage: node lab/v2/analysis/cross-hardware.mjs <profiles.json> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const [inPath, outPath] = process.argv.slice(2);
const bytes = readFileSync(inPath);
const data = JSON.parse(bytes);
const FAMILY = [
  [/Ryzen \d 7\d{3}/, "AMD Zen 4 (homogeneous cores)"],
  [/Ryzen \d 9\d{3}/, "AMD Zen 5 (homogeneous cores)"],
  [/Core i\d-14/, "Intel Raptor Lake Refresh (hybrid P+E)"],
  [/Core Ultra/, "Intel Arrow Lake (hybrid P+E)"],
];
const family = (n) => FAMILY.find(([re]) => re.test(n))?.[1] ?? "other";
// One profile per device: the largest-sample profile (others are separate conditions).
const best = new Map();
for (const p of data.profiles) {
  if (p.sampleCount < 5) continue;
  const cur = best.get(p.deviceName);
  if (!cur || p.sampleCount > cur.sampleCount) best.set(p.deviceName, p);
}
const devices = [...best.values()].map((p) => ({
  device: p.deviceName,
  family: family(p.deviceName),
  threads: p.conditions.threads,
  median: p.median,
  p10: p.p10,
  p90: p.p90,
  samples: p.sampleCount,
}));
const median = (a) => {
  const s = [...a].sort((x, y) => x - y),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const rows = devices.map((d) => {
  const others = devices.filter((x) => x.device !== d.device);
  const fam = others.filter((x) => x.family === d.family);
  const perThread = (xs) => median(xs.map((x) => x.median / x.threads));
  const global = perThread(others) * d.threads;
  const withinFamily = fam.length ? perThread(fam) * d.threads : null;
  return {
    ...d,
    sameFamilyReferences: fam.length,
    predictedGlobalPerThread: global,
    apeGlobal: Math.abs(global - d.median) / d.median,
    predictedFamilyPerThread: withinFamily,
    apeFamily: withinFamily === null ? null : Math.abs(withinFamily - d.median) / d.median,
    observedSpreadP10P90: d.p10 && d.p90 ? (d.p90 - d.p10) / d.median : null,
  };
});
const sum = (k) => {
  const e = rows.map((r) => r[k]).filter((x) => x !== null);
  return { n: e.length, medianApe: median(e), maxApe: Math.max(...e) };
};
const byFamily = {};
for (const r of rows)
  if (r.apeFamily !== null) (byFamily[r.family] ??= []).push(r.apeFamily);
const out = {
  schema: "simbly-v2-cross-hardware-1",
  input: inPath,
  inputSha256: createHash("sha256").update(bytes).digest("hex"),
  dataClass:
    "Approved External Data for internal analysis (Blender Open Data, CC0 archive per DATA_LICENSE_AUDIT); device-to-catalog mapping still not cleared for publication",
  question: "Leave-one-device-out prediction of median samples/min from thread count",
  rows,
  summary: {
    globalPerThread: sum("apeGlobal"),
    withinFamilyPerThread: sum("apeFamily"),
    withinFamilyByFamily: Object.fromEntries(
      Object.entries(byFamily).map(([f, e]) => [f, { n: e.length, medianApe: median(e), maxApe: Math.max(...e) }]),
    ),
  },
  limitations: [
    "Single benchmark scene; says nothing about concurrent workloads or memory contention.",
    "Community submissions with unknown power limits, memory and cooling; p10–p90 is submission spread.",
    "Thread-count scaling ignores clock, cache and P/E split. Within-family success is partly trivial: several families contain near-identical siblings (K/KF, X/X3D) and Zen 5 / Arrow Lake have only 2 qualifying devices each.",
    "The dataset contains no concurrency parameters (E/P speed ratio, all-core DVFS, memory bandwidth), so it cannot calibrate the Simbly contention model for any listed CPU.",
    "No device in this dataset is the measured development machine (Apple M2, macOS), so the two evidence sets cannot be joined.",
  ],
};
writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
for (const r of rows)
  console.log(
    r.device.padEnd(38),
    String(r.threads).padStart(3),
    r.median.toFixed(1).padStart(7),
    "global",
    (r.apeGlobal * 100).toFixed(1).padStart(5) + "%",
    "family",
    r.apeFamily === null ? "  n/a" : (r.apeFamily * 100).toFixed(1).padStart(5) + "%",
  );
console.log(JSON.stringify(out.summary, null, 1));
