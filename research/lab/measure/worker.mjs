// One OS thread per worker. Roles:
//  task       - run one fixed unit of work after the shared "go" signal, report wall time
//  background - spin compute until the shared stop flag is set (background load)
//  pool       - take tiles from a shared atomic counter until the job is exhausted
import { parentPort, workerData } from "node:worker_threads";
import { computeKernel, makeStreamBuffer, streamKernel } from "./kernels.mjs";

const { role, kind, iterations, bytes, passes, control } = workerData;
const ctl = new Int32Array(control); // [0]=go, [1]=stop, [2]=next tile, [3]=tile count
const now = () => performance.timeOrigin + performance.now();
const buffer = kind === "stream" ? makeStreamBuffer(bytes) : null;
const unit = () =>
  kind === "stream"
    ? streamKernel(buffer, passes)
    : computeKernel(iterations, 0x9e3779b9);

// JIT warm-up with a small slice so the timed run does not include compilation.
if (kind === "stream") streamKernel(buffer, 1);
else computeKernel(Math.min(iterations, 2_000_000));
parentPort.postMessage({ type: "ready" });
Atomics.wait(ctl, 0, 0); // block until go != 0

if (role === "background") {
  let rounds = 0;
  const start = now();
  while (Atomics.load(ctl, 1) === 0) {
    if (kind === "stream") streamKernel(buffer, 1);
    else computeKernel(5_000_000);
    rounds++;
  }
  parentPort.postMessage({ type: "done", start, end: now(), rounds });
} else if (role === "pool") {
  const tiles = [];
  for (;;) {
    const t = Atomics.add(ctl, 2, 1);
    if (t >= Atomics.load(ctl, 3)) break;
    const s = now();
    const checksum = unit();
    tiles.push({ tile: t, start: s, end: now(), checksum });
  }
  parentPort.postMessage({ type: "done", tiles });
} else {
  const start = now();
  const checksum = unit();
  parentPort.postMessage({ type: "done", start, end: now(), checksum });
}
