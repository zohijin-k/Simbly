// Preservation and data-integrity tests: v2/rc assets unchanged, reuse is byte-exact, registry is reproducible.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readJson, sha256 } from "./helpers.mjs";
import { DES_SOURCE } from "../engine/index.mjs";

const baseline = readJson("v3/validation/PRESERVATION_BASELINE.json");

test("reused DES engine is byte-identical to the frozen v2 lab file", () => {
  assert.equal(sha256(DES_SOURCE.path), DES_SOURCE.sha256);
});

// Result and release archives (*.zip, .runtime/releases) were never committed to the repository; they are checked
// only in a workspace that still holds them. The rc.1–rc.3 source fingerprint belongs to the earlier platform
// (apps, packages, scripts, deploy …) and lives in release-fingerprint.archive.mjs with that code.
const preserved = Object.entries(baseline.preservedFiles);
const inRepo = preserved.filter(([path]) => !path.endsWith(".zip"));
const resultArchives = preserved.filter(([path]) => path.endsWith(".zip"));
const absent = (paths) => paths.some((p) => !existsSync(join(ROOT, p))) && "archive kept outside the repository";

test("all preserved v2 measurements and gates in the repository are unchanged", () => {
  for (const [path, expected] of inRepo) assert.equal(sha256(path), expected, path);
});

test("preserved v2 result archives are unchanged", { skip: absent(resultArchives.map(([p]) => p)) }, () => {
  for (const [path, expected] of resultArchives) assert.equal(sha256(path), expected, path);
});

test("rc.1–rc.3 release archives are unchanged", { skip: absent(Object.keys(baseline.archives)) }, () => {
  for (const [path, expected] of Object.entries(baseline.archives)) assert.equal(sha256(path), expected, path);
});

test("v2 feasibility gate verdicts are still NOT PASSED (no PASS rewrite)", () => {
  const g = readJson("lab/v2/results/feasibility-gate.json");
  const x = readJson("lab/v2/xplat/results/feasibility-gate-reassessment-xplat-1.json");
  assert.equal(g.overall, "NOT PASSED");
  assert.equal(x.overall, "NOT PASSED");
  assert.match(x.gates["G5-cross-hardware-transfer"].result, /^FAIL/);
  assert.match(x.gates["G7-purchase-grade-data"].result, /^FAIL/);
  assert.equal(x.telemetryDeviation.type, "telemetry-missing");
});

test("evidence registry is reproducible from preserved raw files (no hand edits)", () => {
  const out = execFileSync(process.execPath, [join(ROOT, "v3/tools/build-evidence.mjs"), "--check"], { encoding: "utf8" });
  assert.match(out, /up to date/);
});

test("EVP protocols match their sealed registrations", () => {
  for (const n of [1, 2]) {
    const reg = readJson(`v3/validation/EVP-${n}.REGISTRATION.json`);
    assert.equal(sha256(reg.protocol.startsWith("v3/") ? reg.protocol : `v3/${reg.protocol}`), reg.sha256, `EVP-${n}`);
  }
});
