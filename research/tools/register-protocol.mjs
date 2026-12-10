#!/usr/bin/env node
// Register a protocol BEFORE its first measurement: writes <REGISTRATION>.json {id, file, sha256, registeredAt} once
// (flag "wx": an existing registration is never overwritten). Changing a registered file afterwards makes every
// recorder/importer refuse it; corrections go to an ERRATA file, never into the registered protocol.
//
//   node research/tools/register-protocol.mjs wk-1
//   node research/tools/register-protocol.mjs bld-1 --mac-archive-sha256 <hex> --windows-archive-sha256 <hex> \
//        --mac-executable-sha256 <hex> --windows-executable-sha256 <hex> --sha256-source <url-or-file>
//
// BLD-1 is registered only with the official Blender 4.5.17 hashes: the archive SHA256 values must come from the
// official blender.org .sha256 file (verified by research/tools/verify-blender-archive.mjs) and the executable SHA256 from
// the installed / unpacked build. Nothing here downloads or installs anything.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
export const TARGETS = {
  "wk-1": { id: "simbly-v3-wk-1", file: "research/workload-kit/protocol/WK-1.protocol.json", registration: "research/workload-kit/protocol/WK-1.REGISTRATION.json" },
  "bld-1": {
    id: "simbly-v3-bld-1",
    candidate: "research/validation/BLD-1.protocol.candidate.json",
    file: "research/validation/BLD-1.protocol.json",
    registration: "research/validation/BLD-1.REGISTRATION.json",
    requires: ["mac-archive-sha256", "windows-archive-sha256", "mac-executable-sha256", "windows-executable-sha256", "sha256-source"],
  },
};
const HEX = /^[0-9a-f]{64}$/;

export function register(name, args = {}, { root = ROOT, now = new Date() } = {}) {
  const t = TARGETS[name];
  if (!t) throw Error(`unknown protocol ${name}`);
  const regPath = join(root, t.registration);
  if (existsSync(regPath)) throw Error(`${t.registration} exists; a registration is never replaced`);
  for (const k of t.requires ?? []) {
    if (!args[k]) throw Error(`--${k} is required`);
    if (k.endsWith("sha256") && !HEX.test(args[k])) throw Error(`--${k} must be 64 lowercase hex characters`);
  }
  if (t.candidate) {
    // Fill only the fields the candidate leaves open, then freeze it as the protocol file.
    if (existsSync(join(root, t.file))) throw Error(`${t.file} exists already`);
    const p = JSON.parse(readFileSync(join(root, t.candidate), "utf8"));
    p.status = "registered";
    p.workload.blender.binarySha256 = args["mac-executable-sha256"]; // what record-blender.mjs pins on R1
    p.workload.blender.officialHashes = {
      macArchiveSha256: args["mac-archive-sha256"],
      windowsArchiveSha256: args["windows-archive-sha256"],
      macExecutableSha256: args["mac-executable-sha256"],
      windowsExecutableSha256: args["windows-executable-sha256"],
      sha256Source: args["sha256-source"],
    };
    p.registration.registeredAt = now.toISOString();
    writeFileSync(join(root, t.file), JSON.stringify(p, null, 2) + "\n", { flag: "wx" });
  }
  const buf = readFileSync(join(root, t.file));
  const rec = {
    schema: "simbly-v3-registration-1",
    id: t.id,
    file: t.file,
    sha256: createHash("sha256").update(buf).digest("hex"),
    registeredAt: now.toISOString(),
    rule: "Registered before the first measurement. Only the first conforming attempt after this time is judged.",
  };
  if (t.candidate) {
    rec.windowsExecutableSha256 = args["windows-executable-sha256"];
    rec.macExecutableSha256 = args["mac-executable-sha256"];
    rec.windowsArchiveSha256 = args["windows-archive-sha256"];
    rec.macArchiveSha256 = args["mac-archive-sha256"];
  }
  writeFileSync(regPath, JSON.stringify(rec, null, 2) + "\n", { flag: "wx" });
  return rec;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [name, ...rest] = process.argv.slice(2);
  const args = {};
  for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, "")] = rest[i + 1];
  try {
    console.log(JSON.stringify(register(name, args), null, 2));
  } catch (e) {
    console.error(`refused: ${e.message}`);
    process.exit(2);
  }
}
