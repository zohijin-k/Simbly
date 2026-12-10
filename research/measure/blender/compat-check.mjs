#!/usr/bin/env node
// BLD-1 step 1 (Phase 5): adapter compatibility check with the installed Blender, BEFORE registration.
// One render per preset at background 0. Checks: version/build, the settings scene.py actually applied, log and
// progress parsing, PNG decoding and size. Times are recorded for transparency but are NOT evidence, never judged,
// and never enter the registry. Written once (flag wx).
//   node research/measure/blender/compat-check.mjs   → research/results/bld1-compat-check.json
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { detectBlender, runJob, BLENDER_PRESETS, BLENDER_ADAPTER_VERSION } from "./adapter.mjs";
import { ROOT } from "../dev-harness.mjs";

const OUT = join(ROOT, "research/results/bld1-compat-check.json");
const b = detectBlender();
if (!b.usable) {
  console.error("Blender not usable:", b.error ?? b.searched);
  process.exit(2);
}
const runs = [];
for (const preset of Object.keys(BLENDER_PRESETS)) {
  const r = await runJob({ preset }, { blenderPath: b.path, scenePath: join(ROOT, "research/workloads/blender-scene/scene.py"), timeoutMs: 900_000 });
  const status = r.events.filter((e) => e.type === "render-status");
  runs.push({
    preset,
    exitCode: r.exitCode,
    timedOut: r.timedOut,
    wallSecondsNotEvidence: r.wallSeconds,
    sceneSettingsApplied: r.scene,
    parsed: { lines: r.log.length, renderStatusLines: status.length, withSampleFraction: status.filter((e) => typeof e.fraction === "number").length, finishedLine: r.renderFinishedSeconds !== null, totalTimeLine: r.blenderReportedTotalSeconds !== null },
    progress: { mode: r.progress.mode, events: r.progress.events, finalFraction: r.progress.finalFraction, maxTimingDeviation: r.progress.maxTimingDeviation, reasons: r.progress.reasons },
    output: { decoded: r.output?.decoded ?? false, width: r.output?.width ?? null, height: r.output?.height ?? null, sizeMatchesPreset: r.output?.sizeMatchesPreset ?? false, sha256: r.output?.sha256 ?? null },
    sampleStatusLines: r.log.filter((l) => /^Fra:/.test(l)).slice(-3),
  });
  console.log(preset, r.exitCode, r.wallSeconds.toFixed(2), r.progress.mode, r.output?.sizeMatchesPreset);
}
const problems = runs.flatMap((r) => [
  r.exitCode !== 0 ? `${r.preset}: exit ${r.exitCode}` : null,
  !r.output.sizeMatchesPreset ? `${r.preset}: PNG missing or wrong size` : null,
  r.sceneSettingsApplied?.device !== "CPU" ? `${r.preset}: device not CPU` : null,
  r.sceneSettingsApplied?.engine !== "CYCLES" ? `${r.preset}: engine not Cycles` : null,
  !r.parsed.finishedLine ? `${r.preset}: 'Finished' line not parsed` : null,
].filter(Boolean));
const doc = {
  schema: "simbly-v3-bld1-compat-check-1",
  purpose: "BLD-1 adapter compatibility check before registration. NOT evidence; times are never judged or shown.",
  ranAt: new Date().toISOString(),
  adapter: BLENDER_ADAPTER_VERSION,
  blender: { version: b.version, versionLine: b.versionLine, buildHash: b.buildHash, buildDate: b.buildDate, buildBranch: b.buildBranch, buildPlatform: b.buildPlatform, executableSha256: b.sha256, bytes: b.bytes, source: b.source },
  compatible: problems.length === 0,
  problems,
  runs,
};
writeFileSync(OUT, JSON.stringify(doc, null, 1) + "\n", { flag: "wx" });
console.log(`compatible=${doc.compatible}${problems.length ? " · " + problems.join("; ") : ""} → research/results/bld1-compat-check.json`);
