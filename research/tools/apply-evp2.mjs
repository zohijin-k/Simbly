#!/usr/bin/env node
// Applies the EVP-2 evaluation (research/results/evp2-measurement-evaluation.json) to data/validation-status.json by the
// registered judgement rules (EVP-2.protocol.json → judgementRules, failureActions). EVP-1 entries are never changed.
// V1 pass → model.r1.B render-job outputs may be Modeled again (build-evidence applies it; EVP-1 FAIL stays disclosed).
// V2 fail → EVP-2 timelines stay selectable with a repeatability flag and do not become the default replay.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const f = join(ROOT, "research/results/evp2-measurement-evaluation.json");
if (!existsSync(f)) { console.error("no EVP-2 evaluation — nothing applied"); process.exit(1); }
const ev = JSON.parse(readFileSync(f, "utf8"));
const p = join(ROOT, "data/validation-status.json");
const st = JSON.parse(readFileSync(p, "utf8"));
const base = { protocol: "simbly-v3-evp-2", evaluation: "research/results/evp2-measurement-evaluation.json", judgedAttempt: ev.measurement.file };
const v = (x) => (x ? "pass" : "fail");
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const notConforming = ev.attemptsConsidered.filter((a) => !a.conforming).map((a) => a.file).join(", ");
st.elements["render.evp2"] = { ...base, status: "judged", detail: `first conforming attempt ${ev.measurement.file.split("/").pop()} judged; earlier non-conforming attempts (${notConforming}) excluded by the registered rule` };
st.elements["render.evp2.taskCompletionReproduction"] = {
  ...base, criterion: "V1", status: v(ev.V1.pass), detail: `median APE ${pct(ev.V1.medianApe)}, max ${pct(ev.V1.maxApe)} (${ev.V1.worst})`,
  action: ev.V1.pass ? "model.r1.B render-job outputs shown as Modeled again; EVP-1 V1 FAIL and EVP-2 V1 PASS both disclosed" : "model.r1.B render-job outputs stay Unknown",
};
st.elements["render.evp2.repeatability"] = {
  ...base, criterion: "V2", status: v(ev.V2.pass), detail: `${Math.round(ev.V2.fraction * ev.V2.perScenario.length)}/${ev.V2.perScenario.length} scenarios CV <= 5% (needs >= 90%)`,
  action: ev.V2.pass ? "EVP-2 timelines are the default measured replay" : "EVP-2 timelines selectable with a repeatability flag; not the default replay",
};
st.elements["render.evp2.sessionStability"] = { ...base, criterion: "V3", status: v(ev.V3.pass), detail: `max |Δ| vs v2 run 2 ${pct(ev.V3.maxAbsDelta)}` };
writeFileSync(p, JSON.stringify(st, null, 2) + "\n");
console.log("validation-status updated: EVP-2", v(ev.V1.pass), v(ev.V2.pass), v(ev.V3.pass));
