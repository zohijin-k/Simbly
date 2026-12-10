// Phase 5 §7: pack picks follow the user's task and goal, never evidence grade alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { goalBasedPicks, performanceTarget, performanceProfile, judgeTarget } from "../../research/engine/index.mjs";
import { loadAll } from "../helpers.mjs";

const { registry, packs } = loadAll();
const cond = { workers: 8, background: 0 };

test("no goal → nothing judged; only measured reference devices offered to experience", () => {
  const r = goalBasedPicks({ simulation: "render-job", condition: cond, packs, registry });
  assert.equal(r.mode, "no-goal");
  assert.ok(r.picks.length >= 2);
  assert.ok(r.picks.every((p) => p.verdict === null && p.role === "measured-reference"));
});

test("goal picks: closest meeting pack first, then a contrast; illustrative/unknown never picked as meeting", () => {
  for (const maxSeconds of [0.6, 0.8, 0.82, 1.0, 1.2, 2.0, 5.0]) {
    for (const [simulation, condition] of [["render-job", cond], ["render-job", { workers: 8, background: 2 }], ["dev-build", { scenario: "full", background: 0 }]]) {
      const r = goalBasedPicks({ simulation, condition, maxSeconds, packs, registry });
      assert.equal(r.mode, "goal");
      const t = performanceTarget({ simulation, condition, maxSeconds });
      for (const p of r.picks) {
        const pack = packs.find((x) => x.id === p.packId);
        const j = judgeTarget(t, performanceProfile(t, pack, registry));
        assert.equal(j.verdict, p.verdict, "verdict recomputed from the engine");
        assert.ok(["meets", "uncertain", "does-not-meet"].includes(p.verdict), `${p.packId} picked with ${p.verdict}`);
        assert.notEqual(p.class, "Illustrative");
      }
      const meeting = r.picks.filter((p) => p.verdict === "meets");
      if (meeting.length > 1) assert.ok(Math.abs(meeting[0].value - maxSeconds) <= Math.abs(meeting[1].value - maxSeconds), "closest-to-goal first, not fastest");
      for (const n of r.notJudged) assert.ok(!r.picks.some((p) => p.packId === n.packId));
    }
  }
});

test("high evidence grade does not mean good: a Measured pack that misses the goal is a contrast, not a recommendation", () => {
  const r = goalBasedPicks({ simulation: "dev-build", condition: { scenario: "full", background: 0 }, maxSeconds: 2, packs, registry });
  const eff = r.picks.find((p) => p.packId === "efficiency-4");
  assert.ok(eff, "efficiency-4 (Measured, 3.35 s) is offered");
  assert.equal(eff.verdict, "does-not-meet");
  assert.equal(eff.role, "contrast-missing");
  const bal = r.picks.find((p) => p.packId === "balanced-8");
  assert.equal(bal.role, "closest-meeting");
  assert.match(r.note, /구매 추천이 아닙니다/);
});

test("a goal no measured pack can judge yields no picks, not a guess", () => {
  const r = goalBasedPicks({ simulation: "blender-render", condition: { preset: "res360-s32", background: 0 }, maxSeconds: 10, packs, registry });
  assert.ok(["goal", "out-of-scope"].includes(r.mode));
  assert.equal(r.picks.length, 0);
  assert.equal(goalBasedPicks({ simulation: "frame-experience", packs, registry }).mode, "not-supported");
});
