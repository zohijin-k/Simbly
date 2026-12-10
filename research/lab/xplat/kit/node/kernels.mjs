// Directly controlled CPU workloads for the Simbly 2.0 feasibility gate.
// Both kernels are deterministic: same parameters -> same checksum.
// They are NOT models of any real application (Blender, games, browsers).

/** Compute-bound: integer xorshift32 loop, working set in registers / L1. */
export function computeKernel(iterations, seed = 0x9e3779b9) {
  let x = seed | 0;
  let acc = 0;
  for (let i = 0; i < iterations; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    acc = (acc + (x & 0xffff)) | 0;
  }
  return acc >>> 0;
}

/** Memory-streaming: repeated read reduction over a buffer larger than the M2 SLC. */
export function makeStreamBuffer(bytes) {
  const a = new Float64Array(bytes / 8);
  for (let i = 0; i < a.length; i++) a[i] = (i % 1024) * 0.5; // touch every page
  return a;
}
export function streamKernel(buffer, passes) {
  let s0 = 0,
    s1 = 0,
    s2 = 0,
    s3 = 0;
  const n = buffer.length - (buffer.length % 4);
  for (let p = 0; p < passes; p++)
    for (let i = 0; i < n; i += 4) {
      s0 += buffer[i];
      s1 += buffer[i + 1];
      s2 += buffer[i + 2];
      s3 += buffer[i + 3];
    }
  return s0 + s1 + s2 + s3;
}
