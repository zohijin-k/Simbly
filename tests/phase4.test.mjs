import test from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  existsSync,
  cpSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  normalizeHardware,
  importHardware,
  rollback,
  sha,
} from "../scripts/hardware-data.mjs";
import {
  aggregateMeasurements,
  estimatePerformance,
  comparePerformance,
} from "../packages/engine-reference/dist/engine-reference/src/performance.js";
import {
  optimizeConfiguration,
  snapshotFromSelections,
} from "../packages/engine-reference/dist/engine-reference/src/solver.js";
import { evaluate } from "../packages/engine-reference/dist/engine-reference/src/index.js";
import { validateContract } from "../scripts/schema.mjs";
import { importBenchmark } from "../scripts/benchmark-data.mjs";
import {
  approvedSource,
  readPointer,
  verifyHardware,
  verifyBenchmark,
} from "../scripts/data-integrity.mjs";
const read = (p) => JSON.parse(readFileSync(p));
const raw = read("datasets/raw/pc-builder/parts.json"),
  source = read("datasets/source-registry.json").sources[0],
  pointer = read("datasets/real/current.json"),
  catalog = read("datasets/real/" + pointer.file),
  benchmarkPointer = read("datasets/benchmarks/current.json"),
  dataset = read("datasets/benchmarks/" + benchmarkPointer.file),
  measurements = read(
    "datasets/benchmarks/" + benchmarkPointer.version + ".measurements.json",
  );
const normalize = (x) => normalizeHardware(x, source, "2026-11-25T15:00:00Z");
test("real catalog normalization has 97 traceable records, explicit unknowns, no prices or editorial scores", () => {
  const { catalog: c, report } = normalize(raw);
  assert.equal(c.components.length, 97);
  assert.equal(report.rejected.length, 29);
  assert.equal(c.prices.length, 0);
  assert.ok(
    c.components.every((x) => !x.isFixture && !x.specs.fixtureCapability),
  );
  const gpu = c.components.find(
    (x) => x.sku.id === "real-gpu-nvidia-asus-rog-astral-rtx5090-o32g",
  );
  assert.equal(gpu.specs.lengthUm.value, "357600");
  assert.equal(gpu.provenance.lengthUm.observedValue, 357.6);
  assert.equal(gpu.provenance.lengthUm.verificationStatus, "Unverified");
  const cpu = c.components.find((x) => x.sku.category === "CPU");
  assert.equal(cpu.specs.powerLimitMw.state, "Unknown");
});
test("source gates, malformed schemas, negative and ambiguous units reject before import", () => {
  assert.throws(() =>
    normalizeHardware(
      raw,
      { ...source, verificationStatus: "Pending Review" },
      "2026-11-25",
    ),
  );
  const x = structuredClone(raw);
  delete x.cpu;
  assert.throws(() => normalize(x));
  const y = structuredClone(raw);
  y.gpu.find((x) => x.source).length_mm = -1;
  assert.throws(() => normalize(y));
  const z = structuredClone(raw);
  z.gpu.find((x) => x.source).length_mm = "357.6";
  assert.throws(() => normalize(z));
});
test("duplicate source model is detected and GPU board SKUs never merge by chipset", () => {
  const x = structuredClone(raw);
  x.gpu.push(structuredClone(x.gpu.find((x) => x.source)));
  const r = normalize(x);
  assert.equal(r.report.duplicates.length, 1);
  assert.equal(r.catalog.components.length, 97);
  assert.ok(
    r.catalog.components.filter((x) => x.sku.category === "GPU").length > 1,
  );
});
test("dry run, idempotence, immutable raw hash, versioning and rollback use atomic pointer", () => {
  const destination = mkdtempSync(join(tmpdir(), "simbly-import-"));
  const args = {
    destination,
    rawPath: "datasets/raw/pc-builder/parts.json",
    observedAt: "2026-11-25T15:00:00Z",
  };
  importHardware({ ...args, dryRun: true });
  assert.ok(!existsSync(join(destination, "current.json")));
  const first = importHardware(args);
  const before = readFileSync(join(destination, first.version + ".json"));
  assert.equal(importHardware(args).idempotent, true);
  assert.deepEqual(
    readFileSync(join(destination, first.version + ".json")),
    before,
  );
  const x = structuredClone(raw);
  x._meta.version = "2.1.2";
  const path = join(destination, "next-input.json");
  writeFileSync(path, JSON.stringify(x));
  const next = importHardware({ ...args, rawPath: path });
  assert.notEqual(first.version, next.version);
  rollback(destination, first.version);
  assert.equal(read(join(destination, "current.json")).version, first.version);
  const invalid = join(destination, "invalid.json");
  writeFileSync(invalid, "{}");
  assert.throws(() => importHardware({ ...args, rawPath: invalid }));
  assert.equal(read(join(destination, "current.json")).version, first.version);
});
test("Blender deduplication, conflicting duplicate rejection and unit validation", () => {
  const m = measurements[0];
  assert.equal(
    aggregateMeasurements([m, m], m.datasetVersion).report.duplicates,
    1,
  );
  assert.throws(() =>
    aggregateMeasurements([m, { ...m, value: m.value + 1 }], m.datasetVersion),
  );
  for (const patch of [
    { unit: "FPS" },
    { value: -1 },
    { value: NaN },
    { datasetVersion: "other" },
    { direction: "lower" },
  ])
    assert.throws(() =>
      aggregateMeasurements([{ ...m, ...patch }], m.datasetVersion),
    );
});
test("benchmark version/scene/backend/script separation and accurate empirical small samples", () => {
  const m = measurements[0],
    rows = [1, 2, 3, 4, 5].map((value, i) => ({ ...m, id: String(i), value }));
  const p = aggregateMeasurements(rows, m.datasetVersion).profiles[0];
  assert.equal(p.median, 3);
  assert.equal(p.mean, 3);
  assert.equal(p.p10, 1.4);
  assert.equal(p.p90, 4.6);
  const small = aggregateMeasurements(rows.slice(0, 2), m.datasetVersion)
    .profiles[0];
  assert.equal(small.p10, null);
  assert.equal(small.mean, null);
  assert.equal(comparePerformance(small, p).comparable, false);
  for (const patch of [
    { workloadVersion: "5.0.0" },
    { scene: "classroom" },
    { backend: "OPTIX" },
    { scriptVersion: "3.1.2" },
    { timeLimit: 60 },
  ]) {
    assert.equal(
      aggregateMeasurements(
        [m, { ...m, id: "different", ...patch }],
        m.datasetVersion,
      ).profiles.length,
      2,
    );
    assert.equal(
      comparePerformance(p, { ...p, conditions: { ...p.conditions, ...patch } })
        .comparable,
      false,
    );
  }
});
test("actual hardware matching, unsupported workloads, fixture boundary and pinned versions", () => {
  const cpu = catalog.components.find(
      (c) => c.id === dataset.profiles[0].componentVersionId,
    ),
    snapshot = snapshotFromSelections(catalog, [
      { slotKey: "CPU", componentVersionId: cpu.id, quantity: 1 },
    ]);
  snapshot.benchmarkDatasetVersion = dataset.datasetVersion;
  const r = estimatePerformance(snapshot, dataset);
  assert.equal(r.profiles[0].datasetVersion, dataset.datasetVersion);
  assert.equal(
    estimatePerformance(snapshot, dataset, "Gaming").evidenceType,
    "Unsupported",
  );
  assert.equal(
    estimatePerformance({ ...snapshot, dataClass: "fixture" }, dataset)
      .evidenceType,
    "Unsupported",
  );
  assert.equal(
    estimatePerformance({ ...snapshot, installations: [] }, dataset)
      .evidenceType,
    "Unsupported",
  );
  assert.deepEqual(
    aggregateMeasurements(measurements, dataset.datasetVersion).profiles,
    dataset.profiles,
  );
});
test("missing valuation and owned additional zero are distinct; real snapshots use existing compatibility", () => {
  const cpu = catalog.components.find((c) => c.sku.category === "CPU"),
    s = snapshotFromSelections(catalog, [
      { slotKey: "CPU", componentVersionId: cpu.id, quantity: 1, owned: true },
    ]);
  validateContract("Snapshot", s);
  const e = evaluate(s, "2026-11-25T00:00:00Z");
  assert.equal(e.price.isComplete, false);
  assert.equal(e.additionalPurchase.isComplete, true);
  assert.equal(e.additionalPurchase.knownSubtotal, "0");
  assert.ok(e.compatibility.results.length);
});
test("safe real-data objectives agree with exhaustive and never infer free missing prices or performance", async () => {
  // Small real CPU domain tests exact objective safety; other categories intentionally omitted.
  const chosen = dataset.profiles
      .filter(
        (p) => p.sampleCount >= 5 && p.conditions.scriptVersion === "3.1.1",
      )
      .slice(0, 3),
    ids = new Set(chosen.map((p) => p.componentVersionId));
  const c = {
    ...catalog,
    components: catalog.components.filter((c) => ids.has(c.id)),
    prices: [],
    performanceContext: "Blender 4.3.0 monster CPU Windows script 3.1.1",
    performanceValues: Object.fromEntries(
      chosen.map((p) => [
        p.componentVersionId,
        String(Math.round(p.median * 1000)),
      ]),
    ),
  };
  c.prices = c.components.map((x, i) => ({
    id: "test-user-" + i,
    componentVersionId: x.id,
    amountMinor: String(100000 + i * 10000),
    currency: "KRW",
    sourceRef: "source-user-entered",
    observedAt: "2026-11-25T00:00:00Z",
    datasetVersion: c.datasetVersion,
    isFixture: false,
    taxScope: "user-unspecified",
    shippingScope: "excluded",
    priceType: "UserEntered",
  }));
  for (const category of [
    "GPU",
    "Motherboard",
    "Memory",
    "Storage",
    "PSU",
    "Case",
  ])
    c.components.push(
      catalog.components.find(
        (x) =>
          x.sku.category === category &&
          (category !== "Case" || x.specs.maxGpuLengthUm.value === "430000"),
      ),
    );
  const known = (value) => ({
    state: "Known",
    value,
    evidenceRefs: ["user-test-assertion"],
  });
  c.components.push({
    id: "user-test-cooler@" + c.datasetVersion,
    sku: {
      id: "user-test-cooler",
      category: "Cooler",
      manufacturer: "User",
      mpn: "USER",
      displayName: "User provided cooler",
      chipFamilyId: "unknown",
    },
    dataVersion: c.datasetVersion,
    sourceRef: "source-user-entered",
    isFixture: false,
    specs: { supportedSockets: known(["AM5"]), heightUm: known("165000") },
  });
  c.prices = c.components.map((x, i) => ({
    id: "test-user-" + i,
    componentVersionId: x.id,
    amountMinor: String(100000 + i * 10000),
    currency: "KRW",
    sourceRef: "source-user-entered",
    observedAt: "2026-11-25T00:00:00Z",
    datasetVersion: c.datasetVersion,
    isFixture: false,
    taxScope: "user-unspecified",
    shippingScope: "excluded",
    priceType: "UserEntered",
  }));
  const requirements = { ownedIds: [c.components[1].id] };
  for (const objectives of [
    ["cost"],
    ["additionalCost"],
    ["workloadPerformance"],
    ["additionalCost", "workloadPerformance"],
  ]) {
    const a = await optimizeConfiguration({
        catalog: c,
        requirements,
        options: {
          strategy: "exhaustive",
          unknownPolicy: "exploratory",
          objectives,
        },
      }),
      b = await optimizeConfiguration({
        catalog: c,
        requirements,
        options: {
          strategy: "optimized",
          unknownPolicy: "exploratory",
          objectives,
        },
      });
    assert.equal(a.status, "Optimal");
    assert.equal(b.status, "Optimal");
    assert.deepEqual(
      b.candidates.map((x) => x.objectiveValues),
      a.candidates.map((x) => x.objectiveValues),
    );
    if (objectives[0] !== "cost")
      assert.equal(b.statistics.boundPruningCount, 0);
  }
  const missing = await optimizeConfiguration({
    catalog: { ...c, prices: [] },
    requirements,
    options: { unknownPolicy: "exploratory" },
  });
  assert.equal(missing.status, "InsufficientData");
  const unsupported = await optimizeConfiguration({
    catalog: { ...c, performanceValues: {} },
    requirements,
    options: {
      unknownPolicy: "exploratory",
      objectives: ["workloadPerformance"],
    },
  });
  assert.equal(unsupported.status, "InsufficientData");
});
test("Phase 3 original raw measurements, summaries and figures remain byte-for-byte unchanged", () => {
  const hashes = read("docs/testing/phase4/phase3-preservation.json");
  for (const [path, hash] of Object.entries(hashes))
    assert.equal(sha(readFileSync(path)), hash, path);
});

test("conflicting exact model observations quarantine both instead of choosing a source", () => {
  const x = structuredClone(raw),
    row = structuredClone(x.gpu.find((x) => x.source));
  row.length_mm += 10;
  x.gpu.push(row);
  const result = normalize(x);
  assert.equal(result.report.conflicts.length, 1);
  assert.ok(
    !result.catalog.components.some((c) => c.sku.id === "real-" + row.id),
  );
});
test("grouped baseline audit never shares a device between train and test and reproduces deterministically", () => {
  const artifact = read("benchmarks/phase4/baseline-evaluation.json");
  assert.equal(artifact.productionModel, null);
  for (const fold of artifact.predictions)
    assert.ok(
      fold.testHardwareIds.every((id) => !fold.trainHardwareIds.includes(id)),
    );
  assert.equal(artifact.predictions.length, artifact.hardwareGroups);
  assert.ok(artifact.baselines.globalMedian.MAE > 0);
  assert.equal(
    artifact.baselines.globalMedian.predictionIntervalCoverage,
    null,
  );
});

test("every source permission is enforced independently for hardware, benchmarks and rollback", () => {
  const registry = read("datasets/source-registry.json");
  for (const id of ["pc-builder-ccby", "blender-open-data"])
    for (const field of [
      "verificationStatus",
      "redistributionStatus",
      "commercialUsageStatus",
    ])
      for (const state of [
        "Restricted",
        "Pending Review",
        "Prohibited",
        "Unknown",
      ]) {
        const denied = structuredClone(registry);
        denied.sources.find((s) => s.id === id)[field] = state;
        assert.throws(() => approvedSource(denied, id), /not approved/);
        if (id === "pc-builder-ccby") {
          assert.throws(
            () =>
              normalizeHardware(
                raw,
                denied.sources.find((s) => s.id === id),
                "2026-11-26",
              ),
            /not approved/,
          );
          assert.throws(
            () => rollback("datasets/real", pointer.version, denied),
            /not approved/,
          );
        } else
          assert.throws(
            () => verifyBenchmark("datasets/benchmarks", denied, catalog),
            /not approved/,
          );
      }
});

test("hardware raw dates/version paths and dry-run side effects are validated", () => {
  for (const date of ["2026-02-30", "2026-13-01", "not-a-date"]) {
    const invalid = structuredClone(raw);
    invalid.cpu[0].last_verified = date;
    assert.throws(() => normalize(invalid), /date/);
  }
  const invalid = structuredClone(raw);
  invalid._meta.version = "../../outside";
  assert.throws(() => normalize(invalid), /version/);
  const destination = join(
    mkdtempSync(join(tmpdir(), "simbly-dry-")),
    "absent",
  );
  importHardware({
    destination,
    rawPath: "datasets/raw/pc-builder/parts.json",
    dryRun: true,
  });
  assert.equal(existsSync(destination), false);
});

test("reimport activates an existing version after rollback and preserves immutable import history", () => {
  const destination = mkdtempSync(join(tmpdir(), "simbly-reactivate-"));
  const args = { destination, rawPath: "datasets/raw/pc-builder/parts.json" };
  const first = importHardware(args);
  const nextRaw = structuredClone(raw);
  nextRaw._meta.version = "2.1.2";
  const rawPath = join(destination, "next.json");
  writeFileSync(rawPath, JSON.stringify(nextRaw));
  const next = importHardware({ ...args, rawPath });
  const historyPath = join(destination, `history-${next.version}.json`);
  const history = readFileSync(historyPath);
  rollback(destination, first.version);
  assert.equal(importHardware({ ...args, rawPath }).idempotent, true);
  assert.equal(readPointer(destination, "real-pc-").version, next.version);
  assert.deepEqual(readFileSync(historyPath), history);
  assert.equal(
    readdirSync(destination).filter((p) => p.startsWith("history-activation-"))
      .length,
    2,
  );
});

test("corrupted preserved raw blocks both repeated import and rollback without changing current", () => {
  const destination = mkdtempSync(join(tmpdir(), "simbly-corrupt-"));
  const args = { destination, rawPath: "datasets/raw/pc-builder/parts.json" };
  const imported = importHardware(args);
  const before = readFileSync(join(destination, "current.json"));
  const manifest = read(join(destination, imported.version + ".manifest.json"));
  writeFileSync(join(destination, manifest.rawFile), "{}");
  for (const dryRun of [false, true])
    assert.throws(() => importHardware({ ...args, dryRun }), /checksum/);
  assert.throws(() => rollback(destination, imported.version), /checksum/);
  assert.deepEqual(readFileSync(join(destination, "current.json")), before);
});

test("benchmark actual import has dry-run, idempotence, immutable manifest and transactional preflight", () => {
  const destination = join(
    mkdtempSync(join(tmpdir(), "simbly-bench-")),
    "data",
  );
  const args = { destination };
  assert.equal(importBenchmark({ ...args, dryRun: true }).accepted, 2627);
  assert.equal(existsSync(destination), false);
  assert.equal(importBenchmark(args).idempotent, false);
  const before = readFileSync(join(destination, "current.json"));
  assert.equal(importBenchmark(args).idempotent, true);
  verifyBenchmark(destination, read("datasets/source-registry.json"), catalog);
  const next = "blender-preflight-test";
  writeFileSync(join(destination, next + ".profiles.json"), "{}");
  assert.throws(
    () => importBenchmark({ ...args, datasetVersion: next }),
    /Immutable/,
  );
  assert.equal(
    existsSync(join(destination, next + ".measurements.json")),
    false,
  );
  assert.deepEqual(readFileSync(join(destination, "current.json")), before);
  assert.throws(
    () => importBenchmark({ ...args, datasetVersion: "../../outside" }),
    /version/,
  );
});

test("benchmark validation rejects unmatched hardware, tampered aggregates and mismatched pointers", () => {
  const directory = mkdtempSync(join(tmpdir(), "simbly-bench-invalid-"));
  const registry = read("datasets/source-registry.json");
  for (const suffix of ["profiles.json", "measurements.json", "manifest.json"])
    cpSync(
      `datasets/benchmarks/${benchmarkPointer.version}.${suffix}`,
      join(directory, `${benchmarkPointer.version}.${suffix}`),
    );
  cpSync("datasets/benchmarks/current.json", join(directory, "current.json"));
  assert.throws(
    () => verifyBenchmark(directory, registry, { ...catalog, components: [] }),
    /Unmatched/,
  );
  const path = join(directory, benchmarkPointer.file),
    manifestPath = join(directory, benchmarkPointer.version + ".manifest.json");
  const changed = read(path);
  changed.profiles[0].median += 1;
  writeFileSync(path, JSON.stringify(changed));
  assert.throws(
    () => verifyBenchmark(directory, registry, catalog),
    /checksum/,
  );
  const manifest = read(manifestPath);
  manifest.profilesSha256 = sha(readFileSync(path));
  writeFileSync(manifestPath, JSON.stringify(manifest));
  assert.throws(
    () => verifyBenchmark(directory, registry, catalog),
    /aggregation/,
  );
  writeFileSync(
    join(directory, "current.json"),
    JSON.stringify({ ...benchmarkPointer, file: "../../outside.json" }),
  );
  assert.throws(() => verifyBenchmark(directory, registry, catalog), /pointer/);
  verifyHardware("datasets/real", registry);
});

test("known driver, memory, device type and source conditions never pool into one profile", () => {
  const m = measurements[0];
  for (const patch of [
    { driverVersion: "driver-a" },
    { memoryConfiguration: "DDR5-64GB" },
    { source: "another-reviewed-source" },
    { deviceType: "GPU" },
  ]) {
    const grouped = aggregateMeasurements(
      [m, { ...m, id: "other", ...patch }],
      m.datasetVersion,
    );
    assert.equal(grouped.profiles.length, 2);
    const sufficient = grouped.profiles.map((p) => ({ ...p, sampleCount: 5 }));
    assert.equal(
      comparePerformance(sufficient[0], sufficient[1]).comparable,
      false,
    );
  }
});

test("comparison ignores object field order but preserves same-device threads and pinned dataset", () => {
  const p = dataset.profiles.find((p) => p.sampleCount >= 5);
  const reordered = {
    ...p,
    conditions: Object.fromEntries(Object.entries(p.conditions).reverse()),
  };
  assert.equal(comparePerformance(p, reordered).comparable, true);
  const threaded = {
    ...p,
    conditions: { ...p.conditions, threads: p.conditions.threads * 2 },
  };
  assert.equal(comparePerformance(p, threaded).comparable, false);
  assert.equal(
    comparePerformance(p, { ...threaded, componentVersionId: "different-cpu" })
      .comparable,
    true,
  );
  const cpu = catalog.components.find((c) => c.id === p.componentVersionId);
  const snapshot = snapshotFromSelections(catalog, [
    { slotKey: "CPU", componentVersionId: cpu.id, quantity: 1 },
  ]);
  assert.equal(
    estimatePerformance(
      { ...snapshot, benchmarkDatasetVersion: "blender-another-version" },
      dataset,
    ).evidenceType,
    "Unsupported",
  );
});

test("baseline metrics reproduce byte-for-byte from the current verified dataset", () => {
  const output = join(
    mkdtempSync(join(tmpdir(), "simbly-baselines-")),
    "evaluation.json",
  );
  execFileSync(process.execPath, ["scripts/evaluate-profiles.mjs", output]);
  assert.deepEqual(
    read(output),
    read("benchmarks/phase4/baseline-evaluation.json"),
  );
});
