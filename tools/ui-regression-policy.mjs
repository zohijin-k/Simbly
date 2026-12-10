// Preserve the existing narrow CPU raster tolerance. Other CPU states qualify
// only when every input to the served product is byte-identical to the baseline.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const servedInputs = [
  "web", "engine", "data", "research/index.html", "research/web",
  "research/engine", "research/data", "research/lab/measure/kernels.mjs",
  "server.mjs", "vercel.json", ".vercelignore",
];
function inventory(root, paths) {
  const files = new Map();
  function walk(relative) {
    const absolute = join(root, relative);
    if (!existsSync(absolute)) return;
    if (statSync(absolute).isDirectory()) {
      for (const entry of readdirSync(absolute).sort())
        walk(relative + "/" + entry);
    } else files.set(relative, readFileSync(absolute));
  }
  for (const path of paths) walk(path);
  return files;
}
export function sameSourceBytes(before, after, paths = servedInputs) {
  const a = inventory(before, paths), b = inventory(after, paths);
  return a.size > 0 && a.size === b.size &&
    [...a].every(([path, bytes]) => b.has(path) && bytes.equals(b.get(path)));
}
export function isRasterOnly(item, sameSource = false, browser = "") {
  return item.route === "#/studio/cpu" && item.styleNodes === 0 &&
    item.pixels > 0 && item.maxChannelDelta <= 2 &&
    (["default", "finished"].includes(item.state) ||
      (sameSource && browser === "webkit" && item.state === "cpu-settings"));
}
