// Development simulation: replay fidelity (DEV-1 D3), Unknown handling, comparability, real execution.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readJson, loadAll } from "../helpers.mjs";
import { evaluateDev, synchronizedDevRun, devLifecycleAt, validateDevCondition, observedDifference, liveComparable, DEV_WORKLOAD } from "../../research/engine/index.mjs";

const { registry, packs, byId } = loadAll();
const devRecords = registry.list((r) => r.kind === "measurement" && r.workload === "dev-tsc");
const evalPath = "research/results/dev1-evaluation.json";

test("D3 replay fidelity: lifecycle reconstructs every recorded phase boundary and the completion time (100%)", () => {
  assert.ok(devRecords.length, "DEV-1 recording missing");
  let checked = 0;
  for (const r of devRecords) {
    const raw = readJson(r.source.path).runs.find((x) => `${x.scenario}.${x.profile}.b${x.background}` === r.source.scenario && x.rep === r.timeline.run);
    assert.ok(raw, `${r.id}: representative run present in the raw recording`);
    assert.equal(r.timeline.phases.length, raw.phases.length);
    const tl = { mode: "measured-replay", phases: r.timeline.phases, end: r.timeline.wallSeconds };
    for (const [i, p] of r.timeline.phases.entries()) {
      assert.ok(Math.abs(p.end - raw.phases[i].end) < 1e-6 && Math.abs(p.start - raw.phases[i].start) < 1e-6, `${r.id}: phase ${p.id} equals raw`);
      if (p.end - p.start > 1e-6) {
        const mid = devLifecycleAt(tl, (p.start + p.end) / 2);
        assert.equal(mid.phase.id, p.id, `${r.id}: phase at midpoint`);
      }
      const after = devLifecycleAt(tl, p.end + 1e-9);
      if (p.id !== "exit") assert.ok(after.lines.some((l) => l.phase === p.id), `${r.id}: ${p.id} listed as completed after its end`);
      checked++;
    }
    const done = devLifecycleAt(tl, r.timeline.wallSeconds);
    assert.equal(done.jobState, "completed");
    assert.equal(done.elapsed, r.timeline.wallSeconds);
    assert.ok(Math.abs(r.timeline.wallSeconds - raw.wallSeconds) < 1e-6, `${r.id}: completion equals raw`);
    assert.equal(devLifecycleAt(tl, -1e-6).jobState, "waiting");
  }
  assert.ok(checked > 0);
});

test("dev values exist only for measured (device, profile, condition); illustrative and unanchored packs stay Unknown", () => {
  for (const p of packs) {
    for (const scenario of DEV_WORKLOAD.conditions.scenario.values)
      for (const background of DEV_WORKLOAD.conditions.background.values) {
        const r = evaluateDev(p, { scenario, background }, registry);
        if (!p.anchor || !p.profiles?.["dev-tsc"]) {
          assert.equal(r.completion.class, "Unknown", `${p.id} must be Unknown`);
          assert.equal(r.completion.value, null);
          assert.equal(r.timeline.mode, "none");
        } else if (r.completion.class !== "Unknown") {
          assert.equal(r.completion.class, "Measured");
          const rec = registry.require(r.completion.evidence[0]);
          assert.equal(rec.device, p.anchor.device);
          assert.equal(rec.condition.profile, p.profiles["dev-tsc"]);
          assert.equal(rec.condition.scenario, scenario);
          assert.equal(rec.condition.background, background);
        }
      }
  }
});

test("unsupported dev conditions are rejected (no silent substitution)", () => {
  assert.throws(() => validateDevCondition({ scenario: "watch" }));
  assert.throws(() => validateDevCondition({ background: 8 }));
  assert.deepEqual(validateDevCondition({}), { scenario: "full", background: 0 });
});

test("synchronized dev run: every lane runs the same job definition", () => {
  const sel = packs.slice(0, 3);
  const run = synchronizedDevRun({ packs: sel, condition: { scenario: "incremental", background: 4 }, registry });
  assert.equal(new Set(run.lanes.map((l) => l.result.jobFingerprint)).size, 1);
  assert.equal(run.rows.length, 3);
});

test("observed difference requires non-overlapping ranges", () => {
  assert.equal(observedDifference({ value: 1, range: [0.9, 1.1] }, { value: 1.05, range: [1.0, 1.2] }).observed, false);
  const d = observedDifference({ value: 1, range: [0.9, 1.1] }, { value: 3, range: [2.8, 3.1] });
  assert.equal(d.observed, true);
  assert.equal(d.faster, "a");
  assert.ok(Math.abs(d.ratio - 3) < 1e-9);
  assert.equal(observedDifference({ value: null }, { value: 1, range: [1, 1] }).observed, false);
});

test("live run is comparable with the recording only for an identical job", () => {
  const rec = { fixtureSha256: "abc", typescript: "5.9.3", scenario: "full", background: 0 };
  assert.equal(liveComparable(rec, rec).comparable, true);
  assert.equal(liveComparable({ ...rec, typescript: "6.0.0" }, rec).comparable, false);
  assert.equal(liveComparable({ ...rec, fixtureSha256: "x" }, rec).comparable, false);
  assert.equal(liveComparable({ ...rec, background: 4 }, rec).comparable, false);
});

test("DEV-1 judged result is consistent with the catalog and validation status", async () => {
  assert.ok(existsSync(join(ROOT, evalPath)), "DEV-1 evaluation missing");
  const ev = readJson(evalPath);
  const st = readJson("data/validation-status.json").elements;
  const { categoryById, applyValidation } = await import("../../research/engine/index.mjs");
  applyValidation(st);
  if (ev.verdict === "not-judged") {
    assert.notEqual(categoryById("development").status, "available", "D2 not judged → development must not be offered as available");
    return;
  }
  assert.equal(st["dev.outputDeterminism"].status, ev.D2.pass ? "pass" : "fail");
  assert.equal(st["dev.repeatability"].status, ev.D1.pass ? "pass" : "fail");
  assert.equal(categoryById("development").status === "available", ev.D2.pass, "D2 failure action: not available");
  assert.equal(Boolean(registry.get("fact.r1.ecore-clamp")), ev.D4.pass, "D4 gate controls the clamp profile evidence");
  assert.equal(byId.has("efficiency-4"), ev.D4.pass, "D4 failure action: efficiency pack hidden");
});

test("tsc 결과 처리: 실제 harness를 고정 실행 자료로 호출한다 (실제 컴파일 아님)", async () => {
  const { runDevJob, verifyFixture } = await import("../../research/measure/dev-harness.mjs");
  verifyFixture();
  const events = [];
  const r = await runDevJob("full", "default", {
    compilerPath: join(ROOT, "tests/fixtures/research/tsc.cjs"),
    onEvent: e => events.push(e.type),
  });
  assert.equal(r.exitCode, 0, r.log);
  assert.deepEqual(events, ["start", "output", "exit"]);
  assert.deepEqual(r.phases.map(p=>p.id), ["startup","program","bind","check","emit","exit"]);
  assert.equal(r.diagnostics.Files, 1);
  assert.equal(r.diagnostics["Total time"], 0.004);
  assert.deepEqual(r.output, {files:1, sha256:"c833c9021b6fef007f01f3362947b920652948683e21aef6c7e06f24e27bada3"});
});

test("실제 연구 도구는 서비스 타입 검사 패키지와 별도 경로에 있다", async () => {
  const { RESEARCH_TOOL_DIR } = await import("../../research/tools/external-toolchain.mjs");
  const { DEV_SCENARIOS, tsconfigFor } = await import("../../research/measure/dev-harness.mjs");
  const { TREES } = await import("../../research/workload-kit/build-kit.mjs");
  assert.notEqual(RESEARCH_TOOL_DIR, "node_modules");
  assert.equal(tsconfigFor(DEV_SCENARIOS.full).compilerOptions.typeRoots[0],
    join(ROOT, RESEARCH_TOOL_DIR, "@types"));
  for (const name of ["typescript", "@types/node", "undici-types"])
    assert.ok(TREES.some(([target, source]) =>
      target === `tools/node_modules/${name}` && source === `${RESEARCH_TOOL_DIR}/${name}`));
});
