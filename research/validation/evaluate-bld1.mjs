#!/usr/bin/env node
// Evaluates BLD-1 criteria B1, B2, B4 exactly as registered (B3 = unit test on the rebuilt registry; B5 needs R2).
// Judged attempt = first CONFORMING attempt (environment-only definition, BLD-1 "conformance"); never replaced.
// Written once: an existing evaluation file is never overwritten.
//   node research/validation/evaluate-bld1.mjs   → research/results/bld1-evaluation.json
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { median, cv } from "../../engine/core.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OUT = join(ROOT, "research/results/bld1-evaluation.json");

export function evaluateBldDoc(doc, design) {
  const cells = [];
  for (const preset of design.presets)
    for (const background of design.background) {
      const xs = doc.runs.filter((r) => r.preset === preset && r.background === background && r.exitCode === 0).map((r) => r.wallSeconds);
      const c = xs.length ? cv(xs) : null;
      cells.push({ preset, background, n: xs.length, expected: design.repetitions, median: xs.length ? median(xs) : null, min: xs.length ? Math.min(...xs) : null, max: xs.length ? Math.max(...xs) : null, cv: c, pass: xs.length === design.repetitions && c !== null && c <= 0.05 });
    }
  const B1 = { threshold: 0.05, cells, passCount: cells.filter((c) => c.pass).length };
  B1.pass = B1.passCount === cells.length;
  const presets = {};
  for (const p of design.presets) {
    const runs = doc.runs.filter((r) => r.preset === p);
    const hashes = [...new Set(runs.map((r) => r.output?.sha256 ?? null))];
    const pix = [...new Set(runs.map((r) => r.output?.pixelSha256 ?? null))];
    const expected = design.repetitions * design.background.length;
    const ok = runs.length === expected && runs.every((r) => r.exitCode === 0 && r.output?.decoded && r.output.sizeMatchesPreset) && hashes.length === 1 && hashes[0] !== null;
    presets[p] = { runs: runs.length, expected, allExit0: runs.every((r) => r.exitCode === 0), allDecodedRightSize: runs.every((r) => r.output?.decoded && r.output.sizeMatchesPreset), distinctFileSha256: hashes.length, distinctPixelSha256: pix.length, fileSha256: hashes.length === 1 ? hashes[0] : null, pass: ok };
  }
  const B2 = { presets, pass: Object.values(presets).every((x) => x.pass), passedPresets: Object.keys(presets).filter((k) => presets[k].pass) };
  const modes = doc.runs.map((r) => r.progress?.mode ?? "none");
  const B4 = {
    runs: doc.runs.length,
    measuredProgressRuns: modes.filter((m) => m === "measured-progress").length,
    completionOnlyRuns: modes.filter((m) => m !== "measured-progress").length,
    perCell: cells.map((c) => ({ preset: c.preset, background: c.background, measuredProgress: doc.runs.filter((r) => r.preset === c.preset && r.background === c.background && r.progress?.mode === "measured-progress").length })),
    note: "labeling gate, not pass/fail: each run is replayed as measured-progress or completion-only",
  };
  return { B1, B2, B4 };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (existsSync(OUT)) {
    console.error("BLD-1 already evaluated (research/results/bld1-evaluation.json); never re-evaluated or overwritten.");
    process.exit(2);
  }
  const protoPath = join(ROOT, "research/validation/BLD-1.protocol.json");
  const reg = JSON.parse(readFileSync(join(ROOT, "research/validation/BLD-1.REGISTRATION.json"), "utf8"));
  const protoSha = createHash("sha256").update(readFileSync(protoPath)).digest("hex");
  if (protoSha !== reg.sha256) throw Error("BLD-1 protocol changed after registration");
  const proto = JSON.parse(readFileSync(protoPath, "utf8"));
  const dir = join(ROOT, "research/data/measurements");
  const files = readdirSync(dir).filter((f) => /^r1-bld1-a\d+\.json$/.test(f)).sort((a, b) => Number(/a(\d+)/.exec(a)[1]) - Number(/a(\d+)/.exec(b)[1]));
  if (!files.length) throw Error("no BLD-1 recording");
  const docs = files.map((f) => [f, JSON.parse(readFileSync(join(dir, f), "utf8"))]);
  const judged = docs.find(([, d]) => d.conformance?.conforming === true);
  const out = {
    schema: "simbly-v3-bld1-evaluation-1",
    protocol: { id: proto.id, sha256: protoSha },
    evaluatedAt: new Date().toISOString(),
    attempts: docs.map(([f, d]) => ({ file: `research/data/measurements/${f}`, conforming: d.conformance?.conforming === true, reasons: d.conformance?.reasons ?? [], programFailures: d.outcome?.programFailures ?? [], runs: d.runs.length })),
  };
  if (!judged) {
    out.verdict = "not-judged";
    out.reason = "no conforming attempt";
  } else {
    const [f, d] = judged;
    out.measurement = { file: `research/data/measurements/${f}`, sha256: createHash("sha256").update(readFileSync(join(dir, f))).digest("hex"), session: d.session, blender: d.blender };
    Object.assign(out, evaluateBldDoc(d, proto.design));
    out.B3 = { note: "replay fidelity is judged by node --test tests/research/blender-engine.test.mjs on the rebuilt registry" };
    out.B5 = { note: "cross-platform image comparison needs the R2 (WK-1) Blender result; not judged here" };
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n", { flag: "wx" });
  console.log(JSON.stringify({ verdict: out.verdict ?? "judged", B1: out.B1 && `${out.B1.passCount}/${out.B1.cells.length} ${out.B1.pass}`, B2: out.B2 && `${out.B2.passedPresets.length}/${Object.keys(out.B2.presets).length} ${out.B2.pass}`, B4: out.B4 && `${out.B4.measuredProgressRuns}/${out.B4.runs} measured-progress` }));
}
