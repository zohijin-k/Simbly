// 재현성: 같은 입력이면 반복 · 호출 순서 · 객체 키 순서 · 별도 프로세스와 상관없이 결과가 바이트 단위로 같다.
// 이미 있는 검사(근거만): frame-engine.test.mjs "frame plan is a pure function of (condition, seed)",
// "deterministic replay … (3 repetitions)", service.test.mjs "CPU: … results are deterministic",
// "GPU: … replay is deterministic". 이 파일은 그 밖의 비결정 요인(호출 순서, 지연 생성, 키 순서,
// 합산 순서, 프로세스 상태)을 다룬다. 브라우저 엔진 사이의 비교는 tests/e2e/engine-reproducibility.spec.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT } from "../helpers.mjs";
import * as E from "../../engine/experience.mjs";
import { fingerprint } from "../../engine/core.mjs";
import { REFERENCE_INPUTS, referenceDigest } from "./reproducibility-fixture.mjs";

const doc = JSON.parse(readFileSync(join(ROOT, "data/service/demo1.json"), "utf8"));
const cfg = E.loadServiceConfig(doc);

test("같은 입력을 20번 계산해도 네 체험의 결과 JSON은 바이트 단위로 같다", () => {
  const first = JSON.stringify(referenceDigest(E, cfg, fingerprint));
  for (let i = 0; i < 19; i++) assert.equal(JSON.stringify(referenceDigest(E, cfg, fingerprint)), first, `반복 ${i + 2}`);
});

test("체험을 계산하는 순서를 바꿔도 결과는 같다 (모듈 안에 남는 상태가 없다)", () => {
  const parts = {
    cpu: () => JSON.stringify(E.cpuComparison(cfg, { complexity: "detailed" }).rows),
    gpu: () => JSON.stringify(E.gpuComparison(cfg, E.gpuSteps(cfg, "pacing")).rows.map((r) => [r.intervalMeanMs, r.intervalP95Ms, r.inputToFrameMedianMs])),
    memory: () => JSON.stringify(E.memoryComparison(cfg, REFERENCE_INPUTS.workspace)),
    storage: () => JSON.stringify(E.copyComparison(cfg, { sizeGb: 45, capacityGb: 512, lib: REFERENCE_INPUTS.lib })),
  };
  const keys = Object.keys(parts);
  const once = Object.fromEntries(keys.map((k) => [k, parts[k]()]));
  for (const order of [[...keys].reverse(), ["gpu", "storage", "cpu", "memory"], ["memory", "cpu", "memory", "gpu", "storage", "gpu"]])
    for (const k of order) assert.equal(parts[k](), once[k], `${order.join("→")}: ${k}`);
});

test("설정 파일의 키 순서가 달라도 결과는 같다", () => {
  /** @param {unknown} v @returns {unknown} */
  const reverseKeys = (v) =>
    Array.isArray(v) ? v.map(reverseKeys)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reverseKeys(x)]))
        : v;
  const shuffled = E.loadServiceConfig(/** @type {any} */ (reverseKeys(doc)));
  assert.deepEqual(Object.keys(shuffled.cpu).reverse().slice(0, 2), Object.keys(doc.cpu).slice(0, 2), "키 순서가 실제로 바뀌었다");
  assert.equal(JSON.stringify(referenceDigest(E, shuffled, fingerprint)), JSON.stringify(referenceDigest(E, cfg, fingerprint)));
});

test("메모리 합계는 app · 데이터를 연 순서와 무관하다 (512개 조합 × 3가지 순서, 부동소수 합산 순서 포함)", () => {
  const programs = cfg.memory.programs.map((p) => p.id);
  for (let mask = 0; mask < 1 << programs.length; mask++) {
    const open = programs.filter((_, i) => mask & (1 << i));
    const data = cfg.memory.data.filter((d) => open.includes(d.program)).flatMap((d) => [d.id, d.id]);
    const totals = [
      [open, data],
      [[...open].reverse(), [...data].reverse()],
      [[...open.slice(1), ...open.slice(0, 1)], [...data.slice(1), ...data.slice(0, 1)]],
    ].map(([o, d]) => E.memoryDemand(cfg, { open: o, data: d, overrides: {} }).total);
    assert.equal(new Set(totals).size, 1, `${open.join(",")}: ${totals.join(" / ")}`);
  }
});

test("프레임 계획은 지연 생성이라 묻는 순서가 달라도 같은 프레임을 만든다", () => {
  const condition = { targetFps: 45, jitter: 0.35, spikeMs: 60, spikeEverySec: 1.2, latencyMs: 0 };
  const straight = E.createFramePlanner(condition, 11).planUntil(20000).map((f) => [f.start, f.end, f.spike]);
  const jumpy = E.createFramePlanner(condition, 11);
  for (const t of [15000, 3, 7000, 19999, 0, 12000]) jumpy.latestCompleted(t);
  jumpy.frame(5);
  assert.deepEqual(jumpy.planUntil(20000).map((f) => [f.start, f.end, f.spike]), straight);
});

test("같은 조건의 두 레인은 생성 순서와 무관하게 같은 프레임 계획을 가진다 (레인 사이에 난수 상태를 나누지 않음)", () => {
  const a = { targetFps: 60, jitter: 0.35, spikeMs: 60, spikeEverySec: 1.2, latencyMs: 0 };
  const b = { targetFps: 30, jitter: 0.03, spikeMs: 0, spikeEverySec: 0, latencyMs: 150 };
  const alone = E.createFramePlanner(a, 1).planUntil(5000).map((f) => f.end);
  const pa = E.createFramePlanner(a, 1), pb = E.createFramePlanner(b, 1);
  pb.planUntil(9000); // 다른 레인을 먼저 많이 진행시켜도
  assert.deepEqual(pa.planUntil(5000).map((f) => f.end), alone);
});

test("카메라는 잘게 나눠 진행하든 한 번에 진행하든 같은 상태가 된다 (고정 간격 적분)", () => {
  const log = E.createInputLog();
  REFERENCE_INPUTS.events.forEach((e) => E.logInput(log, e));
  const once = E.createIntegrator(log, 60).advanceTo(6000);
  const stepped = E.createIntegrator(log, 60);
  let last;
  for (let t = 0; t <= 6000; t += 7.3) last = stepped.advanceTo(t);
  last = stepped.advanceTo(6000);
  assert.deepEqual(last, once);
});

test("별도 Node 프로세스에서 계산해도 같은 결과다 (실행 사이에 남는 상태 · 시계 · 난수 없음)", () => {
  const script = `
    import { readFileSync } from "node:fs";
    import * as E from "./engine/experience.mjs";
    import { fingerprint } from "./engine/core.mjs";
    import { referenceDigest } from "./tests/engine/reproducibility-fixture.mjs";
    const cfg = E.loadServiceConfig(JSON.parse(readFileSync("data/service/demo1.json", "utf8")));
    process.stdout.write(JSON.stringify(referenceDigest(E, cfg, fingerprint)));`;
  const child = execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: ROOT, encoding: "utf8" });
  assert.equal(child, JSON.stringify(referenceDigest(E, cfg, fingerprint)));
});

test("고정 값: 브라우저 엔진과 무관하게 같아야 하는 결과의 지문", () => {
  // 사칙연산 · Math.imul · 정렬만 쓰는 결과다. 2026-12-13에 Node 26 · Chromium · Firefox · WebKit에서 같은 값이었다.
  // 엔진 계산을 의도적으로 바꾸면 이 값도 바뀐다. 그때는 바뀐 이유를 커밋에 적고 값을 고친다.
  const d = referenceDigest(E, cfg, fingerprint);
  assert.equal(d.cpu, "2152a9f4e0c3d30f");
  assert.equal(d.inputFingerprint, "474a5251d3e89121");
  assert.equal(d.framePlan, "2ee8b5d4dfd35cf2");
  assert.equal(fingerprint(d), "79c57e97e8d3cbb7");
});
