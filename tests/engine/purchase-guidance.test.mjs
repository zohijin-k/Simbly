import test from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../helpers.mjs";
import { fixture, defaults } from "./configuration-fixture.mjs";
import {
  assessPurchase,
  memoryCandidates,
  validateAppRequirements,
  validSelectionProfile,
  EMPTY_SELECTION_PROFILE,
} from "../../engine/configuration/purchase-guidance.mjs";
import {
  makeMacModel,
  normalizeMacPicks,
  isMacConfigurationSupported,
} from "../../engine/configuration/catalog.mjs";
import { decodeState } from "../../engine/configuration/state-codec.mjs";
const requirements = validateAppRequirements(
  readJson("data/service/app-requirements.json"),
);
const profile = (apps = [], filesGb = null, otherApp = "") => ({
  apps,
  filesGb,
  otherApp,
});
const assess = (p, memoryGb = 16, storageGb = 512) =>
  assessPurchase({ requirements, profile: p, memoryGb, storageGb });

test("Android emulator: minimum, recommendation and suitability are different conclusions", () => {
  const p = profile(["android-emulator"]);
  assert.equal(assess(p, 8).memory.state, "below-minimum");
  assert.equal(assess(p, 16).memory.state, "below-recommended");
  const r = assess(p, 32);
  assert.equal(r.memory.state, "numbers-met");
  assert.equal(r.decision, "needs-verification");
  assert.ok(r.unverified.some((s) => s.includes("동시")));
});
test("Windows-only ARM-unsupported game is blocked regardless of RAM or SSD", () => {
  const r = assess(profile(["valorant"]), 128, 8000);
  assert.equal(r.decision, "known-obstacle");
  assert.equal(r.blocked[0].label, "VALORANT");
  assert.equal(r.rows[0].memory, "unknown");
});
test("one platform's RAM requirements cannot be reused for another", () => {
  const r = assessPurchase({
    requirements,
    profile: profile(["photoshop27"]),
    memoryGb: 1,
    storageGb: 512,
    platform: "windows",
    architecture: "x64",
  });
  assert.equal(r.rows[0].memory, "unknown");
});
test("per-app minimums are never added into an invented concurrent RAM demand", () => {
  const r = assess(profile(["android-emulator", "photoshop27"]), 32);
  assert.equal(r.memory.state, "numbers-met");
  assert.equal(r.rows[0].minGb, 16);
  assert.equal(r.rows[1].minGb, 8);
  assert.equal("totalGb" in r.memory, false);
  assert.equal(r.decision, "needs-verification");
});
test("missing requirements remain unknown rather than defaulting to 16GB", () => {
  for (const p of [
    profile(["chrome"]),
    profile(["no-longer-listed"]),
    profile([], null, "Custom app"),
    profile(),
  ]) {
    const r = assess(p);
    assert.equal(r.memory.state, "unknown");
    assert.equal(r.decision, "needs-verification");
  }
});
test("an editor's own 1GB recommendation is not a project performance verdict", () => {
  const r = assess(profile(["vscode"]));
  assert.equal(r.rows[0].recommendedGb, 1);
  assert.equal(r.rows[0].minGb, null);
  assert.equal(r.decision, "needs-verification");
  assert.match(r.rows[0].note, /컨테이너/);
});
test("zero files, unentered files, exactly full and oversized files have distinct outcomes", () => {
  assert.equal(assess(profile([], null)).storage.state, "unknown");
  assert.equal(assess(profile([], 0)).storage.nominalRemainderGb, 512);
  assert.equal(assess(profile([], 512)).storage.state, "no-system-room");
  assert.equal(assess(profile([], 700)).decision, "known-obstacle");
  assert.equal(assess(profile([], 100)).decision, "needs-verification");
});
test("unknown hardware cannot pass numerical checks", () => {
  const r = assess(profile(["android-emulator"], 50), undefined, NaN);
  // Explicit null instead of the test helper's default.
  const empty = assessPurchase({
    requirements,
    profile: profile(["android-emulator"], 50),
    memoryGb: null,
    storageGb: null,
  });
  assert.equal(empty.memory.state, "unknown");
  assert.equal(empty.storage.state, "unknown");
  assert.equal(r.storage.state, "unknown");
});
test("every suggested memory variant is an official supported combination, with SSD fixed", () => {
  const f = fixture();
  for (const entry of f.catalog.models) {
    const mac = makeMacModel(f.template, entry),
      picks = normalizeMacPicks(mac, {});
    const rows = memoryCandidates(mac, picks);
    assert.ok(rows.length);
    for (const row of rows) {
      assert.equal(isMacConfigurationSupported(mac, row.picks), true, entry.id);
      assert.equal(row.picks.storage, picks.storage);
    }
  }
});
test("official assessment is independent of illustrative workload, CPU multiplier and FPS", () => {
  const f = fixture(),
    p = profile(["android-emulator"]),
    before = assess(p);
  f.service.memory.workspace = {
    open: ["vm", "game"],
    data: [],
    overrides: { vm: 900 },
  };
  f.service.gpu.lanes[0].fps = 60;
  f.service.cpu.multipliers = [1, 2];
  assert.deepEqual(assess(p), before);
});
test("profile persists alongside legacy records; invalid profile is recoverable", () => {
  const d = defaults();
  d.service.selectionProfile = profile(["android-emulator"], 200, "Other");
  const r = decodeState(JSON.stringify(d), defaults());
  assert.deepEqual(
    r.state.service.selectionProfile,
    d.service.selectionProfile,
  );
  assert.equal(r.needsBackup, false);
  d.service.selectionProfile.filesGb = -10;
  const bad = decodeState(JSON.stringify(d), defaults());
  assert.equal(bad.needsBackup, true);
  assert.deepEqual(bad.state.service.selectionProfile, EMPTY_SELECTION_PROFILE);
  assert.equal(validSelectionProfile(profile(["same", "same"])), false);
});
test("requirements retain provenance, pinned app version and reject benchmark fields", () => {
  assert.match(
    requirements.apps.find((a) => a.id === "photoshop27").version,
    /27\.x/,
  );
  assert.ok(
    requirements.apps.every((a) => a.source.checkedAt && a.source.section),
  );
  const bad = structuredClone(requirements);
  bad.apps[0].fps = 60;
  assert.throws(() => validateAppRequirements(bad), /benchmarks/);
  bad.apps[0].source.url = "https://example.com/";
  assert.throws(() => validateAppRequirements(bad), /official/);
});
