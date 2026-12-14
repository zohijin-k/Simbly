// Service Phase 1 · Demo 1 — configuration loading and validation.
// Pure module (no DOM, no Node APIs). The config is data/service/demo1.json; its records are validated with the
// existing Evidence Registry validator so every Demo 1 number resolves to an Illustrative record.
import { createRegistry } from "../evidence.mjs";

export const SERVICE_ENGINE_VERSION = "simbly-service-0.1.0";
export const EXPERIENCES = Object.freeze(["cpu", "gpu", "memory", "storage"]);

/** @param {unknown} x */
const pos = (x) => typeof x === "number" && Number.isFinite(x) && x > 0;
/** @param {unknown} x */
const nonNegative = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
/** A condition list must have at least one entry; `[].every(...)` alone would pass an empty list. */
/** @template T @param {T[]|undefined} xs @param {(x:T)=>boolean} ok */
const list = (xs, ok) => Array.isArray(xs) && xs.length > 0 && xs.every(ok);

/**
 * @param {import("./types.d.ts").ServiceConfig} doc
 * @returns {import("./types.d.ts").ServiceConfig}
 */
export function loadServiceConfig(doc) {
  const errs = [];
  const registry = createRegistry({ records: doc?.records ?? [] }); // throws on invalid records
  for (const r of registry.list()) if (r.class !== "Illustrative") errs.push(`${r.id}: Demo 1 records must be Illustrative`);
  /** @param {import("./types.d.ts").ExperienceId} sec */
  const needIds = (sec) => (doc?.[sec]?.evidence ?? []).forEach((id) => registry.get(id) || errs.push(`${sec}: evidence ${id} missing`));
  for (const sec of /** @type {readonly import("./types.d.ts").ExperienceId[]} */ (EXPERIENCES)) {
    if (!doc?.[sec]) errs.push(`${sec} section missing`);
    else if (!doc[sec].evidence?.length) errs.push(`${sec}: evidence ids required`);
    else needIds(sec);
  }
  const { cpu, gpu, memory, storage } = doc ?? {};
  if (cpu) {
    if (!(Number.isInteger(cpu.baseline?.cores) && cpu.baseline.cores > 0 && pos(cpu.baseline.speedPerCore))) errs.push("cpu.baseline invalid");
    if (!(Number.isInteger(cpu.tiles) && cpu.tiles > 0)) errs.push("cpu.tiles invalid");
    // Multipliers must also lie inside the range runCpuLane accepts, so a config cannot list a step that fails later.
    const [lo, hi] = cpu.multiplierRange ?? [0.5, 3];
    if (!list(cpu.multipliers, (m) => pos(m) && m >= lo && m <= hi)) errs.push("cpu.multipliers invalid");
    if (!list(cpu.complexity, (c) => Boolean(c.id) && pos(c.tileWork))) errs.push("cpu.complexity invalid");
    else if (!cpu.complexity.some((c) => c.id === cpu.defaultComplexity)) errs.push("cpu.defaultComplexity invalid");
  }
  if (gpu) {
    if (!list(gpu.fps, pos)) errs.push("gpu.fps invalid");
    if (!list(gpu.latencyMs, nonNegative)) errs.push("gpu.latencyMs invalid");
    if (!gpu.pacing?.steady || !gpu.pacing?.irregular) errs.push("gpu.pacing needs steady and irregular");
  }
  if (memory) {
    if (!list(memory.capacities, pos)) errs.push("memory.capacities invalid");
    if (!nonNegative(memory.systemGb)) errs.push("memory.systemGb invalid");
    const ids = new Set(memory.programs?.map((p) => p.id));
    if (!list(memory.programs, (p) => Boolean(p.id) && nonNegative(p.gb))) errs.push("memory.programs invalid");
    if (!memory.data?.every((d) => d.id && nonNegative(d.gb) && ids.has(d.program))) errs.push("memory.data must reference programs");
  }
  if (storage) {
    if (!list(storage.capacitiesGb, pos)) errs.push("storage.capacitiesGb invalid");
    if (!list(storage.speedsMBps, pos)) errs.push("storage.speedsMBps invalid");
    if (!nonNegative(storage.systemReserveGb)) errs.push("storage.systemReserveGb invalid");
    if (!list(storage.files, (f) => Boolean(f.id) && pos(f.gb))) errs.push("storage.files invalid");
    if (!pos(storage.playbackSpeed)) errs.push("storage.playbackSpeed invalid");
  }
  if (errs.length) throw Error("Invalid Demo 1 config:\n" + errs.join("\n"));
  return Object.freeze({ ...doc, registry });
}

/** MacBook option facts: product specs with an official source and a check date. Never performance evidence. */
/** @template {import("../configuration/catalog.mjs").MacModel} T @param {T} doc */
export function loadMacOptions(doc) {
  const errs = [];
  const s = doc?.source;
  if (!s?.url?.startsWith("https://") || !/^\d{4}-\d{2}-\d{2}$/.test(s?.checkedAt ?? "") || !s?.publisher) errs.push("source needs publisher, https url and checkedAt (YYYY-MM-DD)");
  for (const g of doc?.groups ?? []) {
    if (!g.options?.length) errs.push(`${g.id}: options required`);
    if (!g.experiences?.every((e) => EXPERIENCES.includes(e.id))) errs.push(`${g.id}: unknown experience link`);
    if (!g.notLinked) errs.push(`${g.id}: notLinked statement required (no automatic performance link)`);
    for (const o of g.options ?? []) if ("speedup" in o || "fps" in o || "seconds" in o) errs.push(`${g.id}/${o.id}: options must not carry performance values`);
  }
  if (!doc?.groups?.length) errs.push("groups required");
  if (errs.length) throw Error("Invalid MacBook options:\n" + errs.join("\n"));
  return doc;
}
