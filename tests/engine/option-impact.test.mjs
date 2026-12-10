import test from "node:test";
import assert from "node:assert/strict";
import { readJson } from "./helpers.mjs";
import {
  makeMacModel,
  normalizeMacPicks,
  selectMacOption,
} from "../engine/configuration/catalog.mjs";
import { optionImpact } from "../engine/configuration/option-impact.mjs";
const catalog = readJson("v3/data/service/macbook-catalog.json"),
  template = readJson("v3/data/service/macbook-options.json"),
  requirements = readJson("v3/data/service/app-requirements.json");
const profile = (apps = [], filesGb = null, otherApp = "") => ({
  apps,
  filesGb,
  otherApp,
});
const model = (id) =>
  makeMacModel(
    template,
    catalog.models.find((m) => m.id === id),
  );
const mac = model("air13-m5"),
  base = normalizeMacPicks(mac);
const get = (picks = base, p = profile(), m = mac) =>
  optionImpact({ mac: m, picks, profile: p, requirements });
test("chip change can add GPU cores while CPU remains identical, without inventing a speed", () => {
  const r = get(selectMacOption(mac, base, "chip", "m5-10c-10g"));
  assert.deepEqual(r.chip.delta, { cpu: 0, gpu: 2 });
  for (const k of ["speedup", "fps", "seconds", "performance"])
    assert.equal(k in r.chip, false);
});
test("empty profile uses an explicitly scoped example and never writes it into actual tasks", () => {
  const p = profile(),
    before = structuredClone(p);
  const r = get(base, p);
  assert.equal(r.memory.mode, "example");
  assert.equal(r.storage.mode, "example");
  assert.deepEqual(p, before);
});
test("memory crosses official recommendation and retains the same app context", () => {
  const p = profile(["android-emulator"]),
    a = get(base, p),
    b = get(selectMacOption(mac, base, "memory", "mem-32"), p);
  assert.equal(a.memory.state, "below-recommended");
  assert.equal(b.memory.state, "at-recommended");
  assert.equal(a.memory.primary.id, b.memory.primary.id);
  assert.equal(b.memory.deltaGb, 16);
  assert.equal("demandGb" in b.memory, false);
});
test("requirements from multiple apps are not added into an artificial demand", () => {
  const r = get(base, profile(["android-emulator", "photoshop27"]));
  assert.equal(r.memory.primary.recommendedGb, 32);
  assert.equal(r.memory.otherApps, 1);
});
test("unknown selected app never silently becomes the Android example", () => {
  for (const p of [profile(["chrome"]), profile([], null, "unlisted tool")]) {
    const r = get(base, p);
    assert.equal(r.memory.mode, "personal");
    assert.equal(r.memory.state, "unknown");
  }
});
test("unsupported environment stays unsupported at every supported memory capacity", () => {
  for (const gb of [16, 24, 32])
    assert.equal(
      get(
        selectMacOption(mac, base, "memory", `mem-${gb}`),
        profile(["valorant"]),
      ).memory.state,
      "unsupported",
    );
});
test("SSD compares the same explicit file amount and shows deficit before headroom", () => {
  const p = profile([], 600),
    a = get(base, p),
    b = get(selectMacOption(mac, base, "storage", "ssd-1000"), p);
  assert.equal(a.storage.remainderGb, -88);
  assert.equal(b.storage.remainderGb, 400);
  assert.equal(b.storage.deltaGb, 488);
  assert.equal(a.storage.filesGb, b.storage.filesGb);
  assert.equal(b.storage.scope, "files-only-nominal");
  assert.equal(b.storage.mode, "personal");
});
test("zero files are a known input and do not become example data", () => {
  const r = get(base, profile([], 0));
  assert.equal(r.storage.filesGb, 0);
  assert.equal(r.storage.mode, "personal");
  assert.equal(r.storage.selectedFraction, 0);
});
test("unsupported direct combinations are rejected; catalog dependent changes remain visible", () => {
  const m = model("air13-m4"),
    p = normalizeMacPicks(m),
    next = selectMacOption(m, p, "memory", "mem-32");
  const r = get(next, profile(), m);
  assert.equal(r.chip.delta.gpu, 2);
  assert.equal(r.memory.selectedGb, 32);
  assert.throws(() => get({ ...p, memory: "mem-32" }, profile(), m));
});
test("every supported catalog option produces bounded fractions and sourced counts", () => {
  for (const entry of catalog.models) {
    const m = model(entry.id),
      p = normalizeMacPicks(m);
    for (const g of m.groups)
      for (const o of g.options) {
        const picks = selectMacOption(m, p, g.id, o.id),
          r = get(picks, profile(), m);
        assert.ok(
          r.storage.selectedFraction >= 0 && r.storage.selectedFraction <= 1,
        );
        assert.ok(r.memory.selectedGb <= r.memory.scaleGb);
        assert.match(r.chip.source.url, /apple\.com/);
      }
  }
});
test("storage-experience files stand in for an empty file size, but never override a typed size", () => {
  const fromExperience = optionImpact({
    mac,
    picks: base,
    profile: profile(),
    requirements,
    fallbackFiles: { gb: 550, mode: "experience" },
  });
  assert.equal(fromExperience.storage.filesGb, 550);
  assert.equal(fromExperience.storage.mode, "experience");
  assert.equal(fromExperience.storage.remainderGb, -38);
  assert.equal(fromExperience.storage.scope, "files-only-nominal");
  const typed = optionImpact({
    mac,
    picks: base,
    profile: profile([], 120),
    requirements,
    fallbackFiles: { gb: 550, mode: "experience" },
  });
  assert.equal(typed.storage.filesGb, 120);
  assert.equal(typed.storage.mode, "personal");
  const invalid = optionImpact({
    mac,
    picks: base,
    profile: profile(),
    requirements,
    fallbackFiles: { gb: Number.NaN, mode: "experience" },
  });
  assert.equal(invalid.storage.filesGb, 200);
  assert.equal(invalid.storage.mode, "example");
});
test("memory-experience apps stand in for an empty app list as representative entries, never summed", () => {
  const withApps = (fallbackApps, p = profile()) =>
    optionImpact({ mac, picks: base, profile: p, requirements, fallbackApps });
  const r = withApps({ apps: ["chrome", "photoshop27", "vscode"], unmatched: 2, mode: "experience" });
  assert.equal(r.memory.mode, "experience");
  assert.equal(r.memory.primary.id, "photoshop27");
  assert.equal(r.memory.state, "at-recommended");
  assert.equal(r.memory.unmatchedApps, 2);
  assert.equal("demandGb" in r.memory, false);
  const none = withApps({ apps: [], unmatched: 3, mode: "experience" });
  assert.equal(none.memory.mode, "experience");
  assert.equal(none.memory.primary, null);
  assert.equal(none.memory.state, "unknown");
  const unknownId = withApps({ apps: ["not-an-app"], unmatched: 0, mode: "example" });
  assert.equal(unknownId.memory.mode, "example");
  assert.equal(unknownId.memory.primary, null);
  const typed = withApps(
    { apps: ["photoshop27"], unmatched: 0, mode: "experience" },
    profile(["android-emulator"]),
  );
  assert.equal(typed.memory.mode, "personal");
  assert.equal(typed.memory.primary.id, "android-emulator");
  assert.equal(typed.memory.unmatchedApps, 0);
});
