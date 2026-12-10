// Preservation and data-integrity tests: v2/rc assets unchanged, reuse is byte-exact, registry is reproducible.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { ROOT, readJson, sha256, verifyFileHashes } from "../helpers.mjs";
import { DES_SOURCE } from "../../research/engine/index.mjs";

const baseline = readJson("research/validation/PRESERVATION_BASELINE.json");

test("reused DES engine is byte-identical to the frozen v2 lab file", () => {
  assert.equal(sha256(DES_SOURCE.path), DES_SOURCE.sha256);
});

// Result and release archives (*.zip, .runtime/releases) were never committed to the repository; they are checked
// by npm run test:research in a workspace that still holds them. Here the same hash check uses fixed bytes. The rc.1–rc.3 source fingerprint belongs to the earlier platform
// (apps, packages, scripts, deploy …) and lives in release-fingerprint.archive.mjs with that code.
const preserved = Object.entries(baseline.preservedFiles);
const inRepo = preserved.filter(([path]) => !path.endsWith(".zip"));

test("all preserved v2 measurements and gates in the repository are unchanged", () => {
  for (const [path, expected] of inRepo) assert.equal(sha256(path), expected, path);
});

test("외부 v2 결과 압축본 해시 검사 로직: 고정 자료의 일치·변조·부재를 판별한다", () => {
  const root = join(ROOT, "tests/fixtures/research");
  const expected = [["result.bin", "0a9c57a6c37dc1595a0cbe2733263c191446639dbc2535c1d55569464d8e012e"]];
  assert.equal(verifyFileHashes(expected, root), 1);
  assert.throws(() => verifyFileHashes([["result.bin", "0".repeat(64)]], root), /result.bin/);
  assert.throws(() => verifyFileHashes([["absent.zip", expected[0][1]]], root), /필요한 원본 파일 없음: absent.zip/);
});

test("외부 rc 출시 압축본 해시 검사 로직: 고정 자료의 일치·변조를 판별한다", () => {
  const root = join(ROOT, "tests/fixtures/research");
  const expected = [["release.bin", "2d4ce9b27ef2fb1eb8a25a9dd6ca99ec6c96306ea260940782e168844e84c3c9"]];
  assert.equal(verifyFileHashes(expected, root), 1);
  assert.throws(() => verifyFileHashes([["release.bin", "0".repeat(64)]], root), /release.bin/);
});

test("v2 feasibility gate verdicts are still NOT PASSED (no PASS rewrite)", () => {
  const g = readJson("research/lab/results/feasibility-gate.json");
  const x = readJson("research/lab/xplat/results/feasibility-gate-reassessment-xplat-1.json");
  assert.equal(g.overall, "NOT PASSED");
  assert.equal(x.overall, "NOT PASSED");
  assert.match(x.gates["G5-cross-hardware-transfer"].result, /^FAIL/);
  assert.match(x.gates["G7-purchase-grade-data"].result, /^FAIL/);
  assert.equal(x.telemetryDeviation.type, "telemetry-missing");
});

test("evidence registry is reproducible from preserved raw files (no hand edits)", () => {
  const out = execFileSync(process.execPath, [join(ROOT, "research/tools/build-evidence.mjs"), "--check"], { encoding: "utf8" });
  assert.match(out, /up to date/);
});

test("EVP protocols match their sealed registrations", () => {
  for (const n of [1, 2]) {
    const reg = readJson(`research/validation/EVP-${n}.REGISTRATION.json`);
    assert.equal(sha256(reg.protocol.startsWith("v3/") ? reg.protocol : `v3/${reg.protocol}`), reg.sha256, `EVP-${n}`);
  }
});
