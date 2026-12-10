import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { relocatedPath } from "../research/paths.mjs";
import { createRegistry, loadPacks } from "../research/engine/index.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const readJson = (p) => JSON.parse(readFileSync(join(ROOT, relocatedPath(p)), "utf8"));
export const sha256 = (p, root = ROOT) => createHash("sha256").update(readFileSync(join(root, relocatedPath(p)))).digest("hex");

// Shared by the external archive check and the fixed-file test; never substitutes archive bytes.
export function verifyFileHashes(entries, root = ROOT) {
  const missing = entries.filter(([path]) => !existsSync(join(root, relocatedPath(path)))).map(([path]) => path);
  assert.deepEqual(missing, [], `필요한 원본 파일 없음: ${missing.join(", ")}`);
  for (const [path, expected] of entries) assert.equal(sha256(path, root), expected, path);
  return entries.length;
}

export function loadAll() {
  const regDoc = readJson("research/data/evidence/registry.json");
  const registry = createRegistry(regDoc);
  const packDoc = readJson("research/data/spec-packs.json");
  const packs = loadPacks(packDoc, registry);
  return { regDoc, registry, packDoc, packs, byId: new Map(packs.map((p) => [p.id, p])) };
}

export const clone = (x) => structuredClone(x);

/** Simulated display: refresh every `intervalMs` from 0 to `untilMs`. */
export function vsyncs(intervalMs, untilMs) {
  const out = [];
  for (let t = intervalMs; t <= untilMs; t += intervalMs) out.push(t);
  return out;
}
