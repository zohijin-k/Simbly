// Pilot only: used to size units and check that the stream kernel saturates bandwidth.
// Output is printed, not recorded as evidence.
import { runScenario } from "./harness-lib.mjs";
const units = { compute: { iterations: 330_000_000 }, stream: { bytes: 64 * 1024 * 1024, passes: 128 } };
for (const [kind, ks] of [["compute", [1, 4, 5, 8]], ["stream", [1, 2, 4, 8]]])
  for (const k of ks) {
    const r = await runScenario({ tasks: [{ kind, count: k }] }, units);
    const d = r.tasks.map((t) => t.duration).sort((a, b) => a - b);
    console.log(kind, k, "min", d[0].toFixed(3), "max", d.at(-1).toFixed(3), "makespan", r.makespan.toFixed(3));
  }
