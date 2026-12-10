#!/usr/bin/env node
// After the first conforming BLD-1 attempt: evaluate (B1, B2, B4) → rebuild registry → B3 test on the rebuilt
// registry → apply verdicts (activation gate B6) → rebuild registry. Started by research/measure/queue.mjs (step bld1-finish).
// Stops at the first failing command (exit != 0); the evaluation file is written once and never overwritten.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const run = (args, ok = [0]) => {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" });
  process.stdout.write(`$ node ${args.join(" ")}\n${r.stdout}${r.stderr}`);
  if (!ok.includes(r.status)) process.exit(r.status ?? 1);
  return r.status;
};
run(["research/validation/evaluate-bld1.mjs"]);
run(["research/tools/build-evidence.mjs"]);
const b3 = run(["--test", "tests/research/blender-engine.test.mjs"], [0, 1]) === 0 ? "pass" : "fail";
console.log(`B3 = ${b3}`);
run(["research/tools/apply-bld1.mjs", "--b3", b3]);
run(["research/tools/build-evidence.mjs"]);
