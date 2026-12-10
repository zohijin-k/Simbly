#!/usr/bin/env node
// Applies the FX-2 judged invocation (research/results/fx2-browser-judged.json) to research/data/validation-status.json.
// FX-1's F2 entry (frame.multiScreenSelfLoad, not-judged from run 1) is never changed; FX-2 gets its own entry.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const f = join(ROOT, "research/results/fx2-browser-judged.json");
if (!existsSync(f)) { console.error("no judged FX-2 invocation — nothing applied"); process.exit(1); }
const r = JSON.parse(readFileSync(f, "utf8"));
const reg = JSON.parse(readFileSync(join(ROOT, "research/validation/FX-2.REGISTRATION.json"), "utf8"));
const protoSha = createHash("sha256").update(readFileSync(join(ROOT, "research/validation/FX-2.protocol.json"))).digest("hex");
if (r.protocol.sha256 !== reg.sha256 || protoSha !== reg.sha256) { console.error("FX-2 protocol hash mismatch — refusing"); process.exit(2); }
const p = join(ROOT, "data/validation-status.json");
const st = JSON.parse(readFileSync(p, "utf8"));
const F2 = r.criteria.F2;
const status = F2.verdict === "PASS" ? "pass" : F2.verdict === "FAIL" ? "fail" : "not-judged";
st.elements["frame.multiScreenSelfLoad.fx2"] = {
  status,
  protocol: "simbly-v3-fx-2",
  criterion: "F2",
  judgedRun: "research/results/fx2-browser-judged.json",
  judgedRunSha256: createHash("sha256").update(readFileSync(f)).digest("hex"),
  invocation: r.invocation,
  detail: `retest of FX-1 F2 after a runner setup fix (registered); max lane mean-interval error ${(Math.max(...F2.multi.lanes.map((l) => l.err)) * 100).toFixed(1)}%, draw p95 ratio ${F2.drawP95Ratio}`,
  environment: `headless Chromium ${r.environment.chromium}; external CPU ${Math.round(r.environment.externalCpuBefore)}% before (precondition), ${Math.round(r.environment.externalCpuAfter)}% after`,
  scope: "headless Chromium timing pipeline only; no physical display",
  note: "FX-1 F2 stays not-judged on record (frame.multiScreenSelfLoad). Not blind: the FX-1 regression run had been seen (FX-2 priorKnowledgeDisclosure). 700 earlier launches crashed before setup and are not invocations (research/results/fx2-launch-failures.json).",
};
writeFileSync(p, JSON.stringify(st, null, 2) + "\n");
console.log("validation-status updated: FX-2 F2", status);
