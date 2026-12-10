// Actual execution on this device: the SAME kernel as the reference measurements
// (research/lab/measure/kernels.mjs#computeKernel), one tile at a time, handed out by the main thread.
import { computeKernel } from "../../lab/measure/kernels.mjs";

const now = () => performance.timeOrigin + performance.now();
let role = "pool",
  iterations = 0,
  stop = false,
  id = 0;

// Yield to the event loop without timer clamping so background workers can receive "stop".
const channel = new MessageChannel();
const yieldNow = () => new Promise((r) => ((channel.port1.onmessage = () => r()), channel.port2.postMessage(0)));

self.onmessage = async ({ data }) => {
  if (data.type === "init") {
    ({ role, iterations, id } = data);
    computeKernel(Math.min(iterations, 2_000_000)); // JIT warm-up, not timed
    self.postMessage({ type: "ready" });
  } else if (data.type === "go" && role === "background") {
    while (!stop) {
      computeKernel(5_000_000);
      await yieldNow();
    }
    self.postMessage({ type: "stopped" });
  } else if (data.type === "go" || data.type === "tile") {
    if (data.type === "tile") {
      const start = now();
      const checksum = computeKernel(iterations, 0x9e3779b9);
      self.postMessage({ type: "result", tile: data.tile, worker: id, start, end: now(), checksum });
    }
    self.postMessage({ type: "need" });
  } else if (data.type === "stop") stop = true;
};
