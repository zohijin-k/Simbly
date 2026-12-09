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

test("all preserved v2 measurements, gates and result archives are unchanged", () => {
  for (const [path, expected] of Object.entries(baseline.preservedFiles)) assert.equal(sha256(path), expected, path);
});

test("rc.1–rc.3 release archives are unchanged", () => {
  for (const [path, expected] of Object.entries(baseline.archives)) {
    assert.ok(existsSync(join(ROOT, path)), path + " missing");
    assert.equal(sha256(path), expected, path);
  }
});

test("rc source fingerprint is unchanged (Simbly 3.0 lives outside the fingerprint scope)", async () => {
  const cwd = process.cwd();
  process.chdir(ROOT);
  try {
    const m = await import(join(ROOT, "scripts/release-source.mjs"));
    assert.equal(m.sourceSha(m.releaseSourceBytes()), baseline.rcSourceFingerprint);
  } finally {
    process.chdir(cwd);
  }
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
