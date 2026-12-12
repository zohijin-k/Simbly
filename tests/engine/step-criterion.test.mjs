// "단계로 찾기": the criterion is the last step the user answered 괜찮음, and GPU · CPU steps come from the config.
import test from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../helpers.mjs";
import {
  loadServiceConfig, cpuSteps, cpuComparison, gpuSteps, gpuComparisonAxis, validGpuCompared, normalizeGpuChoices,
  stepRun, stepAnswer, stepDone, stepIndex, stepCriterion, stepOutcome,
} from "../../engine/experience.mjs";
import { validChoice } from "../../engine/configuration/validation.mjs";
import { decodeState } from "../../engine/configuration/state-codec.mjs";

const doc = readJson("data/service/demo1.json");
const cfg = loadServiceConfig(doc);
const answer = (answers, total = 3) => answers.reduce((run, a) => stepAnswer(run, a), stepRun(total));

test("단계 판정: 모두 괜찮음이면 마지막 단계가 기준이다", () => {
  const run = answer(["ok", "ok", "ok"]);
  assert.equal(stepDone(run), true);
  assert.equal(stepCriterion(run), 2);
  assert.equal(stepOutcome(run), "criterion");
});

test("단계 판정: 중간에서 불편함이면 그 앞의 마지막 괜찮음 단계가 기준이고 거기서 끝난다", () => {
  const run = answer(["ok", "bad"]);
  assert.equal(stepDone(run), true);
  assert.equal(stepCriterion(run), 0);
  assert.throws(() => stepAnswer(run, "ok"), /finished/);
});

test("단계 판정: 첫 단계부터 불편함이면 기준이 없다", () => {
  const run = answer(["bad"]);
  assert.equal(stepDone(run), true);
  assert.equal(stepCriterion(run), null);
  assert.equal(stepOutcome(run), "none");
});

test("단계 판정: 답하지 않은 단계는 기준이 아니다", () => {
  const open = answer(["ok"]);
  assert.equal(stepDone(open), false);
  assert.equal(stepIndex(open), 1);
  assert.equal(stepCriterion(open), null);
  assert.equal(stepOutcome(open), "open");
  assert.equal(stepOutcome(stepRun(3)), "open");
});

test("단계 판정: 표시할 수 없어 건너뛴 단계는 기준이 되지 않는다", () => {
  assert.equal(stepCriterion(answer(["skipped", "ok", "bad"])), 1);
  assert.equal(stepCriterion(answer(["skipped", "skipped", "ok"])), 2);
  assert.equal(stepOutcome(answer(["skipped", "bad"])), "none");
  assert.equal(stepOutcome(answer(["skipped", "skipped", "skipped"])), "undisplayable");
  assert.throws(() => stepAnswer(stepRun(2), "maybe"), /ok, bad or skipped/);
  assert.throws(() => stepRun(0));
});

test("GPU 단계: 설정의 값만 쓰고, 가장 좋은 조건부터 나열하며, 나머지 설정은 그 항목 첫 조건으로 고정한다", () => {
  const g = cfg.gpu;
  const fps = gpuSteps(cfg, "fps");
  assert.deepEqual(fps.map((l) => l.fps), [...g.fps].sort((a, b) => b - a));
  for (const l of fps) assert.deepEqual([l.latencyMs, l.pacing], [g.pairs.fps.lanes[0].latencyMs, g.pairs.fps.lanes[0].pacing]);
  const latency = gpuSteps(cfg, "latency");
  assert.deepEqual(latency.map((l) => l.latencyMs), [...g.latencyMs].sort((a, b) => a - b));
  for (const l of latency) assert.deepEqual([l.fps, l.pacing], [g.pairs.latency.lanes[0].fps, g.pairs.latency.lanes[0].pacing]);
  const pacing = gpuSteps(cfg, "pacing");
  assert.deepEqual(pacing.map((l) => l.pacing), ["steady", "irregular"]);
  for (const l of pacing) assert.deepEqual([l.fps, l.latencyMs], [g.pairs.pacing.lanes[0].fps, g.pairs.pacing.lanes[0].latencyMs]);
  for (const axis of ["fps", "latency", "pacing"]) assert.equal(gpuComparisonAxis(gpuSteps(cfg, axis)), axis);
  assert.throws(() => gpuSteps(cfg, "custom"), /axis/);
  // 설정을 바꾸면 단계도 따라 바뀐다(코드에 숫자를 적지 않았다).
  const other = structuredClone(doc);
  other.gpu.fps = [30, 60];
  assert.deepEqual(gpuSteps(loadServiceConfig(other), "fps").map((l) => l.fps), [60, 30]);
});

test("GPU 기준 기록: 단계 세 개짜리 compared를 저장·검증·복원하고, 예전 기록(두 개·custom·unknown)도 읽는다", () => {
  const steps = gpuSteps(cfg, "fps");
  assert.equal(steps.length, 3);
  assert.equal(validGpuCompared(steps), true);
  const stepRecord = { fps: { lane: steps[1], compared: steps } };
  assert.equal(validChoice("gpu", stepRecord), true);
  // 기준이 단계 목록에 없거나 항목이 맞지 않으면 받지 않는다.
  assert.equal(validChoice("gpu", { latency: { lane: steps[1], compared: steps } }), false);
  assert.equal(validChoice("gpu", { fps: { lane: { fps: 45, latencyMs: 60, pacing: "steady" }, compared: steps } }), false);

  const pair = cfg.gpu.pairs.latency.lanes;
  const custom = [{ fps: 60, latencyMs: 0, pacing: "steady" }, { fps: 30, latencyMs: 150, pacing: "steady" }];
  const old = {
    latency: { lane: pair[0], compared: pair },
    custom: { lane: custom[1], compared: custom },
    unknown: { lane: cfg.gpu.pairs.pacing.lanes[1] },
  };
  const stored = { ...stepRecord, ...old };
  assert.equal(validChoice("gpu", stored), true);
  const { state, issues } = decodeState(JSON.stringify({ service: { choices: { gpu: stored } } }), { service: {
    cpu: { complexity: "normal", multipliers: [1, 1.5, 2], runs: 0 },
    gpu: { lanes: cfg.gpu.pairs.fps.lanes, pair: "fps", view: "side" },
    memory: { workspace: { open: [], data: [], overrides: {} }, focusCap: null },
    storage: { lib: [], copy: "video", capacityGb: 512, extraCap: null },
    choices: {}, selectionProfile: { apps: [], filesGb: null, otherApp: "" }, mac: { picks: {} }, visited: [],
  }, specs: [], experienced: [], goals: {}, packSel: {}, conditions: {}, sessions: {}, frameConditions: [], frameView: "side", expert: false });
  assert.deepEqual(issues, []);
  assert.deepEqual(state.service.choices.gpu, stored);
  // 항목을 모르는 예전 단일 기록은 그대로 unknown으로 읽는다.
  assert.deepEqual(normalizeGpuChoices({ lane: steps[2] }), { unknown: { lane: steps[2] } });
});

test("CPU 단계: 설정의 배율만 쓰고 가장 빠른 조건부터 나열하며, 뒤로 갈수록 완료 시간이 길어진다", () => {
  const steps = cpuSteps(cfg);
  assert.deepEqual(steps, [...cfg.cpu.multipliers].sort((a, b) => b - a));
  assert.deepEqual([...steps].sort(), [...cfg.cpu.multipliers].sort());
  for (const { id } of cfg.cpu.complexity) {
    const seconds = new Map(cpuComparison(cfg, { complexity: id }).rows.map((r) => [r.multiplier, r.seconds]));
    for (let i = 1; i < steps.length; i++) assert.ok(seconds.get(steps[i]) > seconds.get(steps[i - 1]));
  }
  // 설정을 바꾸면 단계도 따라 바뀌고, 설정의 원래 순서는 건드리지 않는다.
  const other = structuredClone(doc);
  other.cpu.multipliers = [1, 2];
  const otherCfg = loadServiceConfig(other);
  assert.deepEqual(cpuSteps(otherCfg), [2, 1]);
  assert.deepEqual(otherCfg.cpu.multipliers, [1, 2]);
});

test("CPU 기준 기록: 단계로 정한 기준은 기존 choices.cpu 형식 그대로이고, 예전 기록(두 조건 비교)도 읽는다", () => {
  const steps = cpuSteps(cfg);
  // 2단계까지 괜찮음, 3단계 불편함 → 2단계가 기준.
  const run = answer(["ok", "ok", "bad"], steps.length);
  const record = { complexity: "normal", multiplier: steps[stepCriterion(run)], compared: [...cfg.cpu.multipliers] };
  assert.deepEqual(record, { complexity: "normal", multiplier: 1.5, compared: [1, 1.5, 2] });
  assert.equal(validChoice("cpu", record), true);
  const old = { complexity: "detailed", multiplier: 2, compared: [1, 2] };
  assert.equal(validChoice("cpu", old), true);
  assert.equal(validChoice("cpu", { ...record, multiplier: 3 }), false);
});
