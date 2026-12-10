// Model runner: expected results for every protocol scenario.
//
//   node research/lab/xplat/analysis/predict.mjs --result <imported-result-folder> [--session 1]
//       calibrate from that session's registered calibration conditions only and print the
//       predicted median time of every scenario for Model A, Model B and the secondary models.
//   node research/lab/xplat/analysis/predict.mjs --profile <hardware-profile.json> [--protocol <p.json>]
//       run Model B (fairShare, engine simbly-sim-0.1.0) for an explicit hardware profile
//       {pCores,eCores,pSpeed[],eSpeed,streamRatePerSpeed,memoryBandwidth,work:{compute,tile,stream}}.
// Predictions are model outputs, not measurements.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { simulate } from "../../../../engine/shared/des.mjs";
import { observe, calibrate, calibrationSet, predictAll, toScenario, MODEL_A, MODEL_B, SECONDARY } from "./models.mjs";
import { REGISTERED_PROTOCOL } from "./evaluate.mjs";

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const protocol = JSON.parse(readFileSync(opt("--protocol") ?? REGISTERED_PROTOCOL, "utf8"));

if (opt("--result")) {
  const dir = opt("--result");
  const idx = Number(opt("--session") ?? 1);
  const md = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8"));
  const t = md.fields.topology?.value;
  if (!t) throw Error("topology Unknown in metadata; use evaluate.mjs which applies the protocol fallback rule");
  const topo = { P: t.performanceCores, E: t.efficiencyCores, logical: t.logicalProcessors };
  const rec = JSON.parse(readFileSync(join(dir, `session-${idx}.measurement.json`), "utf8"));
  // Only the calibration scenarios are given to the calibration (held-out medians are never read).
  const conds = new Set(calibrationSet(topo.P, topo.E));
  const obs = observe(
    { ...protocol, scenarios: protocol.scenarios.filter((s) => conds.has(s.id)) },
    rec.runs.filter((r) => conds.has(r.scenario)),
  );
  const cal = calibrate(obs, topo, protocol, protocol.models.secondary["B-ratio-transfer"].macRatios);
  const preds = predictAll(protocol, cal);
  const models = [MODEL_A, MODEL_B, ...SECONDARY].filter((m) => m === MODEL_A || cal.hw[m]);
  console.log(`calibration conditions: ${[...conds].join(", ")}  topology ${topo.P}P+${topo.E}E/${topo.logical} logical`);
  console.log(["scenario".padEnd(10), ...models.map((m) => m.slice(0, 22).padStart(23))].join(""));
  for (const sc of protocol.scenarios) console.log([sc.id.padEnd(10), ...models.map((m) => preds[sc.id][m].toFixed(3).padStart(23))].join(""));
  if (Object.keys(cal.failures).length) console.log("calibration failures:", JSON.stringify(cal.failures));
} else if (opt("--profile")) {
  const prof = JSON.parse(readFileSync(resolve(opt("--profile")), "utf8"));
  const hw = { id: "profile", evidence: prof.evidence ?? "user-supplied", ...prof };
  for (const sc of protocol.scenarios) {
    const tr = simulate(hw, toScenario(sc, prof.work), { policy: "fairShare" });
    console.log(sc.id.padEnd(10), tr.summary.makespan.toFixed(3), "s");
  }
} else {
  console.error("usage: predict.mjs --result <folder> [--session N] | --profile <profile.json> [--protocol <p.json>]");
  process.exit(2);
}
