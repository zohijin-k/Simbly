#!/usr/bin/env node
// Evaluates DEV-1 criteria D1, D2, D4 exactly as registered (D3 is a unit test: tests/dev-engine.test.mjs).
// Judged attempt = first CONFORMING attempt; later attempts never replace it.
//   node research/validation/evaluate-dev.mjs   → research/results/dev1-evaluation.json
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { median, cv } from "../../engine/core.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const protoPath = join(ROOT, "research/validation/DEV-1.protocol.json");
const reg = JSON.parse(readFileSync(join(ROOT, "research/validation/DEV-1.REGISTRATION.json"), "utf8"));
const protoSha = createHash("sha256").update(readFileSync(protoPath)).digest("hex");
if (protoSha !== reg.sha256) throw Error("DEV-1 protocol changed after registration");
const proto = JSON.parse(readFileSync(protoPath, "utf8"));

export function evaluateDevDoc(doc) {
  const d = proto.design;
  const cells = [];
  for (const scenario of d.scenarios)
    for (const profile of d.profiles)
      for (const background of d.background) {
        const xs = doc.runs.filter((r) => r.scenario === scenario && r.profile === profile && r.background === background).map((r) => r.wallSeconds);
        cells.push({ scenario, profile, background, n: xs.length, median: median(xs), min: Math.min(...xs), max: Math.max(...xs), cv: cv(xs) });
      }
  const D1 = { cells: cells.map((c) => ({ ...c, pass: c.cv !== null && c.cv <= 0.05 })), threshold: 0.05 };
  D1.passCount = D1.cells.filter((c) => c.pass).length;
  D1.pass = D1.passCount === D1.cells.length;
  const D2 = { perScenario: {} };
  for (const sc of d.scenarios) {
    const runs = doc.runs.filter((r) => r.scenario === sc);
    const hashes = [...new Set(runs.map((r) => r.output?.sha256 ?? null))];
    D2.perScenario[sc] = { runs: runs.length, allExit0: runs.every((r) => r.exitCode === 0), distinctOutputHashes: hashes.length, outputSha256: hashes.length === 1 ? hashes[0] : null };
  }
  D2.pass = Object.values(D2.perScenario).every((x) => x.allExit0 && x.distinctOutputHashes === 1);
  const pt = (p) => doc.probes.filter((x) => x.profile === p).map((x) => x.seconds);
  const ratio = median(pt("ecore-clamp")) / median(pt("default"));
  const D4 = { defaultMedian: median(pt("default")), clampMedian: median(pt("ecore-clamp")), ratio, threshold: 1.25, pass: ratio >= 1.25, checksums: [...new Set(doc.probes.map((x) => x.checksum))] };
  return { D1, D2, D4 };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = join(ROOT, "research/data/measurements");
  const files = readdirSync(dir).filter((f) => /^r1-dev1-a\d+\.json$/.test(f)).sort((a, b) => Number(/a(\d+)/.exec(a)[1]) - Number(/a(\d+)/.exec(b)[1]));
  if (!files.length) throw Error("no DEV-1 recording");
  const docs = files.map((f) => [f, JSON.parse(readFileSync(join(dir, f), "utf8"))]);
  const judged = docs.find(([, doc]) => doc.conformance.conforming);
  const out = {
    schema: "simbly-v3-dev-evaluation-1",
    protocol: { id: proto.id, sha256: protoSha },
    evaluatedAt: new Date().toISOString(),
    attempts: docs.map(([f, doc]) => ({ file: `research/data/measurements/${f}`, conforming: doc.conformance.conforming, reasons: doc.conformance.reasons, runs: doc.runs.length })),
  };
  if (!judged) {
    out.verdict = "not-judged";
    out.reason = "no conforming attempt";
  } else {
    const [f, doc] = judged;
    out.measurement = { file: `research/data/measurements/${f}`, sha256: createHash("sha256").update(readFileSync(join(dir, f))).digest("hex"), session: doc.session };
    Object.assign(out, evaluateDevDoc(doc));
    out.D3 = { note: "replay fidelity is judged by node --test tests/research/dev-engine.test.mjs" };
  }
  writeFileSync(join(ROOT, "research/results/dev1-evaluation.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify({ verdict: out.verdict ?? "judged", D1: out.D1 && `${out.D1.passCount}/${out.D1.cells.length} ${out.D1.pass}`, D2: out.D2?.pass, D4: out.D4 && `${out.D4.ratio.toFixed(2)} ${out.D4.pass}` }));
}
