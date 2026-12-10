import test from "node:test";
import assert from "node:assert/strict";
import {
  CHIP_WORK,
  chipWorkChoices,
  chipRoleFocus,
  chipRoleChange,
} from "../../engine/configuration/chip-work.mjs";
const profile = (apps = [], otherApp = "") => ({
  apps,
  otherApp,
  filesGb: null,
});
test("personal tasks stay in selected order; illustrative tasks never become profile data", () => {
  const p = profile(["photoshop27", "vscode"]),
    before = structuredClone(p);
  const r = chipWorkChoices(p);
  assert.equal(r.mode, "personal");
  assert.deepEqual(
    r.choices.filter((t) => !t.example).map((t) => t.id),
    p.apps,
  );
  assert.deepEqual(p, before);
  assert.equal(new Set(r.choices.map((t) => t.id)).size, r.choices.length);
  assert.ok(r.choices.find((t) => t.id === "chrome").example);
});
test("unknown tools and empty selections remain explicit examples", () => {
  for (const p of [profile(), profile(["unlisted"]), profile([], "my app")]) {
    const r = chipWorkChoices(p);
    assert.equal(r.mode, "example");
    assert.equal(r.unknown, p.apps.length > 0 || p.otherApp.length > 0);
  }
  assert.equal(chipWorkChoices(profile(["chrome"], "my app")).unknown, true);
});
test("incompatible game never becomes an actionable Mac graphics example", () => {
  const task = chipWorkChoices(profile(["valorant"])).choices[0];
  assert.equal(task.unsupported, true);
  assert.match(chipRoleChange({}, task), /실행 환경/);
});
test("role focus follows the changed component; unchanged or both preserve manual choice", () => {
  assert.equal(chipRoleFocus({ cpu: 0, gpu: 2 }, "cpu"), "gpu");
  assert.equal(chipRoleFocus({ cpu: 2, gpu: 0 }, "gpu"), "cpu");
  assert.equal(chipRoleFocus({ cpu: 0, gpu: 0 }, "gpu"), "gpu");
  assert.equal(chipRoleFocus({ cpu: 2, gpu: 2 }, "gpu"), "gpu");
});
test("actual configuration difference is associated with a concrete task role", () => {
  const c = {
    base: { cpu: 10, gpu: 8 },
    selected: { cpu: 10, gpu: 10 },
    delta: { cpu: 0, gpu: 2 },
  };
  assert.match(
    chipRoleChange(c, CHIP_WORK["android-emulator"]),
    /가상 폰 화면 그리기.*GPU 8→10코어.*CPU 그대로/,
  );
  assert.match(chipRoleChange(c, CHIP_WORK.photoshop27), /편집 화면 표시/);
});
test("every role has primary documentation and does not claim an upgrade requirement", () => {
  const hosts = [
    "developer.chrome.com",
    "code.visualstudio.com",
    "developer.android.com",
    "helpx.adobe.com",
    "support.riotgames.com",
  ];
  for (const t of Object.values(CHIP_WORK)) {
    assert.ok(t.sources.length);
    for (const s of t.sources) {
      assert.ok(hosts.includes(new URL(s.url).hostname));
      assert.equal(s.checkedAt, "2026-12-07");
    }
    assert.equal("recommendedCores" in t, false);
    if (!t.unsupported)
      assert.ok(t.cpu.label && t.gpu.label && t.cpu.detail && t.gpu.detail);
  }
});
