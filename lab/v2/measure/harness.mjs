// Simbly 2.0 feasibility measurement harness CLI.
// Usage:
//   node lab/v2/measure/harness.mjs calibrate            # pick unit sizes (not recorded as evidence)
//   node lab/v2/measure/harness.mjs run <protocol.json> <out.json>
import { calibrate, run } from "./harness-lib.mjs";
const [cmd, a, b] = process.argv.slice(2);
if (cmd === "calibrate") await calibrate();
else if (cmd === "run") await run(a, b);
else {
  console.error("usage: harness.mjs calibrate | run <protocol.json> <out.json>");
  process.exit(2);
}
