#!/usr/bin/env node
// EVP-3 evaluation (registered: research/validation/EVP-3.protocol.json, criterion L1).
// Reads the judged raw run only, writes research/results/evp3-evaluation.json and the element
// frame.inputLatency.evp3 in data/validation-status.json. The EVP-1 V6 element (frame.inputLatency) is never changed.
// Without a judged run it records L1 as not judged, with the invocations that ended without a verdict.
//   node research/validation/evaluate-evp3.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const EXTRA_MS = 4.2;

/**
 * L1: for every condition, L <= median <= L + 2 * F + 2 * D + 4.2 ms (both ends inclusive, no rounding).
 * @param {{id:string,addedLatencyMs:number,meanFrameMs:number,latencyMedianMs:number,latencySamples:number}[]} lanes
 * @param {number} displayIntervalMs
 */
export function judgeL1(lanes, displayIntervalMs) {
  const rows = lanes.map((l) => {
    const window = [l.addedLatencyMs, l.addedLatencyMs + 2 * l.meanFrameMs + 2 * displayIntervalMs + EXTRA_MS];
    return { id: l.id, medianMs: l.latencyMedianMs, n: l.latencySamples, window, ok: l.latencyMedianMs >= window[0] && l.latencyMedianMs <= window[1] };
  });
  return { pass: rows.every((r) => r.ok), lanes: rows };
}

export function evaluate(root = ROOT) {
  const read = (p) => readFileSync(join(root, p));
  const sha = (p) => createHash("sha256").update(read(p)).digest("hex");
  const protocol = JSON.parse(read("research/validation/EVP-3.protocol.json").toString("utf8"));
  const reg = JSON.parse(read("research/validation/EVP-3.REGISTRATION.json").toString("utf8"));
  const protoSha = sha("research/validation/EVP-3.protocol.json");
  if (protoSha !== reg.sha256) throw Error("EVP-3 protocol changed after registration; refusing to evaluate");
  const noVerdict = readdirSync(join(root, "research/results"))
    .filter((f) => /^evp3-invocation-\d+-no-verdict\.json$/.test(f))
    .sort()
    .map((f) => {
      const r = JSON.parse(read(`research/results/${f}`).toString("utf8"));
      return { file: `research/results/${f}`, sha256: sha(`research/results/${f}`), invocation: r.invocation, ranAt: r.ranAt, gitCommit: r.environment.gitCommit, cause: r.noVerdict.cause };
    });
  const out = {
    schema: "simbly-v3-evp3-evaluation-1",
    protocol: { id: protocol.id, sha256: protoSha, registeredAt: reg.registeredAt },
    separateFromEVP1: "EVP-1 V6-input-latency stays FAIL (research/results/evp1-browser-evaluation.json). EVP-3 does not re-judge or replace it.",
    notBlind: "The L1 bound was written after seeing the EVP-1 V6 result (see priorKnowledgeDisclosure in the protocol).",
    runner: "research/validation/run-evp3.mjs — a new runner; not the code that ran the EVP-1 browser measurement",
    scope: "headless Chromium, input event timestamp → requestAnimationFrame callback of the first refresh that reflects the input; display scan-out, panel response and perceived latency are Unknown",
    invocationsWithoutVerdict: noVerdict,
  };
  const judgedFile = "research/results/evp3-browser-run1.json";
  if (existsSync(join(root, judgedFile))) {
    const run = JSON.parse(read(judgedFile).toString("utf8"));
    if (run.protocol.sha256 !== reg.sha256) throw Error("EVP-3 judged run was recorded with a different protocol hash");
    const L1 = judgeL1(run.lanes, run.display.intervalMs);
    out.judgedRun = { file: judgedFile, sha256: sha(judgedFile), invocation: run.invocation, ranAt: run.ranAt, gitCommit: run.environment.gitCommit, rule: "the first invocation that reaches a verdict is judged, whatever the verdict" };
    // The page is served from the working tree. If an earlier invocation ran on another commit, say so.
    if (noVerdict.some((i) => i.gitCommit !== run.environment.gitCommit))
      out.pageChangedBetweenInvocations = "The judged invocation ran on a different commit than an earlier invocation without a verdict. What changed in the page and why is recorded in research/results/evp3-diagnosis.json. The registered procedure, conditions, number of inputs and bound are unchanged.";
    out.environment = {
      browser: `Chromium ${run.environment.chromium} headless`,
      display: `headless requestAnimationFrame at ${run.display.hz.toFixed(2)} Hz — not a physical display`,
      externalCpuBefore: run.environment.externalCpuBefore,
      externalCpuAfter: run.environment.externalCpuAfter,
      browserDegraded: run.browser.degraded,
    };
    out["L1-input-latency"] = { verdict: L1.pass ? "PASS" : "FAIL", pass: L1.pass, displayIntervalMs: run.display.intervalMs, lanes: L1.lanes, unit: `median input→refresh ms (n per lane) vs registered window [L, L + 2F + 2D + ${EXTRA_MS}]` };
  } else {
    out["L1-input-latency"] = {
      verdict: "NOT-JUDGED",
      pass: null,
      detail: "No invocation reached a verdict. See research/results/evp3-diagnosis.json for the cause of invocation 1.",
      invocationsAllowed: 2,
      invocationsUsed: noVerdict.length,
    };
  }
  return out;
}

/** The element written to data/validation-status.json (key frame.inputLatency.evp3). */
export function statusElement(e) {
  const L1 = e["L1-input-latency"];
  const base = { protocol: e.protocol.id, criterion: "L1", evaluation: "research/results/evp3-evaluation.json", scope: "headless Chromium timing pipeline only; no physical display" };
  const note = "Separate from EVP-1 V6, which stays fail on record (frame.inputLatency). Not blind: the bound was written after seeing the EVP-1 V6 result. The service display is not changed by this element.";
  if (L1.verdict === "NOT-JUDGED")
    return { status: "not-judged", ...base, detail: `${L1.invocationsUsed} invocation(s) ended without a verdict: ${e.invocationsWithoutVerdict.map((i) => i.cause).join(" | ")}`, note };
  return {
    status: L1.pass ? "pass" : "fail",
    ...base,
    judgedRun: e.judgedRun.file,
    judgedRunSha256: e.judgedRun.sha256,
    invocation: e.judgedRun.invocation,
    detail: L1.lanes.map((l) => `${l.id} ${l.medianMs.toFixed(1)} ms in [${l.window[0]}, ${l.window[1].toFixed(1)}]: ${l.ok ? "inside" : "outside"}`).join("; "),
    environment: e.environment.browser,
    note,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const e = evaluate();
  writeFileSync(join(ROOT, "research/results/evp3-evaluation.json"), JSON.stringify(e, null, 1) + "\n");
  const p = join(ROOT, "data/validation-status.json");
  const st = JSON.parse(readFileSync(p, "utf8"));
  st.elements["frame.inputLatency.evp3"] = statusElement(e);
  writeFileSync(p, JSON.stringify(st, null, 2) + "\n");
  console.log("EVP-3 L1:", e["L1-input-latency"].verdict, "→ research/results/evp3-evaluation.json, data/validation-status.json (frame.inputLatency.evp3)");
}
