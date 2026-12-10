// Protocol registration (Phase 5): write-once registrations, BLD-1 candidate kept unregistered until the official
// Blender hashes exist, archive verification against the official checksum file. Temp dirs only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT, readJson } from "../helpers.mjs";
import { register } from "../../research/tools/register-protocol.mjs";
import { verifyArchive, parseChecksums } from "../../research/tools/verify-blender-archive.mjs";

const H = (c) => c.repeat(64);

test("BLD-1: draft preserved, candidate pins 4.5.17 CPU with registered image tolerance, NOT registered, no measurement", () => {
  const draft = readJson("research/validation/BLD-1.protocol.draft.json");
  assert.equal(draft.status, "draft");
  assert.equal(draft.workload.blender.version, null, "the Phase 4 draft is unchanged");
  const c = readJson("research/validation/BLD-1.protocol.candidate.json");
  assert.equal(c.status, "candidate");
  assert.equal(c.workload.blender.version, "4.5.17");
  assert.equal(c.workload.blender.binarySha256, null);
  assert.equal(c.criteria.B5.pass, "PSNR >= 40 dB AND meanAbsDiff <= 1.0 (8-bit levels)");
  assert.equal(c.criteria.B2.pass, draft.criteria.B2.pass, "same-device determinism rule unchanged");
  assert.match(c.cpuGpu, /never mixed/);
  assert.match(c.notClaimed, /viewport/);
  assert.ok(readJson("research/workload-kit/protocol/WK-1.protocol.json").criteria.W6.pass.startsWith(c.criteria.B5.pass), "WK-1 W6 and BLD-1 B5 use the same tolerance");
  // Registered in Phase 5 after install approval: the registered file is the candidate with only the open fields filled.
  const reg = readJson("research/validation/BLD-1.REGISTRATION.json");
  const p = readJson("research/validation/BLD-1.protocol.json");
  const strip = (x) => {
    const y = structuredClone(x);
    delete y.status; delete y.registration.registeredAt; delete y.workload.blender.binarySha256; delete y.workload.blender.officialHashes;
    return y;
  };
  assert.deepEqual(strip(p), strip(c), "registered protocol = candidate + filled hashes");
  assert.equal(p.workload.blender.officialHashes.macArchiveSha256, "42e93c32d8c7a2eff057139de332fbab029ba21d08163b14269e7c342163e406", "official blender-4.5.17.sha256 line");
  assert.equal(p.workload.blender.officialHashes.windowsArchiveSha256, "282b9bfc14065d6341c0d70d83992f80bde09d99e0099bff260c94bbec93803d");
  assert.equal(reg.windowsExecutableSha256, p.workload.blender.officialHashes.windowsExecutableSha256);
  const compat = readJson("research/results/bld1-compat-check.json");
  assert.ok(Date.parse(compat.ranAt) < Date.parse(reg.registeredAt), "compatibility check (disclosed) ran before registration");
  assert.match(p.preRegistrationDisclosure.what, /not evidence/);
});

function fakeRoot() {
  const r = mkdtempSync(join(tmpdir(), "simbly-reg-"));
  mkdirSync(join(r, "research/validation"), { recursive: true });
  mkdirSync(join(r, "research/workload-kit/protocol"), { recursive: true });
  copyFileSync(join(ROOT, "research/validation/BLD-1.protocol.candidate.json"), join(r, "research/validation/BLD-1.protocol.candidate.json"));
  copyFileSync(join(ROOT, "research/workload-kit/protocol/WK-1.protocol.json"), join(r, "research/workload-kit/protocol/WK-1.protocol.json"));
  return r;
}

test("registration is write-once and records the file SHA256", () => {
  const r = fakeRoot();
  const rec = register("wk-1", {}, { root: r, now: new Date("2026-11-30T00:00:00Z") });
  assert.equal(rec.sha256, createHash("sha256").update(readFileSync(join(r, "research/workload-kit/protocol/WK-1.protocol.json"))).digest("hex"));
  assert.throws(() => register("wk-1", {}, { root: r }), /never replaced/);
  assert.throws(() => register("nope", {}, { root: r }), /unknown/);
});

test("BLD-1 registration requires every official hash; fills only the open fields; the recorder pin is set", () => {
  const r = fakeRoot();
  assert.throws(() => register("bld-1", {}, { root: r }), /required/);
  const args = { "mac-archive-sha256": H("a"), "windows-archive-sha256": H("b"), "mac-executable-sha256": H("c"), "windows-executable-sha256": H("d"), "sha256-source": "https://download.blender.org/release/Blender4.5/blender-4.5.17.sha256" };
  assert.throws(() => register("bld-1", { ...args, "mac-archive-sha256": "XYZ" }, { root: r }), /64 lowercase hex/);
  const rec = register("bld-1", args, { root: r, now: new Date("2026-12-01T00:00:00Z") });
  const p = JSON.parse(readFileSync(join(r, "research/validation/BLD-1.protocol.json"), "utf8"));
  assert.equal(p.workload.blender.binarySha256, H("c"));
  assert.equal(p.workload.blender.version, "4.5.17");
  assert.equal(rec.windowsExecutableSha256, H("d"));
  const cand = readJson("research/validation/BLD-1.protocol.candidate.json");
  const strip = (x) => {
    const y = structuredClone(x);
    delete y.status; delete y.registration.registeredAt; delete y.workload.blender.binarySha256; delete y.workload.blender.officialHashes;
    return y;
  };
  assert.deepEqual(strip(p), strip(cand), "nothing else changes at registration");
  assert.throws(() => register("bld-1", args, { root: r }), /never replaced/);
});

test("Blender archive verification: matches only the official line for a pinned file name", () => {
  const d = mkdtempSync(join(tmpdir(), "simbly-bver-"));
  const a = join(d, "blender-4.5.17-windows-x64.zip");
  writeFileSync(a, "not really blender");
  const good = createHash("sha256").update("not really blender").digest("hex");
  const sums = join(d, "blender-4.5.17.sha256");
  writeFileSync(sums, `${H("0")}  blender-4.5.17-macos-arm64.dmg\n${good}  blender-4.5.17-windows-x64.zip\n`);
  assert.equal(verifyArchive(a, sums).ok, true);
  writeFileSync(sums, `${H("0")}  blender-4.5.17-windows-x64.zip\n`);
  assert.match(verifyArchive(a, sums).reason, /mismatch/);
  writeFileSync(sums, `${good}  other.zip\n`);
  assert.match(verifyArchive(a, sums).reason, /not listed/);
  const wrong = join(d, "blender-4.2.3-windows-x64.zip");
  writeFileSync(wrong, "x");
  assert.match(verifyArchive(wrong, sums).reason, /not a pinned/);
  assert.equal(parseChecksums(`${H("A")} *f.zip`).get("f.zip"), H("a"));
});
