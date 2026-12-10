// Byte-identical source verification and evidence-based raster policy.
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
// Evidence must come from an actual second capture of the pinned source. The
// candidate must match that replay pixel-for-pixel; a blanket <=2 allowance
// or an exception based only on the route/browser is never sufficient.
export function isRasterOnly(item, proof = null) {
  return item.pixels > 0 && item.maxChannelDelta <= 2 && item.styleNodes === 0 &&
    proof?.sameSourceVerified === true && proof.pixels > 0 &&
    proof.maxChannelDelta <= 2 && proof.styleNodes === 0 && proof.candidatePixels === 0;
}
