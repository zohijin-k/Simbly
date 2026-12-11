import test from "node:test";
import assert from "node:assert/strict";
import { fixture, defaults } from "./configuration-fixture.mjs";
import { toggleMemoryPreset } from "../../web/components/memory-presets.js";
import {
  preferences,
  configurationDemand,
  evaluateConfiguration,
  findCapacityConfigurations,
  compareConfigurations,
  personalSpecification,
} from "../../engine/configuration/experience.mjs";
import {
  makeConfigurationRecord,
  restoreConfigurationRecord,
  recordDifferences,
  archiveRecord,
  recoverRecord,
  validateConfigurationRecord,
} from "../../engine/configuration/records.mjs";
import {
  decodeState,
  validateServiceReferences,
} from "../../engine/configuration/state-codec.mjs";
const record = (s) =>
  makeConfigurationRecord(s, {
    id: "test-a",
    createdAt: "2026-11-30T10:00:00.000Z",
  });
test("configuration: unset reserve stays Unknown, no automatic Phase1 reserve", () => {
  const a = fixture(),
    r = evaluateConfiguration(a);
  assert.equal(r.status, "unknown");
  assert.equal(r.storage.reserveGb, null);
  assert.equal(r.storage.filesGb, 25);
  assert.equal(r.storage.requiredGb, null);
  assert.equal(r.storage.lowerBoundOnly, true);
});
test("configuration: explicit zero reserve is a known user input", () => {
  const a = fixture();
  a.service.configuration.preferences.storage.reserveGb = 0;
  assert.equal(evaluateConfiguration(a).status, "capacity-only");
});
test("configuration: all requested files count even if individual files cannot fit", () => {
  const a = fixture();
  Object.assign(a.service.configuration.preferences.storage, {
    reserveGb: 40,
    customGb: { video: 500, documents: 20 },
  });
  const r = evaluateConfiguration(a);
  assert.equal(r.storage.filesGb, 545);
  assert.equal(r.storage.shortfallGb, 73);
  assert.equal(r.status, "insufficient");
});
test("configuration: existing library can be excluded without deleting it", () => {
  const a = fixture();
  a.service.configuration.preferences.storage.includeLibrary = false;
  assert.equal(configurationDemand(a.config, a.service).filesGb, 0);
  assert.deepEqual(a.service.storage.lib, ["apps", "photos"]);
});
test("configuration: alternative workloads use peak rather than sum", () => {
  const a = fixture();
  a.service.configuration.preferences.scenarios = [
    {
      label: "편집",
      workspace: { open: ["video"], data: ["clip4k"], overrides: {} },
    },
  ];
  const d = configurationDemand(a.config, a.service);
  assert.equal(d.memory.length, 2);
  assert.equal(d.peakMemoryGb, 18);
});
test("configuration: custom program demand propagates to capacity evaluation", () => {
  const a = fixture();
  a.service.memory.workspace.overrides.browser = 20;
  assert.equal(evaluateConfiguration(a).memory.usedGb, 24.8);
  assert.equal(evaluateConfiguration(a).memory.overGb, 8.8);
});
test("configuration: spare-capacity goal is separate from raw capacity fit", () => {
  const a = fixture();
  a.service.configuration.preferences.memoryHeadroomGb = 10;
  const r = evaluateConfiguration(a);
  assert.equal(r.memory.fits, true);
  assert.equal(r.memory.meetsGoal, false);
  assert.equal(r.memory.shortfallGb, 1.8);
});
test("configuration: known lower bound can fail while reserve is unknown", () => {
  const a = fixture();
  a.service.configuration.preferences.storage.customGb = { video: 700 };
  const r = evaluateConfiguration(a);
  assert.equal(r.status, "insufficient");
  assert.equal(r.storage.lowerBoundOnly, true);
});
test("configuration: unsupported model is Unknown", () => {
  const a = fixture();
  a.selection.modelId = "invented";
  assert.equal(evaluateConfiguration(a).status, "unknown");
});
test("configuration: unsupported option is invalid rather than normalized silently", () => {
  const a = fixture();
  a.selection.picks.memory = "mem-128";
  assert.equal(evaluateConfiguration(a).status, "invalid");
});
test("configuration: comparison uses the same workload for every selection", () => {
  const a = fixture(),
    b = structuredClone(a.selection);
  b.picks.memory = "mem-24";
  b.picks.chip = "m5-10c-10g";
  const cmp = compareConfigurations(a, [a.selection, b]);
  assert.equal(cmp.sameWorkload, true);
  assert.equal(cmp.changed.memory, true);
  assert.equal(cmp.changed.storage, false);
  assert.equal(cmp.actualSpeedComparable, false);
  assert.equal(cmp.rows[0].memory.usedGb, cmp.rows[1].memory.usedGb);
});
test("configuration: capacity solver reuses supported combinations and Pareto minimum", () => {
  const a = fixture();
  a.service.configuration.preferences.storage.reserveGb = 40;
  const r = findCapacityConfigurations({ ...a, modelId: "air13-m5" });
  assert.ok(r.matches.length > 0);
  assert.ok(r.minimal.length > 0);
  for (const m of r.minimal) {
    assert.equal(m.status, "capacity-only");
    assert.equal(m.purchaseRecommendation, null);
  }
  assert.equal(r.minimal[0].memoryGb, 16);
  assert.equal(r.minimal[0].storageGb, 512);
});
test("configuration: solver produces no confirmed match with reserve unknown", () => {
  assert.equal(
    findCapacityConfigurations({ ...fixture(), modelId: "air13-m5" }).matches
      .length,
    0,
  );
});
test("configuration: no CPU/FPS/SSD performance is inferred from official options", () => {
  const r = evaluateConfiguration(fixture());
  assert.deepEqual(
    [
      r.actualPerformance.cpuSeconds,
      r.actualPerformance.gpuFps,
      r.actualPerformance.ssdSpeedMBps,
    ],
    [null, null, null],
  );
  assert.equal(r.purchaseRecommendation, null);
  assert.equal(r.availability.class, "Unknown");
});
for (const v of [-1, NaN, Infinity, "10"])
  test(`configuration: reject invalid GB ${String(v)}`, () =>
    assert.throws(() => preferences({ memoryHeadroomGb: v })));
test("configuration: malformed nested storage and scenarios are rejected", () => {
  assert.throws(() => preferences({ storage: 7 }));
  assert.throws(() =>
    preferences({ scenarios: [{ label: "bad", workspace: null }] }),
  );
});
test("records: snapshot is independent of subsequent draft edits", () => {
  const a = fixture(),
    r = record(a.service);
  a.service.memory.workspace.open.push("video");
  a.service.configuration.preferences.purpose = "changed";
  assert.equal(r.workload.memory.workspace.open.length, 2);
  assert.equal(r.workload.preferences.purpose, "");
  assert.ok(r.versions.service);
});
test("records: restore retains the current draft and establishes parent lineage", () => {
  const a = fixture(),
    r = record(a.service);
  a.service.configuration.preferences.purpose = "current";
  const out = restoreConfigurationRecord(a.service, r);
  assert.equal(out.configuration.lastDraft.preferences.purpose, "current");
  assert.equal(out.configuration.parentId, r.id);
  out.memory.workspace.open.push("video");
  assert.equal(r.workload.memory.workspace.open.length, 2);
});
test("records: SSD capacity alone is not a file demand change", () => {
  const a = fixture(),
    r = record(a.service),
    b = structuredClone(r);
  b.selection.picks.storage = "ssd-1000";
  b.workload.storage.capacityGb = 1000;
  assert.deepEqual(
    recordDifferences(r, b).map((x) => x.label),
    ["저장 공간"],
  );
});
test("records: archive/recover does not mutate immutable content", () => {
  const r = record(fixture().service);
  const archived = archiveRecord([r], r.id);
  assert.equal(r.status, "active");
  assert.equal(archived[0].status, "archived");
  assert.deepEqual(recoverRecord(archived, r.id), [r]);
});
test("records: malformed dates, workspace and choices do not reach UI", () => {
  for (const mutate of [
    (r) => (r.createdAt = "bad"),
    (r) => (r.workload.memory.workspace = null),
    (r) => (r.workload.choices = { storage: { capacityGb: 512, copy: {} } }),
  ]) {
    const r = record(fixture().service);
    mutate(r);
    assert.throws(() => validateConfigurationRecord(r));
  }
});
test("GPU criteria: legacy records migrate only when a single comparison axis is identifiable", () => {
  const { config } = fixture();
  const input = defaults();
  const fps = config.gpu.pairs.fps.lanes;
  const latency = config.gpu.pairs.latency.lanes;
  const pacing = config.gpu.pairs.pacing.lanes;
  for (const [key, old] of [
    ["fps", { lane: fps[1], compared: fps }],
    ["latency", { lane: latency[1], compared: latency }],
    ["pacing", { lane: pacing[0], compared: pacing }],
    ["unknown", { lane: fps[1], compared: [fps[1], pacing[1]] }],
    ["unknown", { lane: fps[1], compared: [fps[1], fps[1]] }],
    ["unknown", { lane: fps[1], compared: [fps[0], pacing[0]] }],
    ["unknown", { lane: fps[1], compared: { unreadable: true } }],
    ["unknown", { lane: fps[1], originalField: "보존" }],
  ]) {
    input.service.choices.gpu = old;
    const first = decodeState(JSON.stringify(input), defaults());
    assert.deepEqual(first.issues, []);
    assert.equal(first.needsBackup, false);
    assert.deepEqual(first.state.service.choices.gpu, { [key]: old });
    const second = decodeState(JSON.stringify(first.state), defaults());
    assert.deepEqual(second.state.service.choices.gpu, { [key]: old });
  }
});
test("GPU criteria: configuration records and archived choices retain legacy and current selections", () => {
  const { config } = fixture();
  const input = defaults();
  const fps = config.gpu.pairs.fps.lanes;
  const pacing = config.gpu.pairs.pacing.lanes;
  const old = { lane: fps[1], compared: fps };
  const migrated = { fps: old };
  const recordWithOldChoice = record(input.service);
  recordWithOldChoice.workload.choices.gpu = old;
  input.service.choices.gpu = { ...migrated, pacing: { lane: pacing[0], compared: pacing } };
  input.service.configuration.records = [recordWithOldChoice];
  input.service.configuration.archive = [{ id: "old", kind: "service-choices", snapshot: { gpu: old } }];

  const { state, issues } = decodeState(JSON.stringify(input), defaults());
  assert.deepEqual(issues, []);
  const { service } = state;
  const [saved] = service.configuration.records;
  assert.deepEqual(service.choices.gpu, input.service.choices.gpu);
  assert.deepEqual(service.configuration.archive[0].snapshot.gpu, migrated);
  assert.deepEqual(saved.workload.choices.gpu, migrated);
  assert.deepEqual(restoreConfigurationRecord(service, recordWithOldChoice).choices.gpu, migrated);
  assert.deepEqual(recordDifferences(recordWithOldChoice, saved), []);
  assert.deepEqual(recordWithOldChoice.workload.choices.gpu, old);
});
test("personal specification: separates preferences, capacity and Unknown", () => {
  const a = fixture(),
    s = personalSpecification(a.config, a.service, a.selection);
  assert.equal(s.kind, "personal-performance-target");
  assert.equal(s.directMeasurements.length, 0);
  assert.equal(s.capacity.reserveGb, null);
  assert.ok(s.unknown.length >= 4);
  assert.equal(s.purchaseRecommendation, null);
});
test("state: absent state is a clean default without backup", () => {
  const r = decodeState(null, defaults());
  assert.equal(r.needsBackup, false);
  assert.deepEqual(r.issues, []);
});
test("state: valid legacy state is preserved and additive defaults do not erase fields", () => {
  const input = defaults();
  delete input.service.configuration;
  input.customKeep = { value: 3 };
  const r = decodeState(JSON.stringify(input), defaults());
  assert.equal(r.needsBackup, false);
  assert.deepEqual(r.state.customKeep, input.customKeep);
  assert.deepEqual(r.state.service.memory, input.service.memory);
});
test("state: capacity-only, copy-only and legacy combined storage choices survive reload and archival", () => {
  const { config, catalog } = fixture();
  const input = defaults();
  const copy = { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] };
  for (const storage of [
    { capacityGb: 512 },
    { copy },
    { capacityGb: 512, lib: ["apps", "photos"], copy },
  ]) {
    input.service.choices.storage = storage;
    input.service.configuration.archive = [{ id: "storage", kind: "service-choices", snapshot: { storage } }];
    const { state, issues } = decodeState(JSON.stringify(input), defaults());
    assert.deepEqual(issues, []);
    assert.deepEqual(validateServiceReferences(state.service, config, catalog), []);
    assert.deepEqual(state.service.choices.storage, storage);
    assert.deepEqual(state.service.configuration.archive[0].snapshot.storage, storage);
  }
  for (const storage of [{}, { lib: ["apps"] }, { copy: {} }, { capacityGb: null, copy }]) {
    input.service.choices.storage = storage;
    const result = decodeState(JSON.stringify(input), defaults());
    assert.equal(result.state.service.choices.storage, undefined);
    assert.equal(result.needsBackup, true);
  }
});
test("state: combined memory examples and edited file usage survive reload", () => {
  const { config, catalog } = fixture();
  const input = defaults();
  const photo = toggleMemoryPreset(config, input.service.memory.workspace, "photo");
  const both = toggleMemoryPreset(config, photo, "video");
  both.overrides = { photos50: 5 };
  input.service.memory.workspace = both;
  input.service.choices.memory = { capacityGb: 32, workspace: both };
  const { state, issues } = decodeState(JSON.stringify(input), defaults());
  assert.deepEqual(issues, []);
  assert.deepEqual(validateServiceReferences(state.service, config, catalog), []);
  assert.deepEqual(state.service.memory.workspace, both);
  assert.deepEqual(state.service.choices.memory.workspace, both);
});
for (const raw of ["{", "null", "[]"])
  test(`state: malformed root ${raw} requires original-byte backup`, () =>
    assert.equal(decodeState(raw, defaults()).needsBackup, true));
test("state: malformed nested service records are quarantined, valid records retained", () => {
  const d = defaults(),
    good = record(d.service);
  d.service.configuration.records = [good, { id: "bad" }];
  d.service.configuration.archive = [null];
  d.service.cpu = null;
  const r = decodeState(JSON.stringify(d), defaults());
  assert.equal(r.needsBackup, true);
  assert.equal(r.state.service.configuration.records.length, 1);
  assert.equal(r.state.service.configuration.archive.length, 0);
});
test("state: unknown workload references are detected before repaired state can persist", () => {
  const a = fixture();
  a.service.memory.workspace.open = ["unrecognized"];
  assert.ok(validateServiceReferences(a.service, a.config, a.catalog).length);
  assert.deepEqual(a.service.memory.workspace.open, []);
});
test("state: malformed research result is quarantined before My Specs rendering", () => {
  const d = defaults();
  d.specs = [{ id: "bad", simulation: "render-job", result: {} }];
  const r = decodeState(JSON.stringify(d), defaults());
  assert.equal(r.needsBackup, true);
  assert.equal(r.state.specs.length, 0);
});
test("state: invalid capacities, playback flags and comparison shape always request backup", () => {
  for (const mutate of [
    (d) => (d.service.storage.capacityGb = "512"),
    (d) => (d.service.gpu.view = "broken"),
    (d) => (d.service.memory.focusCap = -1),
    (d) => (d.service.mac.compared = [null]),
    (d) => (d.service.mac.modelPicks = { bad: null }),
    (d) => (d.frameConditions = {}),
  ]) {
    const d = defaults();
    mutate(d);
    assert.equal(decodeState(JSON.stringify(d), defaults()).needsBackup, true);
  }
});
test("state: invalid references in archived experience criteria are quarantined", () => {
  const a = fixture();
  a.service.configuration.archive = [
    {
      id: "x",
      kind: "service-choices",
      snapshot: {
        memory: {
          capacityGb: 24,
          workspace: { open: ["missing"], data: [], overrides: {} },
        },
      },
    },
  ];
  assert.ok(validateServiceReferences(a.service, a.config, a.catalog).length);
  assert.equal(a.service.configuration.archive.length, 0);
});
test("records: JSON export round trip retains snapshot, versions and Unknown purchase gate", () => {
  const a = fixture(),
    r = record(a.service),
    dto = {
      record: r,
      specification: personalSpecification(a.config, a.service, a.selection),
    },
    out = JSON.parse(JSON.stringify(dto));
  assert.deepEqual(out.record, r);
  assert.equal(out.specification.purchaseRecommendation, null);
  assert.equal(out.record.versions.configuration, r.schema);
});
test("state: oversized/invalid preference text triggers backup rather than silent truncation", () => {
  for (const pref of [{ purpose: 123 }, { reason: "x".repeat(601) }]) {
    const d = defaults();
    d.service.configuration.preferences = pref;
    assert.equal(decodeState(JSON.stringify(d), defaults()).needsBackup, true);
  }
});
test("state: future preference fields require original backup", () => {
  const d = defaults();
  d.service.configuration.preferences.futureField = "keep me";
  assert.equal(decodeState(JSON.stringify(d), defaults()).needsBackup, true);
});
test("state: supported IDs with incompatible chip/capacity are flagged before normalization", () => {
  const a = fixture();
  a.service.mac.picks.memory = "mem-32";
  assert.ok(validateServiceReferences(a.service, a.config, a.catalog).length);
});
