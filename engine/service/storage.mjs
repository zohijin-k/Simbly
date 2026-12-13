// Storage Experience: capacity ("how much fits") and transfer speed ("how fast it moves") are separate settings.
// Pure arithmetic: no file is created and no disk is touched. Transfer time = size / speed (constant-rate assumption).
// Capacity is NEVER an input of the transfer-time function, so a larger drive cannot make a copy faster.
import { evidenced } from "../evidence.mjs";

/** @param {number} x */
const r2 = (x) => Math.round(x * 100) / 100;
/** @param {unknown} x @returns {x is number} */
const positive = (x) => typeof x === "number" && Number.isFinite(x) && x > 0;
export const BYTES_PER_GB = 1e9; // decimal, as printed on the box (1GB = 10^9 bytes)
export const BYTES_PER_GIB = 2 ** 30;

/** How a capacity label maps to bytes and to what different systems display. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {number} capacityGb
 */
export function capacityUnits(config, capacityGb) {
  if (!positive(capacityGb)) throw Error(`capacity must be a positive number: ${capacityGb}`);
  const bytes = capacityGb * BYTES_PER_GB;
  return {
    labelGb: capacityGb,
    label: capacityLabel(capacityGb),
    bytes,
    decimalGb: capacityGb, // macOS (since 10.6) counts in decimal units
    binaryGib: r2(bytes / BYTES_PER_GIB), // systems that count in 2^30 units show a smaller number for the same bytes
    systemReserveGb: config.storage.systemReserveGb,
    usableGb: r2(capacityGb - config.storage.systemReserveGb),
  };
}

/**
 * @param {number} gb
 */
export function capacityLabel(gb) {
  return gb >= 1000 ? `${+(gb / 1000).toFixed(1)}TB` : `${gb}GB`;
}

/** Library: ordered list of added file ids (the same list is placed on every compared drive). */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {string} id
 */
export function fileSize(config, id) {
  const f = config.storage.files.find((x) => x.id === id) ?? config.storage.copySizes?.find((x) => x.id === id);
  if (!f) throw Error("unknown file " + id);
  return f.gb;
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {string[]} lib
 * @param {string} id
 */
export function addFile(config, lib, id) {
  fileSize(config, id);
  return [...lib, id];
}

/**
 * @param {string[]} lib
 * @param {string} id
 */
export function removeFile(lib, id) {
  const i = lib.lastIndexOf(id);
  return i < 0 ? lib : lib.filter((_, k) => k !== i);
}

/** Place the library on a drive in order; an item that does not fit is refused (storage full), later smaller items may still fit. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {string[]} lib
 * @param {number} capacityGb
 */
export function storageUsage(config, lib, capacityGb) {
  const u = capacityUnits(config, capacityGb);
  let used = 0;
  const stored = [],
    refused = [];
  for (const id of lib) {
    const gb = fileSize(config, id);
    if (used + gb <= u.usableGb + 1e-9) {
      used += gb;
      stored.push(id);
    } else refused.push(id);
  }
  /** @param {number} v */
  const ev = (v) => evidenced(v, "Illustrative", config.storage.evidence);
  /** @type {Record<string,number>} */
  const byId = {};
  for (const id of stored) byId[id] = (byId[id] ?? 0) + fileSize(config, id);
  return {
    capacityGb,
    units: u,
    filesGb: ev(r2(used)),
    usedGb: ev(r2(used + u.systemReserveGb)),
    freeGb: ev(r2(u.usableGb - used)),
    stored,
    refused,
    full: refused.length > 0,
    byId,
  };
}

/** Virtual copy: same size, given speed. Requires free space for the duplicate on that drive. */
/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {{sizeGb:number,speedMBps:number,capacityGb?:number|null,lib?:string[]}} options
 */
export function copyJob(config, { sizeGb, speedMBps, capacityGb = null, lib = [] }) {
  if (!positive(sizeGb)) throw Error("sizeGb must be a positive number");
  if (!positive(speedMBps)) throw Error("speedMBps must be a positive number");
  const seconds = transferSeconds(sizeGb, speedMBps);
  let refusedReason = null;
  if (capacityGb !== null) {
    const u = storageUsage(config, lib, capacityGb);
    if (/** @type {number} */ (u.freeGb.value) + 1e-9 < sizeGb) refusedReason = `남은 공간 ${u.freeGb.value}GB < 복사할 크기 ${sizeGb}GB — 용량 부족으로 복사할 수 없습니다.`;
  }
  return {
    sizeGb,
    speedMBps,
    capacityGb,
    refused: Boolean(refusedReason),
    refusedReason,
    seconds: refusedReason ? null : evidenced(seconds, "Illustrative", config.storage.evidence),
  };
}

/** Pure size/speed relation. Capacity is deliberately not a parameter. */
/**
 * @param {number} sizeGb
 * @param {number} speedMBps
 */
export function transferSeconds(sizeGb, speedMBps) {
  return (sizeGb * 1000) / speedMBps;
}

/** Progress of a copy at virtual time t (seconds). */
/**
 * @param {import("./types.d.ts").CopyJob} job
 * @param {number} t
 */
export function copyProgress(job, t) {
  if (job.refused) return { state: "refused", fraction: 0, copiedGb: 0 };
  if (t < 0) return { state: "waiting", fraction: 0, copiedGb: 0 };
  const f = Math.min(1, t / /** @type {number} */ (/** @type {NonNullable<typeof job.seconds>} */ (job.seconds).value));
  return { state: f >= 1 ? "done" : "copying", fraction: f, copiedGb: r2(job.sizeGb * f) };
}

/**
 * @param {import("./types.d.ts").ServiceConfig} config
 * @param {{sizeGb:number,speeds?:number[],capacityGb?:number|null,lib?:string[]}} options
 */
export function copyComparison(config, { sizeGb, speeds = config.storage.speedsMBps, capacityGb = null, lib = [] }) {
  if (!speeds?.length || speeds.length < 2) throw Error("compare at least two speeds");
  const jobs = speeds.map((s) => copyJob(config, { sizeGb, speedMBps: s, capacityGb, lib }));
  const done = jobs.filter((j) => !j.refused).map((j) => /** @type {number} */ (/** @type {NonNullable<typeof j.seconds>} */ (j.seconds).value));
  const slowest = done.length ? Math.max(...done) : null;
  return { sizeGb, capacityGb, jobs, rows: jobs.map((j) => ({ speedMBps: j.speedMBps, seconds: j.seconds?.value ?? null, refused: j.refused, savedVsSlowest: j.refused || slowest === null ? null : slowest - /** @type {number} */ (/** @type {NonNullable<typeof j.seconds>} */ (j.seconds).value) })) };
}
