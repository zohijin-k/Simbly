#!/usr/bin/env node
// Verify a downloaded official Blender archive against the official blender.org checksum file. Read-only:
// downloads nothing, installs nothing, executes nothing from the archive.
//   node research/tools/verify-blender-archive.mjs <blender-4.5.17-macos-arm64.dmg> <blender-4.5.17.sha256>
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

export const PINNED = Object.freeze({ version: "4.5.17", files: ["blender-4.5.17-macos-arm64.dmg", "blender-4.5.17-windows-x64.zip"] });

/** Parse "<64 hex>  <filename>" lines (sha256sum format, optional leading '*'). */
export function parseChecksums(text) {
  const out = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(\S+)\s*$/.exec(line.trim());
    if (m) out.set(m[2], m[1].toLowerCase());
  }
  return out;
}

export function verifyArchive(archivePath, checksumPath) {
  const name = basename(archivePath);
  if (!PINNED.files.includes(name)) return { ok: false, name, reason: `not a pinned Blender ${PINNED.version} archive name` };
  const want = parseChecksums(readFileSync(checksumPath, "utf8")).get(name);
  if (!want) return { ok: false, name, reason: "file name not listed in the checksum file" };
  const got = createHash("sha256").update(readFileSync(archivePath)).digest("hex");
  return { ok: got === want, name, bytes: statSync(archivePath).size, sha256: got, expected: want, reason: got === want ? null : "SHA256 mismatch — do not install" };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [a, c] = process.argv.slice(2);
  if (!a || !c) {
    console.error("usage: verify-blender-archive.mjs <archive> <blender-4.5.17.sha256>");
    process.exit(2);
  }
  const r = verifyArchive(a, c);
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.ok ? 0 : 1);
}
