import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  checkGeometry,
  transformBox,
  intersection,
  broadPhase,
  validateGeometry,
  COORDINATES,
} from "../packages/engine-reference/dist/engine-reference/src/geometry.js";
import {
  importGeometry,
  verifyGeometryVersion,
  activateGeometry,
  normalizeGeometry,
  surveyGeometry,
} from "../scripts/geometry-data.mjs";
import { readJson, sha, verifyHardware } from "../scripts/data-integrity.mjs";
const registry = readJson("datasets/source-registry.json"),
  catalog = verifyHardware("datasets/real", registry).catalog,
  raw = readJson("datasets/raw/geometry/observations-v1.json");
const geometry = verifyGeometryVersion().dataset;
const fact = (value, evidence = "Fixture") => ({
  state: "Known",
  value,
  evidence,
  refs: ["authored-fixture"],
  sourceId: "fixture",
  observedAt: "2026-11-26",
});
const component = (category) => ({
  id: category + "@fixture",
  sku: {
    id: category,
    category,
    manufacturer: "Fixture",
    displayName: category,
    mpn: category,
    chipFamilyId: category,
  },
  specs: {},
  sourceRef: "fixture",
  isFixture: true,
});
function scenario() {
  const components = [
    "GPU",
    "Case",
    "Cooler",
    "Memory",
    "Motherboard",
    "PSU",
  ].map(component);
  const data = {
    schemaVersion: "1.0.0",
    version: "geometry-fixture-1",
    catalogVersion: "fixture",
    coordinates: COORDINATES,
    records: components.map((c) => ({ componentVersionId: c.id, fields: {} })),
  };
  const fields = (c) =>
    data.records.find((r) => r.componentVersionId === c + "@fixture").fields;
  Object.assign(fields("GPU"), {
    lengthUm: fact("300000"),
    thicknessUm: fact("50000"),
    bounds: fact({ min: [0, 0, 0], max: [300000, 50000, 100000] }),
  });
  Object.assign(fields("Case"), {
    maxGpuLengthUm: fact("300000"),
    maxGpuThicknessUm: fact("50000"),
    maxCoolerHeightUm: fact("160000"),
    supportedBoardForms: fact(["ATX"]),
    supportedPsuForms: fact(["ATX"]),
  });
  Object.assign(fields("Cooler"), {
    heightUm: fact("160000"),
    ramClearanceUm: fact("45000"),
    bounds: fact({ min: [0, 0, 0], max: [100000, 100000, 100000] }),
  });
  fields("Memory").heightUm = fact("45000");
  fields("Motherboard").formFactor = fact("ATX");
  fields("PSU").formFactor = fact("ATX");
  const input = {
    buildRevisionId: "immutable-revision-A",
    catalogVersion: "fixture",
    components,
    selections: components.map((c) => ({
      slotKey: c.sku.category,
      componentVersionId: c.id,
      quantity: 1,
    })),
  };
  return { data, input, fields, run: () => checkGeometry(input, data) };
}
const result = (s, id) => s.run().results.find((r) => r.ruleId === id);
for (const [rule, category, field] of [
  ["GEO-GPU-LENGTH", "GPU", "lengthUm"],
  ["GEO-GPU-THICKNESS", "GPU", "thicknessUm"],
  ["GEO-COOLER-HEIGHT", "Cooler", "heightUm"],
  ["GEO-RAM-COOLER", "Memory", "heightUm"],
])
  test(rule + " equality and ±1 µm remain exact", () => {
    const s = scenario(),
      f = s.fields(category)[field],
      base = Number(f.value);
    for (const delta of [-1, 0, 1]) {
      f.value = String(base + delta);
      assert.equal(result(s, rule).gapUm, delta === 0 ? 0 : -delta);
      assert.equal(
        result(s, rule).status,
        delta > 0 ? "Incompatible" : "Compatible",
      );
    }
  });
test("missing, unverified and user-provided values never become certified compatibility", () => {
  const s = scenario();
  s.fields("GPU").lengthUm = fact("300001", "Unverified");
  assert.equal(result(s, "GEO-GPU-LENGTH").status, "Warning");
  s.fields("GPU").lengthUm = fact("300000", "UserProvided");
  assert.equal(result(s, "GEO-GPU-LENGTH").status, "Warning");
  s.fields("GPU").lengthUm = { state: "Unknown", reason: "Unavailable" };
  assert.equal(result(s, "GEO-GPU-LENGTH").status, "Unknown");
});
test("explicit margin changes clearance but never catalog facts", () => {
  const s = scenario(),
    before = JSON.stringify(s.data);
  s.input.parameters = { safetyMarginUm: 1 };
  assert.equal(result(s, "GEO-GPU-LENGTH").gapUm, -1);
  assert.equal(JSON.stringify(s.data), before);
});
test("conditional front radiator refuses generic subtraction and preserves fan baseline", () => {
  const s = scenario();
  assert.equal(result(s, "GEO-FRONT-RADIATOR").status, "NotApplicable");
  s.input.parameters = {
    frontRadiator: { thicknessUm: 27000, fanThicknessUm: 25000, offsetUm: 0 },
  };
  assert.equal(result(s, "GEO-FRONT-RADIATOR").status, "Unknown");
  assert.equal(result(s, "GEO-GPU-LENGTH").status, "Unknown");
  s.fields("Case").frontBaseline = fact({
    includesFan: true,
    fanThicknessUm: 25000,
  });
  assert.equal(result(s, "GEO-FRONT-RADIATOR").gapUm, -27000);
  assert.equal(result(s, "GEO-FRONT-RADIATOR").status, "Warning");
  s.fields("Case").frontBaseline.value.includesFan = false;
  assert.equal(result(s, "GEO-FRONT-RADIATOR").gapUm, -52000);
});
test("coupled SFF cooler and GPU maxima cannot independently pass", () => {
  const s = scenario();
  s.fields("Case").coupledClearance = fact(true);
  assert.equal(result(s, "GEO-COOLER-HEIGHT").status, "Unknown");
  assert.equal(result(s, "GEO-GPU-THICKNESS").status, "Unknown");
});
test("orthogonal box transforms include all eight corners, signed coordinates and rotations", () => {
  const b = { min: [0, 0, 0], max: [10, 20, 30] },
    p = { positionUm: [100, 200, 300], quarterTurns: [0, 0, 1] };
  assert.deepEqual(transformBox(b, p), {
    min: [80, 200, 300],
    max: [100, 210, 330],
  });
  assert.deepEqual(
    transformBox(b, { positionUm: [0, 0, 0], quarterTurns: [4, -4, 8] }),
    b,
  );
  assert.throws(() =>
    transformBox(b, { positionUm: [0, 0, 0], quarterTurns: [0, 0, 0.1] }),
  );
});
test("face contact and one µm separation do not collide, one µm penetration does", () => {
  const a = { min: [0, 0, 0], max: [10, 10, 10] };
  for (const x of [9, 10, 11])
    assert.equal(
      !!intersection(a, { min: [x, 0, 0], max: [x + 10, 10, 10] }),
      x === 9,
    );
});
test("sweep broad phase agrees with exhaustive oracle for 300 seeded scenes", () => {
  let seed = 175;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % 100;
  };
  for (let run = 0; run < 300; run++) {
    const boxes = Array.from({ length: 15 }, (_, i) => {
      const min = [random(), random(), random()];
      return {
        id: String(i).padStart(2, "0"),
        box: { min, max: min.map((x) => x + 1 + (random() % 30)) },
      };
    });
    const oracle = [];
    for (let a = 0; a < boxes.length; a++)
      for (let b = a + 1; b < boxes.length; b++)
        if (
          boxes[a].box.min.every(
            (v, axis) =>
              v < boxes[b].box.max[axis] &&
              boxes[b].box.min[axis] < boxes[a].box.max[axis],
          )
        )
          oracle.push([boxes[a].id, boxes[b].id]);
    assert.deepEqual(
      broadPhase(boxes),
      oracle.sort((a, b) => a.join().localeCompare(b.join())),
    );
  }
});
test("approximate solids warn; only evidenced slot contact region can exclude penetration", () => {
  const s = scenario(),
    p = (category) => ({
      componentVersionId: category + "@fixture",
      positionUm: [0, 0, 0],
      quarterTurns: [0, 0, 0],
      evidence: "Fixture",
      refs: ["test-mount"],
    });
  s.input.parameters = { placements: [p("GPU"), p("Cooler")] };
  assert.equal(result(s, "GEO-AABB").status, "Warning");
  s.input.parameters.allowedContacts = [
    {
      a: "GPU@fixture",
      b: "Cooler@fixture",
      kind: "SlotInsertion",
      region: { min: [0, 0, 0], max: [100000, 50000, 100000] },
      evidenceRefs: ["fixture-slot-spec"],
    },
  ];
  assert.equal(result(s, "GEO-AABB").status, "NotApplicable");
  s.input.parameters.allowedContacts[0].region.max[0]--;
  assert.equal(result(s, "GEO-AABB").status, "Warning");
  s.input.parameters.allowedContacts[0].evidenceRefs = [];
  assert.throws(() => s.run());
});
test("no physical mount inference from external dimensions or schematic UI", () => {
  const s = scenario();
  assert.equal(s.run().statistics.physicalBoxCount, 0);
  assert.equal(result(s, "GEO-PLACEMENT-COVERAGE").status, "Unknown");
  s.input.parameters = { exploded: 50 };
  assert.throws(() => s.run(), /Unsupported/);
});
test("reproduction captures revision, all versions, rules, evidence and parameters without mutation", () => {
  const s = scenario(),
    before = JSON.stringify(s);
  const a = s.run();
  s.input.selections.reverse();
  s.input.components.reverse();
  const b = s.run();
  assert.deepEqual(a, b);
  assert.equal(a.buildRevisionId, "immutable-revision-A");
  assert.ok(a.appliedConstraintRules.includes("GEO-GPU-LENGTH"));
  assert.equal(a.engineVersion, "geometry-1.0.0");
  assert.equal(a.geometryVersion, s.data.version);
  s.input.buildRevisionId = "revision-B";
  assert.notEqual(s.run().reproductionInput, a.reproductionInput);
  assert.ok(before);
});
test("malformed geometry, catalog mismatch, wrong slots, quantities and transforms fail closed", () => {
  const s = scenario();
  s.input.catalogVersion = "other";
  assert.throws(() => s.run());
  s.input.catalogVersion = "fixture";
  s.input.selections[0].quantity = 0;
  assert.throws(() => s.run());
  s.input.selections[0].quantity = 1;
  s.fields("GPU").lengthUm = fact("300.5");
  assert.throws(() => validateGeometry(s.data));
  s.fields("GPU").lengthUm = fact("300000");
  s.input.parameters = { safetyMarginUm: NaN };
  assert.throws(() => s.run());
  s.input.parameters = {
    placements: [
      {
        componentVersionId: "missing",
        positionUm: [0, 0, 0],
        quarterTurns: [0, 0, 0],
        refs: [],
        evidence: "Verified",
      },
    ],
  };
  assert.throws(() => s.run());
});
test("all 97 real parts are surveyed; independently verified fields retain source hashes", () => {
  const report = surveyGeometry(catalog, geometry);
  assert.equal(report.componentCount, 97);
  assert.equal(report.records.length, 97);
  assert.equal(report.verifiedComponents, 9);
  assert.equal(report.verifiedFields, 24);
  assert.equal(report.unknownFields, 90);
  assert.equal(
    catalog.components.every((c) => c.quality.dataKind === "RealUnverified"),
    true,
  );
  for (const r of geometry.records)
    for (const f of Object.values(r.fields))
      if (f.evidence === "Verified") {
        assert.match(f.rawSha256, /^[a-f0-9]{64}$/);
        assert.ok(f.locator);
      }
});
test("real GPU official lengths and strict SKU matching preserve original catalog", () => {
  const original = sha(
    readFileSync("datasets/real/" + catalog.datasetVersion + ".json"),
  );
  const data = normalizeGeometry(catalog, raw, registry);
  assert.deepEqual(data, geometry);
  const bad = structuredClone(raw);
  bad.observations[0].skuId = "chipset-only";
  assert.throws(() => normalizeGeometry(catalog, bad, registry), /Unmatched/);
  assert.equal(
    sha(readFileSync("datasets/real/" + catalog.datasetVersion + ".json")),
    original,
  );
});
test("geometry dry-run has no writes; publication, repeat and rollback preserve immutable files", () => {
  const dir = mkdtempSync(join(tmpdir(), "simbly-geometry-")),
    target = join(dir, "versions");
  try {
    const a = importGeometry({ directory: target, dryRun: true });
    assert.equal(existsSync(target), false);
    importGeometry({ directory: target });
    const before = readFileSync(join(target, a.version + ".json"));
    assert.equal(importGeometry({ directory: target }).idempotent, true);
    const changed = structuredClone(raw);
    changed.reviewedAt = "2026-11-27T00:00:00Z";
    const path = join(dir, "second.json");
    writeFileSync(path, JSON.stringify(changed));
    const b = importGeometry({ directory: target, rawPath: path });
    assert.notEqual(a.version, b.version);
    activateGeometry({ directory: target, version: a.version });
    assert.equal(readJson(join(target, "current.json")).version, a.version);
    assert.equal(
      importGeometry({ directory: target, rawPath: path }).idempotent,
      false,
    );
    assert.deepEqual(readFileSync(join(target, a.version + ".json")), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("tampered geometry, raw, aggregate survey and source permission reject without pointer changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "simbly-geometry-"));
  try {
    const a = importGeometry({ directory: dir }),
      pointer = readFileSync(join(dir, "current.json"));
    const bad = structuredClone(registry);
    bad.sources.find((s) => s.id === "geometry-asus").redistributionStatus =
      "Pending Review";
    assert.throws(
      () =>
        activateGeometry({ directory: dir, version: a.version, registry: bad }),
      /not approved/,
    );
    const file = join(dir, a.version + ".json"),
      bytes = readFileSync(file);
    writeFileSync(file, bytes + " ");
    assert.throws(
      () => activateGeometry({ directory: dir, version: a.version }),
      /checksum/,
    );
    assert.deepEqual(readFileSync(join(dir, "current.json")), pointer);
    writeFileSync(file, bytes);
    const mpath = join(dir, a.version + ".manifest.json"),
      m = readJson(mpath);
    m.survey.verifiedFields++;
    writeFileSync(mpath, JSON.stringify(m));
    assert.throws(
      () => verifyGeometryVersion({ directory: dir }),
      /aggregation/,
    );
    assert.deepEqual(readFileSync(join(dir, "current.json")), pointer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("original manufacturer checksum mismatch and unapproved source block normalization", () => {
  const bad = structuredClone(raw);
  bad.observations[0].rawSha256 = "0".repeat(64);
  assert.throws(() => normalizeGeometry(catalog, bad, registry), /checksum/);
  for (const key of [
    "verificationStatus",
    "redistributionStatus",
    "commercialUsageStatus",
  ]) {
    const r = structuredClone(registry);
    r.sources.find((s) => s.id === "geometry-asus")[key] = "Restricted";
    assert.throws(() => normalizeGeometry(catalog, raw, r), /not approved/);
  }
});
test("independent CLI uses authoritative saved snapshot and reproduces SHA-256", () => {
  const selections = catalog.components.filter((c) =>
    [
      "real-gpu-nvidia-asus-prime-rtx5070-o12g",
      "real-case-nzxt-h5-flow-2024",
    ].includes(c.sku.id),
  );
  const snapshot = {
    schemaVersion: "1.0.0",
    dataClass: "real",
    catalogVersion: catalog.datasetVersion,
    priceDatasetVersion: "user-prices",
    installations: selections.map((c) => ({
      id: c.id,
      slotKey: c.sku.category,
      componentVersionId: c.id,
      componentSnapshot: c,
      priceSnapshot: null,
      quantity: 1,
    })),
  };
  const request = {
    operation: "geometry",
    snapshot,
    buildRevisionId: "revision-A",
  };
  const execute = () => {
    const p = spawnSync(
      process.execPath,
      ["packages/engine-reference/dist/engine-reference/src/cli.js"],
      { input: JSON.stringify(request), encoding: "utf8" },
    );
    assert.equal(p.status, 0, p.stderr);
    return JSON.parse(p.stdout);
  };
  const a = execute();
  assert.equal(a.inputHash, sha(a.reproductionInput));
  assert.deepEqual(a, execute());
  assert.equal(
    a.results.find((r) => r.ruleId === "GEO-GPU-LENGTH").gapUm,
    106000,
  );
  assert.equal(
    a.results.find((r) => r.ruleId === "GEO-GPU-LENGTH").status,
    "Compatible",
  );
});

test("user cooler snapshot remains UserProvided in effective geometry and aggregate evidence", () => {
  const s = scenario();
  const cooler = {
    ...component("Cooler"),
    isFixture: false,
    sourceRef: "source-user-entered",
    specs: {
      heightUm: {
        state: "Known",
        value: "165000",
        evidenceRefs: ["source-user-entered"],
      },
    },
  };
  s.input.components = [cooler];
  s.input.selections = [
    { slotKey: "Cooler", componentVersionId: cooler.id, quantity: 1 },
  ];
  s.data.records = [];
  const r = s.run();
  assert.equal(r.evidenceLevel, "UserProvided");
  assert.equal(r.geometryRecords[0].fields.heightUm.evidence, "UserProvided");
  assert.equal(r.geometryRecords[0].fields.heightUm.observedAt, null);
  s.input.components = [component("CPU")];
  s.input.selections = [
    { slotKey: "CPU", componentVersionId: "CPU@fixture", quantity: 1 },
  ];
  assert.equal(s.run().evidenceLevel, "Unknown");
});
