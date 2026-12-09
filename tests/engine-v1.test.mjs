import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { generateDataset } from "../scripts/synthetic-datasets.mjs";
import { validateContract } from "../scripts/schema.mjs";
import { snapshot as oldSnapshot, dataset as oldDataset } from "./helpers.mjs";
import {
  optimizeConfiguration,
  snapshotFromSelections,
  evaluateConstraints,
  estimatePower,
  dominates,
  constraintRegistry,
  ConstraintRegistry,
} from "../packages/engine-reference/dist/engine-reference/src/engine.js";
const strategies = [
  "exhaustive",
  "backtracking",
  "forward-checking",
  "branch-bound",
  "optimized",
];
const run = (p, strategy = "optimized") =>
  optimizeConfiguration({
    ...p,
    options: { ...p.options, maxTimeMs: 10000, strategy },
  });
const read = (c, k) => c.specs[k].value;
// Independent oracle: direct cartesian product and arithmetic over the known synthetic profile.
// Does not call the engine's validator, objective evaluator, dominance or pruning functions.
function oracle(p) {
  const cats = [
      "CPU",
      "GPU",
      "Motherboard",
      "Memory",
      "Storage",
      "PSU",
      "Case",
      "Cooler",
    ],
    out = [];
  function visit(xs) {
    if (xs.length < 8) {
      for (const c of p.catalog.components.filter(
        (c) => c.sku.category === cats[xs.length],
      ))
        visit([...xs, c]);
      return;
    }
    const [cpu, gpu, board, mem, storage, psu, box, cooler] = xs;
    if (xs.some((c) => p.requirements?.excludedIds?.includes(c.id))) return;
    if (
      p.requirements?.locks?.some(
        (l) =>
          xs.find((c) => c.sku.category === l.slotKey).id !==
            l.componentVersionId || l.quantity !== 1,
      )
    )
      return;
    const cost = xs.reduce(
      (a, c) =>
        a +
        BigInt(
          p.catalog.prices.find((price) => price.componentVersionId === c.id)
            .amountMinor,
        ),
      0n,
    );
    if (cost > BigInt(p.requirements?.budget ?? "999999999999")) return;
    if (
      read(cpu, "socket") !== read(board, "socket") ||
      !read(cpu, "supportedMemoryGenerations").includes(
        read(mem, "generation"),
      ) ||
      read(board, "memoryGeneration") !== read(mem, "generation")
    )
      return;
    if (
      BigInt(read(mem, "totalCapacityBytes")) >
        BigInt(read(cpu, "memoryMaxBytes")) ||
      BigInt(read(mem, "totalCapacityBytes")) >
        BigInt(read(board, "maxCapacityBytes")) ||
      read(mem, "moduleCount") > read(board, "dimmSlots")
    )
      return;
    if (
      BigInt(read(mem, "totalCapacityBytes")) <
        BigInt(p.requirements.minimumMemoryBytes ?? "0") ||
      BigInt(read(storage, "capacityBytes")) <
        BigInt(p.requirements.minimumStorageBytes ?? "0")
    )
      return;
    if (
      !read(box, "supportedBoardForms").includes(read(board, "formFactor")) ||
      BigInt(read(gpu, "lengthUm")) > BigInt(read(box, "maxGpuLengthUm")) ||
      read(gpu, "thicknessSlots") > read(box, "gpuSlots")
    )
      return;
    if (
      !read(cooler, "supportedSockets").includes(read(cpu, "socket")) ||
      BigInt(read(cooler, "heightUm")) > BigInt(read(box, "maxCoolerHeightUm"))
    )
      return;
    if (
      !read(board, "supportedCpuIds").includes(read(cpu, "supportId")) ||
      !read(board, "biosSupportedCpuIds").includes(read(cpu, "supportId"))
    )
      return;
    if (
      !read(box, "supportedPsuForms").includes(read(psu, "formFactor")) ||
      read(board, "eps8Required") > read(psu, "eps8Available") ||
      read(gpu, "pcie8Required") > read(psu, "pcie8Available")
    )
      return;
    if (
      !read(board, "supportedStorageInterfaces").includes(
        `${read(storage, "bus")}:${read(storage, "protocol")}`,
      ) ||
      read(board, "storageInterface") !==
        `${read(storage, "bus")}:${read(storage, "protocol")}` ||
      read(board, "storageSlots") < 1 ||
      read(board, "storageSlotsWithGpu") < 1
    )
      return;
    out.push({
      cost,
      cap: xs.reduce((a, c) => a + BigInt(read(c, "fixtureCapability")), 0n),
      power: xs
        .filter((c) => c.sku.category !== "PSU")
        .reduce((a, c) => a + BigInt(read(c, "dcLoadUpperMw")), 0n),
      ids: xs
        .map((c) => c.id)
        .sort()
        .join("|"),
    });
  }
  visit([]);
  return out;
}
function fullSnapshot(p) {
  return snapshotFromSelections(
    p.catalog,
    [
      "CPU",
      "GPU",
      "Motherboard",
      "Memory",
      "Storage",
      "PSU",
      "Case",
      "Cooler",
    ].map((cat) => ({
      slotKey: cat,
      componentVersionId: p.catalog.components.find(
        (c) => c.sku.category === cat,
      ).id,
      quantity: 1,
    })),
  );
}
for (const kind of [
  "small",
  "dense",
  "sparse",
  "tight-budget",
  "locked",
  "infeasible",
])
  test(`differential: ${kind}, five exact algorithms and independent oracle`, async () => {
    const p = generateDataset(kind, 41),
      expected = oracle(p),
      minimum = expected.reduce(
        (min, x) => (min === null || x.cost < min ? x.cost : min),
        null,
      );
    for (const strategy of strategies) {
      const r = await run(p, strategy);
      validateContract("EngineSearchResult", r);
      assert.equal(
        r.status,
        minimum === null ? "Infeasible" : "Optimal",
        `${strategy}: ${JSON.stringify(r.conflicts)}`,
      );
      assert.equal(r.candidates[0]?.totalPrice, minimum?.toString());
      for (const c of r.candidates) {
        assert.equal(c.compatibility.verified, true);
        assert.ok(
          expected.some(
            (x) =>
              x.ids ===
              c.selections
                .map((s) => s.componentVersionId)
                .sort()
                .join("|"),
          ),
        );
        assert.ok(BigInt(c.totalPrice) <= BigInt(p.requirements.budget));
      }
    }
  });
test("randomized differential properties over seeds, restrictions and safe bound", async () => {
  for (let seed = 1; seed <= 12; seed++) {
    const p = generateDataset(seed % 2 ? "sparse" : "small", seed);
    p.requirements.budget = String(1065000 + seed * 6000);
    const a = await run(p, "exhaustive"),
      b = await run(p);
    assert.equal(a.status, b.status);
    assert.equal(a.candidates[0]?.totalPrice, b.candidates[0]?.totalPrice);
    const relaxed = structuredClone(p);
    relaxed.requirements.budget = "3000000";
    const relaxedSet = oracle(relaxed),
      restrictedSet = oracle(p);
    assert.ok(
      restrictedSet.every((x) => relaxedSet.some((y) => x.ids === y.ids)),
    );
    const restricted = structuredClone(relaxed);
    restricted.requirements.excludedIds = [p.catalog.components[0].id];
    assert.ok(
      oracle(restricted).every((x) => relaxedSet.some((y) => x.ids === y.ids)),
    );
    for (const candidate of b.candidates)
      assert.ok(
        oracle(p).some(
          (x) =>
            x.ids ===
            candidate.selections
              .map((c) => c.componentVersionId)
              .sort()
              .join("|"),
        ),
      );
  }
});
test("Pareto frontier matches independent dominance and reference, equal vectors retained, deterministic cap", async () => {
  const p = generateDataset("multi-objective", 55);
  p.options.maxResults = 100;
  const xs = oracle(p);
  const expected = xs.filter(
    (b) =>
      !xs.some(
        (a) =>
          a.cost <= b.cost &&
          a.cap >= b.cap &&
          a.power <= b.power &&
          (a.cost < b.cost || a.cap > b.cap || a.power < b.power),
      ),
  );
  const a = await run(p, "exhaustive"),
    b = await run(p);
  assert.equal(a.status, "Optimal");
  assert.equal(b.status, "Optimal");
  assert.deepEqual(
    a.candidates.map((x) => x.id),
    b.candidates.map((x) => x.id),
  );
  assert.deepEqual(
    b.candidates
      .map((x) =>
        x.selections
          .map((c) => c.componentVersionId)
          .sort()
          .join("|"),
      )
      .sort(),
    expected.map((x) => x.ids).sort(),
  );
  for (const c of b.candidates)
    assert.ok(
      !b.candidates.some((other) =>
        dominates(
          other.objectiveValues,
          c.objectiveValues,
          p.options.objectives,
        ),
      ),
    );
  const limited = structuredClone(p);
  limited.options.maxResults = 1;
  const c = await run(limited);
  assert.equal(c.resultsTruncated, true);
  assert.equal(c.frontierComplete, false);
  assert.equal(c.optimality.guaranteed, true);
  const tied = generateDataset();
  for (const c of tied.catalog.components) {
    c.specs.fixtureCapability.value = "1";
  }
  for (const price of tied.catalog.prices) {
    price.amountMinor = "1";
  }
  tied.options.objectives = ["cost", "fixtureCapability"];
  tied.options.maxResults = 100;
  const tie = await run(tied);
  assert.equal(tie.statistics.feasibleSolutionCount, 256);
  assert.equal(tie.candidates.length, 100);
  assert.equal(tie.resultsTruncated, true);
});
test("strict, exploratory, original fixture and missing objectives preserve Unknown semantics", async () => {
  const p = generateDataset("unknown");
  const strict = await run(p);
  assert.equal(strict.status, "InsufficientData");
  assert.equal(strict.candidates.length, 0);
  assert.ok(strict.statistics.unknownAssignments > 0);
  p.options.unknownPolicy = "exploratory";
  const ex = await run(p);
  assert.equal(ex.status, "Optimal");
  assert.equal(ex.coverageIncomplete, true);
  assert.equal(ex.candidates[0].provisional, true);
  assert.equal(ex.candidates[0].compatibility.verified, false);
  assert.ok(
    ex.candidates[0].compatibility.unknownFields.includes("GPU.lengthUm"),
  );
  p.options.objectives = ["power"];
  for (const c of p.catalog.components) delete c.specs.dcLoadMethod;
  const missing = await run(p);
  assert.equal(missing.status, "InsufficientData");
  assert.equal(missing.candidates.length, 0);
  const advisory = generateDataset();
  for (const c of advisory.catalog.components.filter(
    (c) => c.sku.category === "GPU",
  ))
    c.specs.recommendedPsuMw = {
      state: "Unknown",
      reason: "advisory recommendation unavailable",
    };
  const advisoryResult = await run(advisory);
  assert.equal(advisoryResult.status, "Optimal");
  assert.equal(advisoryResult.candidates[0].compatibility.verified, false);
  assert.equal(advisoryResult.candidates[0].provisional, true);
  assert.ok(
    advisoryResult.candidates[0].compatibility.results
      .filter((x) => x.status === "Unknown")
      .every((x) => x.severity === "warning"),
  );
  const legacy = { catalog: oldDataset, options: { unknownPolicy: "strict" } };
  assert.equal((await run(legacy)).status, "InsufficientData");
  legacy.options.unknownPolicy = "exploratory";
  assert.ok((await run(legacy)).candidates[0].provisional);
});
test("partial assignments separate missing categories from missing selected specifications; known violations persist", () => {
  const p = generateDataset(),
    s = fullSnapshot(p);
  s.installations = s.installations.filter((x) =>
    ["GPU", "Case"].includes(x.slotKey),
  );
  s.installations.find(
    (x) => x.slotKey === "GPU",
  ).componentSnapshot.specs.lengthUm = { state: "Unknown", reason: "missing" };
  const r = evaluateConstraints(s, {}, true);
  assert.equal(r.results.find((x) => x.ruleId === "COMP-08").status, "Unknown");
  assert.equal(
    r.results.find((x) => x.ruleId === "COMP-01").status,
    "Incomplete",
  );
  assert.equal(
    r.results.find((x) => x.ruleId === "V1-REQUIRED").status,
    "Incomplete",
  );
  const completed = fullSnapshot(generateDataset());
  assert.deepEqual(
    evaluateConstraints(completed, {}, true),
    evaluateConstraints(completed, {}, false),
  );
  completed.installations = completed.installations.filter(
    (x) => x.slotKey !== "Motherboard",
  );
  completed.installations.find(
    (x) => x.slotKey === "CPU",
  ).componentSnapshot.specs.socket = {
    state: "Unknown",
    reason: "selected field missing",
  };
  assert.equal(
    evaluateConstraints(completed, {}, true).results.find(
      (x) => x.ruleId === "COMP-01",
    ).status,
    "Unknown",
  );
  const m = oldSnapshot("memoryCapacity");
  m.installations.find(
    (x) => x.slotKey === "CPU",
  ).componentSnapshot.specs.memoryMaxBytes = {
    state: "Unknown",
    reason: "test",
  };
  assert.equal(
    evaluateConstraints(m, {}, true).results.find((x) => x.ruleId === "COMP-05")
      .status,
    "Incompatible",
  );
});
test("global counts, locks, budgets, BIOS membership and radiator profiles use explicit data", () => {
  const p = generateDataset(),
    s = fullSnapshot(p),
    get = (c) => s.installations.find((x) => x.slotKey === c),
    check = (id) =>
      evaluateConstraints(s, {
        budget: "1",
        locks: [{ slotKey: "GPU", componentVersionId: "wrong", quantity: 1 }],
      }).results.find((x) => x.ruleId === id).status;
  get("Storage").quantity = 3;
  assert.equal(check("V1-LANE-SHARING"), "Incompatible");
  get("Storage").quantity = 5;
  assert.equal(check("V1-STORAGE-SLOTS"), "Incompatible");
  assert.equal(check("V1-BUDGET"), "Incompatible");
  assert.equal(check("V1-LOCKS"), "Incompatible");
  get("Motherboard").componentSnapshot.specs.biosSupportedCpuIds.value = [];
  assert.equal(check("V1-BIOS"), "Incompatible");
  get("Cooler").componentSnapshot.specs.coolerType.value = "liquid";
  get("Cooler").componentSnapshot.specs.radiatorProfile.value = "SYN-240";
  get("GPU").componentSnapshot.specs.lengthUm.value = "310000";
  assert.equal(check("V1-RADIATOR"), "Incompatible");
  get("GPU").componentSnapshot.specs.lengthUm.value = "300000";
  assert.equal(check("V1-RADIATOR"), "Compatible");
});
test("integrated graphics is explicit and never inferred from omitted GPU", async () => {
  const p = generateDataset();
  p.requirements.graphics = "integrated";
  const r = await run(p);
  assert.equal(r.status, "Optimal");
  assert.ok(!r.candidates[0].selections.some((x) => x.slotKey === "GPU"));
  assert.equal(r.candidates[0].compatibility.verified, true);
  for (const c of p.catalog.components.filter((c) => c.sku.category === "CPU"))
    c.specs.integratedGraphics.value = false;
  assert.equal((await run(p)).status, "Infeasible");
});
test("quantity domains preserve locked identical storage and memory; exclusions conflict is proven", async () => {
  const p = generateDataset();
  p.requirements.quantities = { Storage: [1, 2], Memory: [1, 2] };
  p.requirements.minimumStorageBytes = "2000000000000";
  p.requirements.locks = [
    { slotKey: "Memory", componentVersionId: "syn-memory-000@1", quantity: 2 },
  ];
  const r = await run(p);
  assert.equal(r.status, "Optimal");
  assert.equal(
    r.candidates[0].selections.find((x) => x.slotKey === "Memory").quantity,
    2,
  );
  assert.equal(
    r.candidates[0].selections.find((x) => x.slotKey === "Storage").quantity,
    2,
  );
  p.requirements.excludedIds = ["syn-memory-000@1"];
  assert.equal((await run(p)).status, "Infeasible");
});
test("time, node limits, asynchronous cancellation and runtime errors never claim optimal or infeasible", async () => {
  const p = generateDataset("large");
  p.options.maxTimeMs = 0;
  let r = await optimizeConfiguration(p);
  assert.equal(r.status, "Timeout");
  assert.equal(r.optimality.guaranteed, false);
  p.options.maxTimeMs = 10000;
  p.options.maxNodes = 1;
  r = await optimizeConfiguration(p);
  assert.equal(r.status, "Timeout");
  assert.equal(r.statistics.terminationReason, "node_limit");
  p.options.maxNodes = 100000;
  let cancelled = false;
  const timer = setTimeout(() => {
    cancelled = true;
  }, 5);
  r = await optimizeConfiguration(p, {
    isCancelled: () => cancelled,
    yieldEvery: 8,
  });
  clearTimeout(timer);
  assert.equal(r.status, "Cancelled");
  assert.equal(r.optimality.guaranteed, false);
  r = await optimizeConfiguration(p, {
    isCancelled: () => {
      throw new Error("injected runtime error");
    },
  });
  assert.equal(r.status, "Error");
  const incumbent = generateDataset("small");
  incumbent.options.maxNodes = 10;
  const limited = await optimizeConfiguration(incumbent);
  assert.equal(limited.status, "Timeout");
  assert.ok(limited.candidates.length);
  assert.equal(limited.optimality.guaranteed, false);
});
test("malformed catalog, duplicate IDs, unknown objective/options and conflicting locks return InvalidInput", async () => {
  for (const mutate of [
    (p) => p.catalog.components.push(p.catalog.components[0]),
    (p) => (p.catalog.components[0].specs.fixtureCapability.value = "NaN"),
    (p) => (p.catalog.components[0].specs.dcLoadUpperMw.value = "1"),
    (p) => (p.options.objectives = ["fps"]),
    (p) => (p.options.maxNodes = -1),
    (p) => (p.options.variableOrdering = "random"),
    (p) =>
      (p.requirements.locks = [
        { slotKey: "GPU", componentVersionId: "syn-gpu-000@1", quantity: 1 },
        { slotKey: "GPU", componentVersionId: "syn-gpu-001@1", quantity: 1 },
      ]),
    (p) => (p.requirements.quantities = { CPU: [2] }),
  ]) {
    const p = generateDataset();
    mutate(p);
    const r = await optimizeConfiguration(p);
    assert.equal(r.status, "InvalidInput");
    assert.equal(r.candidates.length, 0);
  }
  const p = generateDataset();
  p.catalog.prices.pop();
  const r = await run(p);
  assert.ok(["Optimal", "InsufficientData"].includes(r.status));
  assert.ok(r.coverageIncomplete);
});
test("power ranges exclude power limits and recommendations, distinguish missing and incompatible methods", () => {
  const s = fullSnapshot(generateDataset()),
    r = estimatePower(s);
  assert.equal(r.status, "Complete");
  assert.ok(r.estimatedSystemLoad);
  assert.equal(r.estimatedPeakLoad, null);
  const cpu = s.installations.find((x) => x.slotKey === "CPU");
  cpu.componentSnapshot.specs.powerLimitMw.value = "999999999";
  assert.deepEqual(estimatePower(s).knownSubtotal, r.knownSubtotal);
  cpu.componentSnapshot.specs.dcLoadMethod.value = "different";
  assert.equal(estimatePower(s).estimatedSystemLoad, null);
  assert.equal(estimatePower(s).knownSubtotal, null);
  assert.equal(estimatePower(s).methodSubtotals.length, 2);
  delete cpu.componentSnapshot.specs.dcLoadUpperMw;
  assert.equal(estimatePower(s).status, "InsufficientData");
  assert.equal(estimatePower(oldSnapshot()).estimatedSystemLoad, null);
});
test("deterministic input order, registry metadata and greedy failure is not infeasible", async () => {
  const p = generateDataset("sparse");
  const a = await run(p);
  p.catalog.components.reverse();
  p.catalog.prices.reverse();
  const b = await run(p);
  assert.deepEqual(a.candidates, b.candidates);
  assert.deepEqual(
    { ...a.statistics, elapsedMs: 0 },
    { ...b.statistics, elapsedMs: 0 },
  );
  for (const ordering of ["fixed", "mrv", "degree"]) {
    p.options.variableOrdering = ordering;
    assert.equal(
      (await run(p)).candidates[0].totalPrice,
      a.candidates[0].totalPrice,
    );
  }
  const rules = constraintRegistry().rules();
  assert.ok(rules.some((r) => r.type === "Unary"));
  assert.ok(rules.some((r) => r.type === "Global"));
  assert.throws(() =>
    new ConstraintRegistry().register(rules[0]).register(rules[0]),
  );
  const impossible = generateDataset("infeasible");
  const greedy = await run(impossible, "greedy");
  assert.equal(greedy.status, "Unresolved");
  assert.equal(greedy.candidates.length, 0);
  assert.equal(greedy.optimality.guaranteed, false);
});
test("new CLI JSON schema operations run without browser/database, reject malformed input and cancel via signal", async () => {
  const path = "packages/engine-reference/dist/engine-reference/src/cli.js",
    p = generateDataset();
  for (const request of [
    { operation: "optimize", problem: p },
    { operation: "catalog", catalog: p.catalog },
    { operation: "catalog", catalog: oldDataset },
    { operation: "validate_build", snapshot: fullSnapshot(p) },
    { operation: "estimate_power", snapshot: fullSnapshot(p) },
  ]) {
    const r = spawnSync("node", [path], {
      input: JSON.stringify(request),
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(JSON.parse(r.stdout));
  }
  const invalid = spawnSync("node", [path], {
    input: JSON.stringify({
      operation: "optimize",
      problem: { catalog: p.catalog, options: { objectives: ["fps"] } },
    }),
    encoding: "utf8",
  });
  assert.equal(invalid.status, 1);
  const large = generateDataset("large", 6, 20);
  large.options = {
    ...large.options,
    strategy: "exhaustive",
    maxTimeMs: 10000,
  };
  await new Promise((resolve, reject) => {
    const child = spawn("node", [path], { stdio: ["pipe", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (d) => {
      output += d;
    });
    child.stdin.end(JSON.stringify({ operation: "optimize", problem: large }));
    const t = setTimeout(() => child.kill("SIGTERM"), 400);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(t);
      try {
        assert.equal(code, 0);
        assert.equal(JSON.parse(output).status, "Cancelled");
        resolve();
      } catch (e) {
        reject(e);
      }
    });
  });
});

test("adversarial price and geometry permutations preserve exhaustive optimum", async () => {
  for (let seed = 1; seed <= 20; seed++) {
    const p = generateDataset("sparse", seed);
    let state = seed;
    const random = () => {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0;
      return state;
    };
    for (const price of p.catalog.prices)
      price.amountMinor = String(1000 + (random() % 200000));
    for (const c of p.catalog.components.filter(
      (c) => c.sku.category === "GPU",
    ))
      c.specs.lengthUm.value = String(200000 + (random() % 200000));
    p.requirements.budget = String(700000 + (random() % 400000));
    const expected = oracle(p),
      exhaustive = await run(p, "exhaustive"),
      optimized = await run(p);
    assert.equal(exhaustive.statistics.feasibleSolutionCount, expected.length);
    assert.equal(optimized.status, exhaustive.status);
    assert.equal(
      optimized.candidates[0]?.totalPrice,
      exhaustive.candidates[0]?.totalPrice,
    );
  }
});

test("compound connector and BIOS violations cannot be hidden by Unknown in exploratory search", async () => {
  const p = generateDataset();
  for (const c of p.catalog.components.filter((c) => c.sku.category === "GPU"))
    c.specs.pcie8Required.value = 9;
  for (const c of p.catalog.components.filter(
    (c) => c.sku.category === "Motherboard",
  ))
    c.specs.eps8Required = {
      state: "Unknown",
      reason: "missing independent board field",
    };
  p.options.unknownPolicy = "exploratory";
  for (const strategy of ["exhaustive", "optimized"])
    assert.equal((await run(p, strategy)).status, "Infeasible");
  const s = fullSnapshot(generateDataset());
  const board = s.installations.find(
    (x) => x.slotKey === "Motherboard",
  ).componentSnapshot;
  board.specs.supportedCpuIds.value = [];
  board.specs.biosSupportedCpuIds = {
    state: "Unknown",
    reason: "installed BIOS unknown",
  };
  assert.equal(
    evaluateConstraints(s).results.find((x) => x.ruleId === "V1-BIOS").status,
    "Incompatible",
  );
  const locked = generateDataset();
  locked.requirements.quantities = { Memory: [1] };
  locked.requirements.locks = [
    { slotKey: "Memory", componentVersionId: "syn-memory-000@1", quantity: 2 },
  ];
  assert.equal((await run(locked)).status, "Infeasible");
});
