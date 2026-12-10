#!/usr/bin/env node
// Applies the BLD-1 evaluation to data/validation-status.json by the registered failure actions (B6 activation gate):
//   blender.activation = pass only if B3 passed AND at least one preset passed B2; presets that failed B2 stay hidden
//   (build-evidence marks their records with a deviation). B1 fail → values keep a repeatability flag.
//   node research/tools/apply-bld1.mjs [--b3 pass|fail]      then: node research/tools/build-evidence.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ev = JSON.parse(readFileSync(join(ROOT, "research/results/bld1-evaluation.json"), "utf8"));
const p = join(ROOT, "data/validation-status.json");
const st = JSON.parse(readFileSync(p, "utf8"));
const base = { protocol: "simbly-v3-bld-1", evaluation: "research/results/bld1-evaluation.json" };
const b3 = process.argv.includes("--b3") ? process.argv[process.argv.indexOf("--b3") + 1] : "not-judged";
if (ev.verdict === "not-judged") {
  for (const [k, c] of [["blender.repeatability", "B1"], ["blender.outputDeterminism", "B2"], ["blender.replayFidelity", "B3"], ["blender.activation", "B6"]])
    st.elements[k] = { ...base, criterion: c, status: "not-judged", detail: `no conforming attempt (${ev.attempts.map((a) => `${a.file.split("/").pop()} ${a.runs} runs`).join(", ")})` };
} else {
  st.elements["blender.repeatability"] = { ...base, judgedAttempt: ev.measurement.file, criterion: "B1", status: ev.B1.pass ? "pass" : "fail", detail: `${ev.B1.passCount}/${ev.B1.cells.length} cells CV <= 5%`, ...(ev.B1.pass ? {} : { action: "values stay Measured with a repeatability flag; ranges always shown" }) };
  st.elements["blender.outputDeterminism"] = { ...base, judgedAttempt: ev.measurement.file, criterion: "B2", status: ev.B2.pass ? "pass" : "fail", detail: `presets passing: ${ev.B2.passedPresets.join(", ") || "none"}`, ...(ev.B2.pass ? {} : { action: "presets that failed B2 are not offered" }) };
  st.elements["blender.replayFidelity"] = { ...base, criterion: "B3", status: ["pass", "fail"].includes(b3) ? b3 : "not-judged", detail: "judged by node --test tests/research/blender-engine.test.mjs on the rebuilt registry" };
  st.elements["blender.progress"] = { ...base, criterion: "B4", status: "labeling", detail: `${ev.B4.measuredProgressRuns}/${ev.B4.runs} runs measured-progress; others completion-only` };
  const on = b3 === "pass" && ev.B2.passedPresets.length > 0;
  st.elements["blender.activation"] = { ...base, criterion: "B6", status: on ? "pass" : "fail", presets: on ? ev.B2.passedPresets : [], scope: "Blender 4.5.17 · this scene · Cycles CPU · R1 only. Not viewport, not GPU, not other scenes/versions/devices.", ...(on ? {} : { action: "Blender simulation stays pending" }) };
}
writeFileSync(p, JSON.stringify(st, null, 2) + "\n");
console.log("validation-status updated:", ev.verdict ?? "judged", "activation:", st.elements["blender.activation"]?.status);
