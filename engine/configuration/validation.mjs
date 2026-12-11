import { GPU_CRITERIA, gpuComparisonAxis, sameGpuLane, validGpuCompared, validGpuLane } from "../service/gpu.mjs";

/** @param {unknown} x @returns {x is Record<string,unknown>} */
const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** @param {unknown} x @returns {x is string[]} */
const ids = (x) => Array.isArray(x) && x.every((v) => typeof v === "string");
/** @param {unknown} x @returns {x is number} */
const number = (x) =>
  typeof x === "number" && Number.isFinite(x) && x > 0 && x <= 1000000;
/** @param {unknown} w */
export const validWorkspace = (w) =>
  object(w) &&
  ids(w.open) &&
  ids(w.data) &&
  object(w.overrides ?? {}) &&
  Object.values(w.overrides ?? {}).every(
    (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 64,
  );
/** @param {string} id @param {unknown} c */
export function validChoice(id, c) {
  if (!object(c)) return false;
  if (id === "cpu")
    return (
      ["simple", "normal", "detailed"].includes(/** @type {string} */ (c.complexity)) &&
      [1, 1.5, 2].includes(/** @type {number} */ (c.multiplier)) &&
      Array.isArray(c.compared) &&
      c.compared.every((n) => [1, 1.5, 2].includes(n))
    );
  if (id === "gpu") {
    if ("lane" in c) return validGpuLane(c.lane);
    const entries = Object.entries(c);
    return entries.length > 0 && entries.every(([key, pick]) => {
      if (!GPU_CRITERIA.some((criterion) => criterion === key) || !object(pick)) return false;
      const { lane, compared } = pick;
      return validGpuLane(lane) && (key === "unknown" || (
        validGpuCompared(compared) && gpuComparisonAxis(compared) === key &&
        compared.some((candidate) => sameGpuLane(candidate, lane))
      ));
    });
  }
  if (id === "memory")
    return number(c.capacityGb) && validWorkspace(c.workspace);
  if (id === "storage")
    return (
      (c.capacityGb === undefined ? Boolean(c.copy) : number(c.capacityGb)) &&
      ids(c.lib ?? []) &&
      (!c.copy ||
        (object(c.copy) &&
          number(c.copy.sizeGb) &&
          [500, 1500, 3000].includes(/** @type {number} */ (c.copy.speedMBps)) &&
          Array.isArray(c.copy.compared) &&
          c.copy.compared.every((n) => [500, 1500, 3000].includes(n))))
    );
  return false;
}
/** @param {unknown} x @returns {x is import("../service/types.d.ts").StoredExperienceChoices} */
export const validChoices = (x) =>
  object(x) && Object.entries(x).every(([id, c]) => validChoice(id, c));
/** @param {unknown} s */
export const validResearchSpec = (s) =>
  object(s) &&
  typeof s.id === "string" &&
  ["render-job", "dev-build", "frame-experience", "blender-render"].includes(
    /** @type {string} */ (s.simulation),
  ) &&
  object(s.result) &&
  object(s.result.requirement) &&
  typeof s.result.requirement.statement === "string" &&
  (s.simulation === "frame-experience"
    ? object(s.result.requirement.condition) &&
      number(s.result.requirement.condition.targetFps)
    : number(s.result.requirement.maxSeconds));
