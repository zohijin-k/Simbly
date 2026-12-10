// Simbly 3.0 · Performance Experience Engine — shared primitives.
// Pure module: no DOM, no Node APIs, no wall clock, no Math.random. Runs in Node and the browser.

// Reused unchanged from Simbly 2.0 (lab/v2/sim/engine.mjs, simbly-sim-0.1.0).
// The lab file is frozen; tests/integrity.test.mjs pins its SHA256.
export {
  simulate,
  frameAt as desFrameAt,
  fingerprint,
  canonical,
  SIM_ENGINE_VERSION,
} from "./shared/des.mjs";

export const EXPERIENCE_ENGINE_VERSION = "simbly-experience-0.2.0";

export const DES_SOURCE = Object.freeze({
  path: "lab/v2/sim/engine.mjs",
  version: "simbly-sim-0.1.0",
  sha256: "19049e623e8387e72e89aabfc855c5367a3139fa476e6861b160e5b1635b7cff",
});

/** Seeded PRNG (mulberry32). Same algorithm as the v2 measurement order shuffle. */
/** @param {number} seed */
export function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bit FNV-1a of a string — used to derive per-lane seeds deterministically. */
/** @param {string} str */
export function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** @param {number[]} xs */
export function median(xs) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** @param {number[]} xs @param {number} q */
export function quantile(xs, q) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos),
    hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

/** @param {number[]} xs */
export function cv(xs) {
  if (xs.length < 2) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(v) / m;
}
