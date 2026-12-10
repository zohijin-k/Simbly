import test from "node:test";
import assert from "node:assert/strict";
import { readJson } from "./helpers.mjs";
import {
  loadMacOptions,
  loadServiceConfig,
  memoryComparison,
  emptyWorkspace,
} from "../engine/index.mjs";
import {
  validateMacCatalog,
  makeMacModel,
  normalizeMacPicks,
  selectMacOption,
  activateMacModel,
} from "../web/views/service/mac-models.js";
const catalog = validateMacCatalog(
  readJson("v3/data/service/macbook-catalog.json"),
);
const template = loadMacOptions(
  readJson("v3/data/service/macbook-options.json"),
);
const model = (id) =>
  makeMacModel(
    template,
    catalog.models.find((m) => m.id === id),
  );
test("catalog: all 17 official configurations load with only supported capacities", () => {
  assert.equal(catalog.models.length, 17);
  assert.deepEqual(
    [...new Set(catalog.models.map((m) => m.year))].sort(),
    [2024, 2025, 2026],
  );
  for (const entry of catalog.models) {
    const mac = loadMacOptions(makeMacModel(template, entry));
    assert.deepEqual(
      mac.groups[1].options.map((o) => o.gb),
      entry.memoryGb,
    );
    assert.deepEqual(
      mac.groups[2].options.map((o) => o.gb),
      entry.storageGb,
    );
    assert.equal(entry.image, undefined, "product photos are not bundled");
    assert.match(entry.source.checkedAt, /^2026-(11-30|12-02)$/);
  }
});
test("catalog: reject nonofficial sources, fictional performance and invalid requirements", () => {
  for (const mutate of [
    (d) => (d.models[0].source.url = "https://example.com/"),
    (d) => (d.models[0].chipOptions[0].fps = 60),
    (d) => (d.models[0].memoryRequirements[24] = "unknown"),
    (d) => (d.models[0].memoryGb = [0]),
  ]) {
    const bad = structuredClone(catalog);
    mutate(bad);
    assert.throws(() => validateMacCatalog(bad));
  }
});
test("selections: old SSD IDs retain capacity; unsupported memory moves to closest capacity", () => {
  let picks = normalizeMacPicks(
    model("air13-m5"),
    { memory: "mem-24", storage: "ssd-1t" },
    template,
  );
  assert.equal(picks.storage, "ssd-1000");
  assert.equal(picks.memory, "mem-24");
  picks = normalizeMacPicks(
    model("air13-m3"),
    { memory: "mem-32", storage: "ssd-1000" },
    model("air13-m5"),
  );
  assert.equal(picks.memory, "mem-24");
  assert.equal(picks.storage, "ssd-1000");
});
test("selections: required chips follow high memory and storage configurations", () => {
  const max = catalog.models.find((m) => m.id === "pro14-m5max");
  const picks = normalizeMacPicks(model(max.id), {
    memory: "mem-128",
    storage: "ssd-2000",
  });
  assert.equal(picks.chip, max.memoryRequirements[128]);
  assert.equal(
    model(max.id).groups[0].options.find((o) => o.id === picks.chip).gpuCores,
    40,
  );
  assert.equal(
    normalizeMacPicks(model("air13-m5"), {
      memory: "mem-16",
      storage: "ssd-1000",
    }).chip,
    "m5-10c-10g",
  );
});
test("switching models restores each configuration without replacing apps or files", () => {
  const memory = { workspace: emptyWorkspace() },
    storage = { lib: ["apps", "photos"] };
  const ctx = {
    mac: template,
    macTemplate: template,
    macCatalog: catalog,
    state: {
      service: {
        mac: { picks: { memory: "mem-24", storage: "ssd-1t" } },
        memory,
        storage,
      },
    },
  };
  const workspace = memory.workspace,
    files = storage.lib;
  activateMacModel(ctx, "air13-m5");
  activateMacModel(ctx, "air13-m3");
  ctx.state.service.mac.picks.memory = "mem-8";
  activateMacModel(ctx, "air13-m5");
  assert.equal(ctx.state.service.mac.picks.memory, "mem-24");
  activateMacModel(ctx, "air13-m3");
  assert.equal(ctx.state.service.mac.picks.memory, "mem-8");
  assert.equal(memory.focusCap, 8);
  assert.equal(storage.capacityGb, 1000);
  assert.equal(memory.workspace, workspace);
  assert.equal(storage.lib, files);
});
test("previous-generation 8GB memory uses the same demand calculation", () => {
  const cfg = loadServiceConfig(readJson("v3/data/service/demo1.json"));
  const result = memoryComparison(cfg, emptyWorkspace(), [8, 16, 24]);
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[0].capacityGb, 8);
  assert.equal(
    result.rows[0].remainingGb.value + result.rows[0].demandGb.value,
    8,
  );
});

test("startup catalog initialization preserves the selected experience capacities", () => {
  const workspace = emptyWorkspace(),
    lib = ["photos", "video"];
  const ctx = {
    mac: template,
    macTemplate: template,
    macCatalog: catalog,
    state: {
      service: {
        mac: { picks: { memory: "mem-24", storage: "ssd-1t" } },
        memory: { workspace, focusCap: 32 },
        storage: { lib, capacityGb: 2000, extraCap: null },
      },
    },
  };
  activateMacModel(ctx, "air13-m5", { syncExperience: false });
  assert.equal(ctx.state.service.memory.focusCap, 32);
  assert.equal(ctx.state.service.storage.capacityGb, 2000);
  assert.equal(ctx.state.service.storage.extraCap, null);
  assert.equal(ctx.state.service.memory.workspace, workspace);
  assert.equal(ctx.state.service.storage.lib, lib);
  activateMacModel(ctx, "air13-m5");
  assert.equal(ctx.state.service.memory.focusCap, 24);
  assert.equal(ctx.state.service.storage.capacityGb, 1000);
});

test("explicit chip selection keeps the chip and adjusts dependent capacities", () => {
  const air = model("air13-m5");
  const large = normalizeMacPicks(air, {
    chip: "m5-10c-10g",
    memory: "mem-32",
    storage: "ssd-1000",
  });
  const small = selectMacOption(air, large, "chip", "m5-10c-8g");
  assert.deepEqual(small, {
    chip: "m5-10c-8g",
    memory: "mem-16",
    storage: "ssd-512",
  });
  const upgraded = selectMacOption(air, small, "memory", "mem-24");
  assert.deepEqual(upgraded, {
    chip: "m5-10c-10g",
    memory: "mem-24",
    storage: "ssd-512",
  });
  assert.equal(
    selectMacOption(air, upgraded, "memory", "mem-16").chip,
    "m5-10c-10g",
  );
});
test("Max GPU variants use their official, distinct memory configurations", () => {
  for (const id of [
    "pro14-m4max",
    "pro16-m4max",
    "pro14-m5max",
    "pro16-m5max",
  ]) {
    const mac = model(id),
      chips = mac.groups[0].options;
    const base = normalizeMacPicks(mac, {});
    const upper = selectMacOption(mac, base, "chip", chips[1].id);
    assert.equal(upper.memory, "mem-48");
    assert.equal(
      selectMacOption(mac, upper, "chip", chips[0].id).memory,
      "mem-36",
    );
  }
});
test("every offered option can be explicitly selected and yields a stable supported configuration", () => {
  for (const entry of catalog.models) {
    const mac = model(entry.id),
      base = normalizeMacPicks(mac, {});
    for (const group of mac.groups)
      for (const option of group.options) {
        const selected = selectMacOption(mac, base, group.id, option.id);
        assert.equal(
          selected[group.id],
          option.id,
          `${entry.id}/${group.id}/${option.id}`,
        );
        assert.deepEqual(normalizeMacPicks(mac, selected), selected);
      }
  }
  assert.throws(() =>
    selectMacOption(model("air13-m5"), {}, "chip", "fictional"),
  );
});
test("previous Air and Pro models include the official alternative chip variants", () => {
  assert.deepEqual(
    model("air13-m3").groups[0].options.map((o) => o.gpuCores),
    [8, 10],
  );
  assert.deepEqual(
    model("air13-m4").groups[0].options.map((o) => o.gpuCores),
    [8, 10],
  );
  assert.deepEqual(
    model("pro14-m4pro").groups[0].options.map((o) => o.cpuCores),
    [12, 14],
  );
});
