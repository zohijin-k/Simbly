#!/usr/bin/env node
// Evaluates the measurement criteria V1–V3 of EVP-1 exactly as registered. Writes research/results/evp1-measurement-evaluation.json.
// V4–V9 are evaluated by tests (tests/*.test.mjs) and the browser run (tests/e2e/starter.e2e.mjs).
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { simulate, median, cv } from "../../engine/core.mjs";
import { renderScenario } from "../engine/workload.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const N = Number((process.argv[2] ?? "1").replace(/\D/g, "")) || 1;
const protoPath = join(ROOT, `research/validation/EVP-${N}.protocol.json`);
const proto = JSON.parse(readFileSync(protoPath, "utf8"));
const reg = JSON.parse(readFileSync(join(ROOT, `research/validation/EVP-${N}.REGISTRATION.json`), "utf8"));
const protoSha = createHash("sha256").update(readFileSync(protoPath)).digest("hex");
if (protoSha !== reg.sha256) throw Error("protocol changed after registration");
const files = readdirSync(join(ROOT, "research/data/measurements")).filter((f) => new RegExp(`^r1-evp${N}-a\\d+\\.json$`).test(f)).sort((a, b) => Number(/a(\d+)/.exec(a)[1]) - Number(/a(\d+)/.exec(b)[1]));
if (!files.length) throw Error(`no EVP-${N} measurement`);
const docs = files.map((f) => [f, JSON.parse(readFileSync(join(ROOT, "research/data/measurements", f), "utf8"))]);
// EVP-1: the single attempt is judged. EVP-2 judgementRules: first CONFORMING attempt; later attempts never substituted.
const [file, doc] = N === 1 ? docs[0] : (docs.find(([, d]) => d.conformance.conforming) ?? docs[0]);
const v2 = JSON.parse(readFileSync(join(ROOT, "research/data/evidence/registry.json"), "utf8")).records;
const C = ["C-p8-b0", "C-p8-b2", "C-p8-b4", "C-p8-b8", "C-p4-b0", "C-p4-b4"];
const fm = proto.frozenModel;
const hw = { id: fm.id, evidence: "frozen", pCores: 4, eCores: 4, pSpeed: fm.hardware.pSpeed, eSpeed: fm.hardware.eSpeed, streamRatePerSpeed: 1, memoryBandwidth: null };
const obs = (id) => doc.runs.filter((r) => r.scenario === id).map((r) => r.jobSeconds);
const rows = C.map((id) => {
  const [, w, b] = /C-p(\d+)-b(\d+)/.exec(id).map(Number);
  const pred = simulate(hw, renderScenario("render-tile-32", { workers: w, background: b }, fm.work.tile), { policy: fm.policy }).summary.makespan;
  const m = median(obs(id));
  const old = v2.find((r) => r.id === `m.r1.v2run2.${id}`).stats.median;
  return { id, measuredMedian: m, cv: cv(obs(id)), frozenModel: pred, ape: Math.abs(pred - m) / m, signed: (pred - m) / m, v2run2Median: old, sessionDelta: (m - old) / old };
});
const judged = proto.measurement.scenarios.filter((s) => s.judged).map((s) => s.id);
const cvs = judged.map((id) => ({ id, cv: cv(obs(id)) }));
const apes = rows.map((r) => r.ape);
const res = {
  schema: "simbly-v3-evp1-measurement-evaluation-1",
  protocol: { id: proto.id, sha256: protoSha },
  measurement: { file: `research/data/measurements/${file}`, sha256: createHash("sha256").update(readFileSync(join(ROOT, "research/data/measurements", file))).digest("hex"), conforming: doc.conformance.conforming, reasons: doc.conformance.reasons, loadAverageBefore: doc.environment.loadAverageBefore },
  driftIndicator: { "A-c1": { median: median(obs("A-c1")), v2run2: v2.find((r) => r.id === "fact.r1.single-thread") ? 1 / v2.find((r) => r.id === "fact.r1.single-thread").value : null } },
  rows,
  V1: { medianApe: median(apes), maxApe: Math.max(...apes), worst: rows.reduce((a, b) => (b.ape > a.ape ? b : a)).id, pass: median(apes) <= 0.1 && Math.max(...apes) <= 0.2 },
  V2: { perScenario: cvs, fraction: cvs.filter((x) => x.cv <= 0.05).length / cvs.length, pass: cvs.filter((x) => x.cv <= 0.05).length / cvs.length >= 0.9 },
  V3: { maxAbsDelta: Math.max(...rows.map((r) => Math.abs(r.sessionDelta))), pass: rows.every((r) => Math.abs(r.sessionDelta) <= 0.1) },
};
if (!doc.conformance.conforming) for (const k of ["V1", "V2", "V3"]) res[k] = { ...res[k], pass: null, note: "non-conforming session: not judged" };
res.attemptsConsidered = docs.map(([f, d]) => ({ file: f, conforming: d.conformance.conforming, reasons: d.conformance.reasons }));
writeFileSync(join(ROOT, `research/results/evp${N}-measurement-evaluation.json`), JSON.stringify(res, null, 1) + "\n");
const pct = (x) => (x * 100).toFixed(1) + "%";
for (const r of rows) console.log(r.id.padEnd(8), "meas", r.measuredMedian.toFixed(3), "cv", pct(r.cv), "model", r.frozenModel.toFixed(3), "err", pct(r.signed), "| v2", r.v2run2Median.toFixed(3), "Δ", pct(r.sessionDelta));
console.log("V1", pct(res.V1.medianApe), "/", pct(res.V1.maxApe), res.V1.pass ? "PASS" : "FAIL");
console.log("V2", pct(res.V2.fraction), res.V2.pass ? "PASS" : "FAIL", JSON.stringify(cvs.map((x) => [x.id, pct(x.cv)])));
console.log("V3 max |Δ|", pct(res.V3.maxAbsDelta), res.V3.pass ? "PASS" : "FAIL");
console.log("A-c1", res.driftIndicator["A-c1"]);
