const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const ids = (x) => Array.isArray(x) && x.every((v) => typeof v === "string");
const number = (x) =>
  typeof x === "number" && Number.isFinite(x) && x > 0 && x <= 1000000;
export const validWorkspace = (w) =>
  object(w) &&
  ids(w.open) &&
  ids(w.data) &&
  object(w.overrides ?? {}) &&
  Object.values(w.overrides ?? {}).every(
    (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 64,
  );
export const validLane = (x) =>
  object(x) &&
  [30, 45, 60].includes(x.fps) &&
  [0, 60, 150].includes(x.latencyMs) &&
  ["steady", "irregular"].includes(x.pacing);
export function validChoice(id, c) {
  if (!object(c)) return false;
  if (id === "cpu")
    return (
      ["simple", "normal", "detailed"].includes(c.complexity) &&
      [1, 1.5, 2].includes(c.multiplier) &&
      Array.isArray(c.compared) &&
      c.compared.every((n) => [1, 1.5, 2].includes(n))
    );
  if (id === "gpu") return validLane(c.lane);
  if (id === "memory")
    return number(c.capacityGb) && validWorkspace(c.workspace);
  if (id === "storage")
    return (
      number(c.capacityGb) &&
      ids(c.lib ?? []) &&
      (!c.copy ||
        (object(c.copy) &&
          number(c.copy.sizeGb) &&
          [500, 1500, 3000].includes(c.copy.speedMBps) &&
          Array.isArray(c.copy.compared) &&
          c.copy.compared.every((n) => [500, 1500, 3000].includes(n))))
    );
  return false;
}
export const validChoices = (x) =>
  object(x) && Object.entries(x).every(([id, c]) => validChoice(id, c));
export const validResearchSpec = (s) =>
  object(s) &&
  typeof s.id === "string" &&
  ["render-job", "dev-build", "frame-experience", "blender-render"].includes(
    s.simulation,
  ) &&
  object(s.result) &&
  object(s.result.requirement) &&
  typeof s.result.requirement.statement === "string" &&
  (s.simulation === "frame-experience"
    ? object(s.result.requirement.condition) &&
      number(s.result.requirement.condition.targetFps)
    : number(s.result.requirement.maxSeconds));
