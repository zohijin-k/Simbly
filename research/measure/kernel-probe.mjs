// Single-thread compute probe (A-c1 unit: 330M iterations of the reference kernel). Prints JSON.
// Used by DEV-1 criterion D4 to indirectly check that a QoS clamp moves work to slower (efficiency) cores.
import { computeKernel } from "../../lab/v2/measure/kernels.mjs";

computeKernel(2_000_000); // JIT warm-up, untimed
const t0 = performance.now();
const checksum = computeKernel(330_000_000, 0x9e3779b9);
process.stdout.write(JSON.stringify({ seconds: (performance.now() - t0) / 1000, checksum }) + "\n");
