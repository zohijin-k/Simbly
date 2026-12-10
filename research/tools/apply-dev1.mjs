#!/usr/bin/env node
// Applies the DEV-1 evaluation (research/results/dev1-evaluation.json) to data/validation-status.json exactly by the
// registered failure actions, then the registry must be rebuilt (node research/tools/build-evidence.mjs).
// D2 pass → development simulation available (catalog gate). D4 pass → fact.r1.ecore-clamp (built by build-evidence).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ev = JSON.parse(readFileSync(join(ROOT, "research/results/dev1-evaluation.json"), "utf8"));
const p = join(ROOT, "data/validation-status.json");
const st = JSON.parse(readFileSync(p, "utf8"));
const base = { protocol: "simbly-v3-dev-1", evaluation: "research/results/dev1-evaluation.json" };
if (ev.verdict === "not-judged") {
  for (const [k, c] of [["dev.repeatability", "D1"], ["dev.outputDeterminism", "D2"], ["dev.replayFidelity", "D3"]])
    st.elements[k] = { ...base, criterion: c, status: "not-judged", detail: `no conforming attempt (${ev.attempts.map((a) => `${a.file.split("/").pop()} ${a.runs}/40`).join(", ")})` };
} else {
  st.elements["dev.repeatability"] = { ...base, criterion: "D1", status: ev.D1.pass ? "pass" : "fail", detail: `${ev.D1.passCount}/${ev.D1.cells.length} cells CV <= 5%`, ...(ev.D1.pass ? {} : { action: "values stay Measured with a repeatability flag" }) };
  st.elements["dev.outputDeterminism"] = { ...base, criterion: "D2", status: ev.D2.pass ? "pass" : "fail", ...(ev.D2.pass ? {} : { action: "development simulation not offered" }) };
  const d3 = process.argv.includes("--d3") ? process.argv[process.argv.indexOf("--d3") + 1] : "not-judged";
  st.elements["dev.replayFidelity"] = { ...base, criterion: "D3", status: ["pass", "fail"].includes(d3) ? d3 : "not-judged", detail: "judged by node --test tests/research/dev-engine.test.mjs on the rebuilt registry" };
  st.elements["dev.ecoreClampIndicator"] = { ...base, criterion: "D4", status: ev.D4.pass ? "pass" : "fail", detail: `ratio ${ev.D4.ratio.toFixed(2)}` };
}
writeFileSync(p, JSON.stringify(st, null, 2) + "\n");
console.log("validation-status updated:", ev.verdict ?? "judged");
