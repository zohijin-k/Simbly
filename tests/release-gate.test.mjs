import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { evaluateRelease } from "../scripts/release-policy.mjs";
import { verifyProductionBundle } from "../scripts/production-policy.mjs";
const hash = "a".repeat(64),
  source = "b".repeat(64),
  commit = "c".repeat(40);
// Pure test records only: never written as operator approvals or production data.
function evidence() {
  const bound = { artifactSha256: hash, sourceSha256: source, accepted: true };
  return {
    candidate: {
      productVersion: "0.2.0-rc.2",
      sourceCommit: commit,
      sourceSha256: source,
      dataset: { sha256: hash },
    },
    artifact: {
      valid: true,
      version: "0.2.0-rc.2",
      archiveSha256: hash,
      sourceSha256: source,
    },
    dataset: {
      status: "Published",
      publicRedistributionApproved: true,
      coreConfigurationVerified: true,
      catalogComponents: 8,
      sha256: hash,
    },
    local: {
      ...bound,
      checks: Object.fromEntries(
        [
          "format",
          "lint",
          "typecheck",
          "contracts",
          "core",
          "api",
          "build",
          "legacyBrowser",
          "secureBrowser",
          "prototype",
          "data",
          "dependencyAudit",
        ].map((k) => [k, true]),
      ),
    },
    external: {
      remoteCi: {
        status: "passed",
        commit,
        sourceSha256: source,
        url: "https://ci.example.invalid/run/1",
      },
      staging: { ...bound, url: "https://staging.example.invalid" },
      security: { ...bound },
      recovery: { ...bound },
      datasetAcceptance: { ...bound, datasetSha256: hash },
      monitoring: { ...bound },
      runtime: { ...bound },
      product: { ...bound },
      dependencySupport: { ...bound },
      operator: { ...bound, approved: true },
      authenticationProviderReviewed: true,
      secretManagementReviewed: true,
      privacyAndRetentionReviewed: true,
      termsAndNoticesReviewed: true,
    },
  };
}
test("gate requires current source/archive, complete local checks and deployed evidence", () => {
  assert.equal(
    evaluateRelease(evidence()).status,
    "Ready for operator-approved deployment",
  );
  for (const field of [
    "security",
    "recovery",
    "monitoring",
    "operator",
    "datasetAcceptance",
    "runtime",
    "product",
    "dependencySupport",
  ]) {
    const e = evidence();
    delete e.external[field];
    assert.equal(evaluateRelease(e).status, "Blocked", field);
  }
  const e = evidence();
  e.local.checks.build = false;
  assert.equal(evaluateRelease(e).gates.localVerification, false);
});
test("stale candidate approvals, local summary and CI SHA cannot open gate", () => {
  for (const field of [
    "staging",
    "security",
    "recovery",
    "operator",
    "monitoring",
    "datasetAcceptance",
    "runtime",
    "product",
    "dependencySupport",
  ]) {
    const e = evidence();
    e.external[field].artifactSha256 = "d".repeat(64);
    assert.equal(evaluateRelease(e).status, "Blocked");
  }
  const e = evidence();
  e.local.sourceSha256 = "d".repeat(64);
  e.external.remoteCi.commit = "d".repeat(40);
  assert.equal(evaluateRelease(e).gates.localVerification, false);
  assert.equal(evaluateRelease(e).gates.remoteCiPassed, false);
});
test("missing Git commit, invalid staging protocol and unverified catalog stay blocked", () => {
  const e = evidence();
  e.candidate.sourceCommit = null;
  e.external.staging.url = "http://localhost";
  e.dataset.coreConfigurationVerified = false;
  const r = evaluateRelease(e);
  for (const key of [
    "remoteCiPassed",
    "httpsStagingAccepted",
    "publishedVerifiedCatalog",
  ])
    assert.equal(r.gates[key], false);
  assert.equal(evaluateRelease({}).status, "Blocked");
});
test("packaging refuses rc.1 reuse before touching existing archive", () => {
  const dir = mkdtempSync(tmpdir() + "/simbly-package-test-");
  try {
    mkdirSync(dir + "/.runtime/releases/simbly-0.2.0-rc.1", {
      recursive: true,
    });
    writeFileSync(
      dir + "/release.config.json",
      JSON.stringify({ version: "0.2.0-rc.1" }),
    );
    const path = dir + "/.runtime/releases/simbly-0.2.0-rc.1.tar.gz";
    writeFileSync(path, "immutable archive sentinel");
    const result = spawnSync(
      process.execPath,
      [resolve("scripts/release-artifact.mjs"), "0.2.0-rc.1"],
      { encoding: "utf8", cwd: dir },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Immutable release already exists/);
    assert.equal(readFileSync(path, "utf8"), "immutable archive sentinel");
  } finally {
    rmSync(dir, { recursive: true });
  }
});
test("public publisher rejects development data and downstream-only clearance", () => {
  const fixture = JSON.parse(
    readFileSync("datasets/synthetic/small.json"),
  ).catalog;
  assert.throws(
    () => verifyProductionBundle({ catalog: fixture }, []),
    /real, non-fixture/,
  );
  const catalog = JSON.parse(
    readFileSync(
      "datasets/real/" +
        JSON.parse(readFileSync("datasets/real/current.json")).file,
    ),
  );
  assert.throws(
    () =>
      verifyProductionBundle(
        { catalog, sources: [{ id: catalog.components[0].sourceRef }] },
        [
          {
            id: catalog.components[0].sourceRef,
            redistribution: "Approved",
            commercial: "Approved",
          },
        ],
      ),
    /Explicit public source clearance/,
  );
});

test("archive verification rejects changed bytes, unlisted entries and unsafe paths", () => {
  const result = spawnSync("python3", ["tests/release_archive_test.py"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
});

test("public publisher rejects duplicate observations and incomplete non-reference field evidence", () => {
  const catalog = JSON.parse(
    readFileSync(
      "datasets/real/" +
        JSON.parse(readFileSync("datasets/real/current.json")).file,
    ),
  );
  const source = catalog.components[0].sourceRef;
  // Isolated mock reviewer record used only for these rejection paths; never published.
  const reviews = [
    {
      id: source,
      redistribution: "Approved",
      commercial: "Approved",
      modification: "Approved",
      reviewer: "Unit test only",
      reviewedAt: "2026-11-26T00:00:00Z",
      evidenceUrl: "https://test.invalid",
    },
  ];
  const input = {
    catalog,
    sources: [{ id: source }],
    observations: [
      { componentVersionId: "duplicate", fieldName: "socket" },
      { componentVersionId: "duplicate", fieldName: "socket" },
    ],
  };
  assert.throws(
    () => verifyProductionBundle(input, reviews),
    /Duplicate field observation/,
  );
  input.observations = [];
  assert.throws(
    () => verifyProductionBundle(input, reviews),
    /Unverified published field/,
  );
});
