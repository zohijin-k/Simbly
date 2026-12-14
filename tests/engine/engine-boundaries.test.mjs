// 극단적인 입력과 경계 조건: 0 · 음수 · NaN · Infinity · 매우 큰 값 · 빈 구성 · 알 수 없는 키 · 타입 불일치.
// 엔진은 잘못된 입력을 조용히 계산해 숫자처럼 보이는 값을 돌려주지 않고, 거부하거나 Unknown으로 돌려준다.
// 저장 기록(localStorage) 쪽 경계는 tests/engine/configuration.test.mjs의 "state: …" 테스트가 이미 다룬다.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../helpers.mjs";
import * as E from "../../engine/experience.mjs";
import { median, quantile } from "../../engine/core.mjs";
import { evidenced } from "../../engine/evidence.mjs";

const doc = JSON.parse(readFileSync(join(ROOT, "data/service/demo1.json"), "utf8"));
const cfg = E.loadServiceConfig(doc);
const withSection = (section, patch) => ({ ...doc, [section]: { ...doc[section], ...patch } });

// 숫자 자리에 올 수 있는 잘못된 값들.
const NOT_A_USABLE_NUMBER = [NaN, Infinity, -Infinity, -1, "2", null, undefined, {}, [], true];
const NOT_POSITIVE = [0, ...NOT_A_USABLE_NUMBER];
const show = (v) => (typeof v === "number" || v === undefined ? String(v) : JSON.stringify(v));
/** 화면에 숫자로 나갈 값은 유한한 수이거나, 값 없음(null)이어야 한다. */
const finiteOrNull = (v) => v === null || (typeof v === "number" && Number.isFinite(v));

// ------------------------------------------------------------------ 근거 값
test("근거 값: 유한하지 않은 수는 숫자로 내보내지 않고 Unknown(값 없음)이 된다", () => {
  for (const v of [NaN, Infinity, -Infinity, null, undefined]) {
    const out = evidenced(v, "Illustrative", ["ill.svc.cpu-throughput"]);
    assert.deepEqual([out.value, out.class], [null, "Unknown"], show(v));
  }
  assert.equal(evidenced(0, "Illustrative", ["x"]).value, 0, "0은 값이다");
  assert.throws(() => evidenced(1, "Illustrative", []), /requires evidence ids/);
  assert.throws(() => evidenced(1, "Guess", ["x"]), /invalid class/);
});

// ------------------------------------------------------------------ 설정 파일
test("설정: 빈 구성과 빠진 영역은 영역 이름과 함께 거부한다", () => {
  for (const empty of [null, undefined, {}, [], "", 0])
    assert.throws(() => E.loadServiceConfig(empty), /cpu section missing[\s\S]*storage section missing/, show(empty));
  for (const section of E.EXPERIENCES) {
    const { [section]: _dropped, ...rest } = doc;
    assert.throws(() => E.loadServiceConfig(rest), new RegExp(`${section} section missing`));
  }
});

test("설정: 빈 목록은 '모든 값이 올바름'으로 통과하지 않는다", () => {
  const cases = [
    ["cpu", { multipliers: [] }, /cpu\.multipliers/],
    ["cpu", { complexity: [] }, /cpu\.complexity/],
    ["gpu", { fps: [] }, /gpu\.fps/],
    ["gpu", { latencyMs: [] }, /gpu\.latencyMs/],
    ["memory", { capacities: [] }, /memory\.capacities/],
    ["storage", { capacitiesGb: [] }, /storage\.capacitiesGb/],
    ["storage", { speedsMBps: [] }, /storage\.speedsMBps/],
    ["storage", { files: [] }, /storage\.files/],
  ];
  for (const [section, patch, message] of cases)
    assert.throws(() => E.loadServiceConfig(withSection(section, patch)), message, JSON.stringify(patch));
});

test("설정: 0 · 음수 · NaN · Infinity · 문자열 숫자는 조건 값으로 받지 않는다", () => {
  for (const v of NOT_POSITIVE) {
    assert.throws(() => E.loadServiceConfig(withSection("cpu", { tiles: v })), /cpu\.tiles/, show(v));
    assert.throws(() => E.loadServiceConfig(withSection("cpu", { multipliers: [1, v] })), /cpu\.multipliers/, show(v));
    assert.throws(() => E.loadServiceConfig(withSection("gpu", { fps: [60, v] })), /gpu\.fps/, show(v));
    assert.throws(() => E.loadServiceConfig(withSection("memory", { capacities: [16, v] })), /memory\.capacities/, show(v));
    assert.throws(() => E.loadServiceConfig(withSection("storage", { capacitiesGb: [512, v] })), /storage\.capacitiesGb/, show(v));
    assert.throws(() => E.loadServiceConfig(withSection("storage", { speedsMBps: [500, v] })), /storage\.speedsMBps/, show(v));
  }
  // 0이 허용되는 값(추가 지연 · 기본 사용량 · 예약 공간)도 유한한 수여야 한다.
  for (const v of NOT_A_USABLE_NUMBER) {
    assert.throws(() => E.loadServiceConfig(withSection("gpu", { latencyMs: [0, v] })), /gpu\.latencyMs/, show(v));
    assert.throws(() => E.loadServiceConfig(withSection("memory", { systemGb: v })), /memory\.systemGb/, show(v));
    assert.throws(() => E.loadServiceConfig(withSection("storage", { systemReserveGb: v })), /storage\.systemReserveGb/, show(v));
    assert.throws(
      () => E.loadServiceConfig(withSection("memory", { programs: [{ id: "a", label: "a", gb: v }], data: [] })),
      /memory\.programs/, show(v));
  }
});

test("설정: 배율은 허용 범위 안에, 기본 보정 수준은 목록 안에 있어야 한다", () => {
  assert.throws(() => E.loadServiceConfig(withSection("cpu", { multipliers: [1, 10] })), /cpu\.multipliers/);
  assert.throws(() => E.loadServiceConfig(withSection("cpu", { defaultComplexity: "extreme" })), /cpu\.defaultComplexity/);
});

test("설정: 알 수 없는 키가 더 있어도 계산 결과는 그대로다", () => {
  const extra = E.loadServiceConfig({ ...doc, futureField: { a: 1 }, cpu: { ...doc.cpu, futureKnob: 99 } });
  assert.equal(E.cpuComparison(extra).fingerprint, E.cpuComparison(cfg).fingerprint);
  assert.deepEqual(E.memoryComparison(extra, { open: ["browser"], data: [] }), E.memoryComparison(cfg, { open: ["browser"], data: [] }));
});

// ------------------------------------------------------------------ CPU
test("CPU: 범위 밖 · 숫자가 아닌 배율과 모르는 보정 수준은 계산하지 않는다", () => {
  for (const m of [0, 0.49, 3.01, 1e308, ...NOT_A_USABLE_NUMBER])
    assert.throws(() => E.runCpuLane(cfg, { multiplier: m }), /multiplier must be within \[0\.5, 3\]/, show(m));
  assert.throws(() => E.runCpuLane(cfg, { multiplier: 1, complexity: "zzz" }), /unknown complexity/);
  assert.throws(() => E.cpuComparison(cfg, { multipliers: [] }), /at least two/);
  assert.throws(() => E.cpuComparison(cfg, { multipliers: [1] }), /at least two/);
});

test("CPU: 허용 범위의 양 끝에서도 완료 시간은 닫힌 식과 같다", () => {
  const { cores, speedPerCore } = cfg.cpu.baseline;
  for (const c of cfg.cpu.complexity)
    for (const m of [0.5, 3]) {
      const seconds = E.runCpuLane(cfg, { multiplier: m, complexity: c.id }).completion.value;
      const expected = (cfg.cpu.tiles * c.tileWork) / (cores * speedPerCore * m);
      assert.ok(Math.abs(seconds - expected) <= 1e-9 * expected, `${c.id} ×${m}: ${seconds} vs ${expected}`);
    }
});

test("CPU: 작업이 가상 시간 한도(3600초)를 넘으면 값을 만들지 않고 멈춘다", () => {
  const huge = E.loadServiceConfig(withSection("cpu", { tiles: 20000 }));
  assert.throws(() => E.runCpuLane(huge, { multiplier: 1 }), /horizon exceeded/);
});

test("CPU: 진행 상태는 시작 전 · 끝난 뒤의 어떤 시각에서도 조각 수가 맞는다", () => {
  const lane = E.runCpuLane(cfg, { multiplier: 1 });
  for (const t of [-Infinity, -1, 0, 1e-12, lane.timeline.end / 2, lane.timeline.end, lane.timeline.end + 1e9, Infinity]) {
    const life = E.lifecycleAt(lane.timeline, t);
    assert.equal(life.done + life.running + life.queued, cfg.cpu.tiles, `t=${t}`);
    assert.ok(life.progress >= 0 && life.progress <= 1, `t=${t} progress=${life.progress}`);
  }
  assert.equal(E.lifecycleAt(lane.timeline, lane.timeline.end).jobState, "completed");
  assert.equal(E.lifecycleAt(lane.timeline, -1).jobState, "waiting");
});

// ------------------------------------------------------------------ GPU · 프레임
test("GPU: 설정에 없는 값 · 타입이 다른 값 · 빈 조건은 거부한다", () => {
  const ok = { fps: 60, latencyMs: 0, pacing: "steady" };
  for (const v of [0, 59.999, 61, 1e308, ...NOT_A_USABLE_NUMBER]) {
    assert.throws(() => E.gpuCondition(cfg, { ...ok, fps: v }), /fps must be one of/, show(v));
    if (v !== 0) assert.throws(() => E.gpuCondition(cfg, { ...ok, latencyMs: v }), /latencyMs must be one of/, show(v));
  }
  for (const lane of [null, undefined, {}, [], "60"]) assert.throws(() => E.gpuCondition(cfg, lane), /fps must be one of/, show(lane));
  assert.throws(() => E.gpuSteps(cfg, "brightness"), /axis must be/);
  assert.throws(() => E.gpuComparison(cfg, [ok]), /at least two/);
});

test("GPU: 간격 설정 이름이 설정에 없으면 조건을 만들지 않는다 (객체의 내장 속성 이름 포함)", () => {
  const ok = { fps: 60, latencyMs: 0 };
  for (const pacing of ["", null, undefined, 0, "STEADY"])
    assert.throws(() => E.gpuCondition(cfg, { ...ok, pacing }), /pacing must be steady or irregular/, show(pacing));
  // "toString" 같은 내장 속성 이름은 설정 객체에서 함수 등을 꺼내 오지만, 그 값에는 jitter 등이 없어
  // 프레임 조건 검증(validateFrameCondition)에서 거부된다. 메시지는 다르지만 조건이 만들어지지는 않는다.
  for (const pacing of ["__proto__", "constructor", "toString", "hasOwnProperty"])
    assert.throws(() => E.gpuCondition(cfg, { ...ok, pacing }), /pacing must be steady or irregular|invalid frame condition/, show(pacing));
});

test("프레임 조건: 한계 밖의 값과 숫자가 아닌 값은 모두 거부하고, 한계 값 자체는 받는다", () => {
  const base = { targetFps: 60, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 };
  const LIMITS = { targetFps: [5, 240], jitter: [0, 0.9], spikeMs: [0, 500], spikeEverySec: [0, 60], latencyMs: [0, 500] };
  for (const [key, [lo, hi]] of Object.entries(LIMITS)) {
    for (const v of [lo, hi]) assert.equal(E.validateFrameCondition({ ...base, [key]: v })[key], v, `${key}=${v}`);
    for (const v of [lo - 0.001, hi + 0.001, ...NOT_A_USABLE_NUMBER])
      assert.throws(() => E.validateFrameCondition({ ...base, [key]: v }), new RegExp(`${key} must be within`), `${key}=${show(v)}`);
  }
  for (const empty of [undefined, null, {}]) assert.throws(() => E.validateFrameCondition(empty), /invalid frame condition/);
});

test("프레임 계획: 가장 극단적인 허용 조건에서도 프레임은 겹치지 않고 시간이 앞으로만 간다", () => {
  const extremes = [
    { targetFps: 240, jitter: 0.9, spikeMs: 500, spikeEverySec: 60, latencyMs: 500 },
    { targetFps: 5, jitter: 0.9, spikeMs: 500, spikeEverySec: 0.001, latencyMs: 0, pacing: 0.9 },
    { targetFps: 240, jitter: 0, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 },
  ];
  for (const condition of extremes) {
    const frames = E.createFramePlanner(condition, 7).planUntil(20000);
    assert.ok(frames.length > 10);
    frames.forEach((f, i) => {
      assert.ok(Number.isFinite(f.start) && Number.isFinite(f.end));
      assert.ok(f.end - f.start >= 1, "프레임 길이의 하한은 1 ms");
      if (i) assert.equal(f.start, frames[i - 1].end, "앞 프레임이 끝난 시각에 다음 프레임이 시작한다");
    });
  }
});

test("프레임 계획: 0 · 음수 · NaN 시각을 물으면 '완성된 프레임 없음'이다", () => {
  const planner = E.createFramePlanner({ targetFps: 60, jitter: 0, spikeMs: 0, spikeEverySec: 0, latencyMs: 0 });
  for (const t of [0, -5, -Infinity, NaN]) assert.equal(planner.latestCompleted(t), -1, `t=${t}`);
});

test("GPU 수치: 프레임이 부족한 짧은 구간에서는 숫자 대신 Unknown을 돌려준다", () => {
  const lane = { fps: 60, latencyMs: 0, pacing: "steady" };
  for (const horizonMs of [0, -1, NaN, 1, 30]) {
    const s = E.gpuLaneStats(cfg, lane, { horizonMs });
    for (const key of ["fps", "intervalMeanMs", "intervalSdMs", "intervalP95Ms", "intervalMaxMs", "inputToFrameMedianMs"])
      assert.deepEqual([s[key].value, s[key].class], [null, "Unknown"], `horizon=${horizonMs} ${key}`);
    assert.equal(s.longFrames, 0);
  }
  // 긴 구간에서도 값은 유한하다.
  const long = E.gpuLaneStats(cfg, lane, { horizonMs: 100000 });
  assert.ok(Math.abs(long.intervalMeanMs.value - 1000 / 60) < 0.05);
});

test("화면 갱신 추정: 표본이 없거나 쓸 수 없는 값뿐이면 추정하지 않는다", () => {
  assert.equal(E.estimateDisplay([]), null);
  assert.equal(E.estimateDisplay(Array(50).fill(NaN)), null);
  assert.equal(E.estimateDisplay(Array(50).fill(0)), null);
  assert.equal(E.estimateDisplay(Array(50).fill(1e9)), null);
  // 쓸 수 없는 값이 섞여 있어도 나머지로 추정하고, 결과는 2~200 ms 사이다.
  const mixed = E.estimateDisplay([...Array(20).fill(16.7), NaN, Infinity, -3, 0, 1e9]);
  assert.equal(mixed.samples, 20);
  assert.ok(Math.abs(mixed.hz - 59.88) < 0.01);
  assert.deepEqual(E.assessBrowser([], null), { degraded: false, slowFraction: 0 });
  assert.deepEqual(E.assessBrowser(Array(30).fill(16), 0), { degraded: false, slowFraction: 0 });
});

test("입력 기록: 시각이나 움직임 값이 유한한 수가 아니면 기록하지 않는다", () => {
  for (const t of [NaN, Infinity, -Infinity, "5", null, undefined]) {
    const log = E.createInputLog();
    assert.throws(() => E.logInput(log, { kind: "manual", t }), /input time must be a finite number/, show(t));
    assert.equal(log.events.length, 0);
  }
  const log = E.createInputLog();
  for (const v of [NaN, Infinity, -Infinity, "1", null, undefined]) {
    assert.throws(() => E.logInput(log, { kind: "look", dyaw: v, dmove: 0, t: 1 }), /dyaw must be a finite number/, show(v));
    assert.throws(() => E.logInput(log, { kind: "look", dyaw: 0, dmove: v, t: 1 }), /dmove must be a finite number/, show(v));
    assert.throws(() => E.logInput(log, { kind: "axes", forward: v, strafe: 0, turn: 0, t: 1 }), /forward must be a finite number/, show(v));
    assert.throws(() => E.logInput(log, { kind: "axes", forward: 0, strafe: 0, turn: v, t: 1 }), /turn must be a finite number/, show(v));
  }
  assert.equal(log.events.length, 0, "거부한 입력은 기록에 남지 않는다");
});

test("입력 기록: 시각이 되돌아간 입력은 직전 시각으로 맞추고, 그 뒤의 입력도 계속 적용된다", () => {
  const log = E.createInputLog();
  E.logInput(log, { kind: "axes", forward: 0, strafe: 0, turn: 1, t: 100 });
  const late = E.logInput(log, { kind: "axes", forward: 0, strafe: 0, turn: 0, t: 40 });
  assert.equal(late.t, 100);
  E.logInput(log, { kind: "look", dyaw: 0.5, dmove: 0, t: 200 });
  const cam = E.createIntegrator(log).advanceTo(400);
  assert.ok(Math.abs(cam.yaw - 0.5) < 1e-9, `yaw=${cam.yaw}`);
});

test("카메라: 매우 큰 조작 값에서도 장면 경계 안에 머물고, 시간을 되돌리면 거부한다", () => {
  const log = E.createInputLog();
  E.logInput(log, { kind: "axes", forward: 1e300, strafe: -1e300, turn: 0, t: 0 });
  E.logInput(log, { kind: "look", dyaw: 0, dmove: 1e308, t: 50 });
  const integ = E.createIntegrator(log);
  const cam = integ.advanceTo(2000);
  assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.z), JSON.stringify(cam));
  assert.ok(Math.hypot(cam.x, cam.z) <= 26 + 1e-9);
  assert.throws(() => integ.advanceTo(1000), /must not go backwards/);
  // 모르는 종류의 입력은 카메라를 움직이지 않는다.
  const other = E.createInputLog();
  E.logInput(other, { kind: "teleport", t: 5 });
  assert.deepEqual(E.createIntegrator(other).advanceTo(100), E.createIntegrator(E.createInputLog()).advanceTo(100));
});

// ------------------------------------------------------------------ 메모리
test("메모리: 사용량은 [0, 64]GB의 유한한 수만 받고, 경계 값은 받는다", () => {
  const ws = E.emptyWorkspace();
  for (const v of [0, 64, 0.01]) assert.equal(E.setDemand(cfg, ws, "browser", v).overrides.browser, v);
  for (const v of [-0.01, 64.01, 1e308, NaN, Infinity, -Infinity, "2", {}, [], true])
    assert.throws(() => E.setDemand(cfg, ws, "browser", v), /demand must be within \[0, 64\] GB/, show(v));
  for (const id of ["zzz", "__proto__", "constructor", ""]) assert.throws(() => E.setDemand(cfg, ws, id, 1), /unknown memory item/, id);
  // 저장된 작업 환경에 잘못된 값이 들어 있어도 합계를 만들지 않는다.
  for (const v of [NaN, "3", -1, Infinity])
    assert.throws(() => E.memoryDemand(cfg, { open: ["browser"], data: [], overrides: { browser: v } }), /demand must be within/, show(v));
});

test("메모리: 모르는 app · 모르는 데이터 · 프로그램 없이 열린 데이터는 이름을 밝혀 거부한다", () => {
  assert.throws(() => E.memoryDemand(cfg, { open: ["zzz"], data: [] }), /unknown program zzz/);
  assert.throws(() => E.memoryDemand(cfg, { open: ["browser"], data: ["zzz"] }), /unknown data zzz/);
  assert.throws(() => E.memoryDemand(cfg, { open: [], data: ["tabs10"] }), /tabs10 requires browser to be open/);
  assert.throws(() => E.addData(cfg, E.emptyWorkspace(), "zzz"), /unknown data zzz/);
});

test("메모리: 빈 작업 환경의 합계는 기본 사용량이고, 데이터를 1만 번 더해도 합계는 유한하다", () => {
  assert.equal(E.memoryDemand(cfg, E.emptyWorkspace()).total, cfg.memory.systemGb);
  assert.equal(E.memoryDemand(cfg, { open: [], data: [] }).total, cfg.memory.systemGb, "overrides가 없는 예전 기록");
  const many = E.memoryDemand(cfg, { open: ["browser"], data: Array(10000).fill("tabs10") });
  assert.equal(many.total, 4 + 3 + 1.5 * 10000);
  const row = E.memoryComparison(cfg, { open: ["browser"], data: Array(10000).fill("tabs10") }, [32]).rows[0];
  assert.deepEqual([row.fits, row.remainingGb.value, row.overGb.value], [false, 0, 15007 - 32]);
  assert.equal(row.overBehavior.class, "Unknown", "용량을 넘은 뒤의 동작은 예측하지 않는다");
});

test("메모리: 비교할 용량은 0보다 큰 유한한 수여야 한다", () => {
  const ws = { open: ["browser"], data: [] };
  for (const caps of [[], null]) assert.throws(() => E.memoryComparison(cfg, ws, caps), /at least one capacity/);
  for (const v of NOT_POSITIVE.filter((x) => x !== undefined))
    assert.throws(() => E.memoryComparison(cfg, ws, [16, v]), /capacity must be a positive number/, show(v));
  // 수요와 정확히 같은 용량은 '들어감'이고 남는 양은 0이다.
  const exact = E.memoryComparison(cfg, ws, [7]).rows[0];
  assert.deepEqual([exact.fits, exact.remainingGb.value, exact.overGb.value, exact.usedFraction], [true, 0, 0, 1]);
});

// ------------------------------------------------------------------ 저장 공간
test("저장 공간: 용량은 0보다 큰 유한한 수여야 한다", () => {
  for (const v of NOT_POSITIVE) {
    assert.throws(() => E.storageUsage(cfg, [], v), /capacity must be a positive number/, show(v));
    assert.throws(() => E.capacityUnits(cfg, v), /capacity must be a positive number/, show(v));
  }
  assert.throws(() => E.storageUsage(cfg, ["zzz"], 512), /unknown file zzz/);
  assert.throws(() => E.addFile(cfg, [], "zzz"), /unknown file zzz/);
});

test("저장 공간: 예약 공간과 같거나 그보다 작은 용량에는 파일이 하나도 들어가지 않는다", () => {
  const reserve = cfg.storage.systemReserveGb;
  const exact = E.storageUsage(cfg, ["photos"], reserve);
  assert.deepEqual([exact.stored, exact.refused, exact.freeGb.value], [[], ["photos"], 0]);
  // 알려진 한계: 예약 공간보다 작은 용량에서는 남는 공간이 음수로 계산된다(화면이 제공하는 용량에서는 생기지 않는다).
  const smaller = E.storageUsage(cfg, ["photos"], reserve - 10);
  assert.deepEqual([smaller.stored, smaller.full], [[], true]);
  assert.equal(smaller.freeGb.value, -10);
});

test("저장 공간: 딱 맞는 파일은 들어가고, 넘는 파일만 거부하며, 파일 10만 개도 끝까지 계산한다", () => {
  // 512GB − 예약 30GB = 482GB. 80GB 게임 6개(480GB)는 들어가고 7번째는 들어가지 않는다. 그 뒤의 작은 파일은 들어간다.
  const u = E.storageUsage(cfg, [...Array(7).fill("game"), "photos"], 512);
  assert.deepEqual([u.stored.length, u.refused, u.freeGb.value], [6, ["game", "photos"], 2]);
  const fit = E.storageUsage(cfg, [...Array(6).fill("game")], 510);
  assert.deepEqual([fit.stored.length, fit.freeGb.value, fit.full], [6, 0, false]);
  const many = E.storageUsage(cfg, Array(100000).fill("photos"), 2000);
  assert.deepEqual([many.stored.length, many.refused.length, many.freeGb.value], [394, 99606, 0]);
});

test("복사: 크기와 속도는 0보다 큰 유한한 수여야 한다 (문자열 · 불리언 · Infinity 거부)", () => {
  for (const v of NOT_POSITIVE) {
    assert.throws(() => E.copyJob(cfg, { sizeGb: v, speedMBps: 500 }), /sizeGb must be a positive number/, show(v));
    assert.throws(() => E.copyJob(cfg, { sizeGb: 5, speedMBps: v }), /speedMBps must be a positive number/, show(v));
  }
  assert.throws(() => E.copyComparison(cfg, { sizeGb: 5, speeds: [500] }), /at least two/);
  assert.throws(() => E.copyComparison(cfg, { sizeGb: 5, speeds: [] }), /at least two/);
});

test("복사: 계산한 시간이 유한하지 않으면 숫자 대신 Unknown을 돌려준다", () => {
  const job = E.copyJob(cfg, { sizeGb: 1e300, speedMBps: 1e-300 });
  assert.deepEqual([job.seconds.value, job.seconds.class], [null, "Unknown"]);
  const tiny = E.copyJob(cfg, { sizeGb: 1e-300, speedMBps: 1e300 });
  assert.equal(tiny.seconds.value, 0, "0초로 내려앉은 값은 유한한 수다");
});

test("복사 진행: 시작 전 · 끝난 뒤 · 한참 뒤의 시각에서도 0~1 사이다", () => {
  const job = E.copyJob(cfg, { sizeGb: 5, speedMBps: 500 });
  assert.deepEqual(E.copyProgress(job, -1), { state: "waiting", fraction: 0, copiedGb: 0 });
  assert.deepEqual(E.copyProgress(job, 0), { state: "copying", fraction: 0, copiedGb: 0 });
  assert.deepEqual(E.copyProgress(job, 10), { state: "done", fraction: 1, copiedGb: 5 });
  assert.deepEqual(E.copyProgress(job, Infinity), { state: "done", fraction: 1, copiedGb: 5 });
  const refused = E.copyJob(cfg, { sizeGb: 80, speedMBps: 500, capacityGb: 512, lib: Array(6).fill("game") });
  assert.equal(refused.refused, true);
  assert.equal(refused.seconds, null, "거부된 복사에는 시간이 없다");
  assert.deepEqual(E.copyProgress(refused, 5), { state: "refused", fraction: 0, copiedGb: 0 });
});

// ------------------------------------------------------------------ 단계 판정 · 요약
test("단계: 단계 수는 1 이상의 정수여야 하고, 정해지지 않은 답과 끝난 뒤의 답은 받지 않는다", () => {
  for (const n of [0, -1, 1.5, NaN, Infinity, "3", null, undefined]) assert.throws(() => E.stepRun(n), /at least one step/, show(n));
  for (const a of ["maybe", "", null, undefined, true, "OK"]) assert.throws(() => E.stepAnswer(E.stepRun(2), a), /answer must be/, show(a));
  assert.throws(() => E.stepAnswer(E.stepAnswer(E.stepRun(1), "ok"), "ok"), /already finished/);
  assert.throws(() => E.stepAnswer(E.stepAnswer(E.stepRun(3), "bad"), "ok"), /already finished/);
  // 단계가 하나뿐일 때의 세 결말.
  assert.equal(E.stepOutcome(E.stepAnswer(E.stepRun(1), "ok")), "criterion");
  assert.equal(E.stepOutcome(E.stepAnswer(E.stepRun(1), "bad")), "none");
  assert.equal(E.stepOutcome(E.stepAnswer(E.stepRun(1), "skipped")), "undisplayable");
});

test("요약: 빈 기록 · 모르는 키 · 비어 있는 항목에서는 문장을 만들지 않는다", () => {
  for (const choices of [undefined, {}, { zzz: 1 }, { cpu: null, gpu: null, memory: null, storage: null }, { memory: { capacityGb: 16 } }])
    assert.deepEqual(E.experienceSummary(cfg, choices).items, [], JSON.stringify(choices));
  // 고른 배율이 비교 목록에 없으면 그 항목은 건너뛴다.
  assert.deepEqual(E.experienceSummary(cfg, { cpu: { complexity: "normal", multiplier: 2, compared: [1, 1.5] } }).items, []);
});

test("요약: 설정 밖의 값이 담긴 기록은 숫자를 만들지 않고 거부한다", () => {
  assert.throws(() => E.experienceSummary(cfg, { cpu: { complexity: "normal", multiplier: 9, compared: [1, 9] } }), /multiplier must be within/);
  assert.throws(() => E.experienceSummary(cfg, { gpu: { fps: { lane: { fps: 999, latencyMs: 0, pacing: "steady" }, compared: [] } } }), /fps must be one of/);
  assert.throws(() => E.experienceSummary(cfg, { storage: { capacityGb: NaN } }), /capacity must be a positive number/);
  assert.throws(() => E.experienceSummary(cfg, { memory: { capacityGb: -8, workspace: { open: [], data: [] } } }), /capacity must be a positive number/);
});

test("요약: 화면에 나가는 모든 값은 유한한 수다", () => {
  const summary = E.experienceSummary(cfg, {
    cpu: { complexity: "detailed", multiplier: 1, compared: [1, 1.5, 2] },
    gpu: { fps: { lane: { fps: 30, latencyMs: 0, pacing: "steady" }, compared: E.gpuSteps(cfg, "fps") } },
    memory: { capacityGb: 16, workspace: { open: ["browser", "video", "vm"], data: ["clip4k"] } },
    storage: { capacityGb: 512, lib: Array(7).fill("game"), copy: { sizeGb: 80, speedMBps: 500, compared: [500, 3000] } },
  });
  assert.equal(summary.items.length, 4);
  for (const item of summary.items) {
    assert.ok(finiteOrNull(item.value), `${item.id}: ${item.value}`);
    assert.doesNotMatch(item.text, /NaN|Infinity|undefined|null/, item.text);
  }
});

// ------------------------------------------------------------------ 통계 도우미
test("통계: 빈 목록에서는 값이 없다(null)", () => {
  assert.equal(median([]), null);
  assert.equal(quantile([], 0.95), null);
  assert.equal(median([5]), 5);
  assert.equal(quantile([5], 0.95), 5);
  assert.equal(quantile([1, 2, 3, 4], 0), 1);
  assert.equal(quantile([1, 2, 3, 4], 1), 4);
});
