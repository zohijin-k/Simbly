import { readFileSync, readdirSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
export const sourceSha = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");
export function releaseSourceBytes() {
  const sources = {};
  const ignored = new Set([
    "node_modules",
    "target",
    "dist",
    ".agents",
    ".codex",
  ]);
  function walk(dir) {
    for (const name of readdirSync(dir).sort()) {
      if (
        ignored.has(name) ||
        name.startsWith(".next") ||
        name.endsWith(".tsbuildinfo") ||
        join(dir, name) === "deploy/approvals.json"
      )
        continue;
      const path = join(dir, name),
        st = lstatSync(path);
      if (st.isDirectory()) walk(path);
      else if (st.isFile()) sources[path] = sourceSha(readFileSync(path));
      else
        throw Error(
          "Source links/special files require explicit review: " + path,
        );
    }
  }
  for (const dir of [
    "apps",
    "packages",
    "scripts",
    "tests",
    "datasets/schemas",
    "deploy",
    ".github",
  ])
    walk(dir);
  for (const file of [
    "package.json",
    "package-lock.json",
    "release.config.json",
    "tsconfig.tests.json",
    "playwright.config.ts",
    "playwright.secure.config.ts",
  ])
    sources[file] = sourceSha(readFileSync(file));
  return JSON.stringify(sources, null, 2) + "\n";
}
