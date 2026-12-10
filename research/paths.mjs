// Historical evidence and sealed registration documents retain their original
// path labels and exact bytes. Resolve those labels to the current locations
// only at the filesystem boundary.
export function relocatedPath(path) {
  if (path === "lab/v2/sim/engine.mjs") return "engine/shared/des.mjs";
  if (path.startsWith("lab/v2/")) return "research/lab/" + path.slice(7);
  if (path.startsWith("v3/data/service/") || path === "v3/data/validation-status.json") return path.slice(3);
  if (path.startsWith("v3/")) return "research/" + path.slice(3);
  return path;
}
export function historicalPath(path) {
  if (path === "engine/shared/des.mjs") return "lab/v2/sim/engine.mjs";
  if (path.startsWith("research/lab/")) return "lab/v2/" + path.slice(13);
  if (path.startsWith("research/")) return "v3/" + path.slice(9);
  if (path.startsWith("data/service/") || path === "data/validation-status.json") return "v3/" + path;
  return path;
}
