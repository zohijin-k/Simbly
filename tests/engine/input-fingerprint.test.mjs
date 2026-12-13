// 증분 입력 지문(createInputFingerprinter)은 기존 inputFingerprint와 언제나 같은 값을 낸다.
// 화면(web/components/frame-lanes.js)은 상태 갱신마다 지문을 묻는다. 기존 함수는 매번 기록 전체를 다시 해시해
// 드래그가 길어질수록 느려졌고(docs/service/FRAME_PERFORMANCE.md), 증분 함수는 새로 들어온 입력만 해시한다.
import test from "node:test";
import assert from "node:assert/strict";
import { createInputLog, logInput, inputFingerprint, createInputFingerprinter } from "../../engine/experience.mjs";

/** 키 입력 · 드래그 · 수동 표시 · 모르는 종류를 섞은 기록. inputTs는 지문에서 빠진다. */
function sampleLog(n) {
  const log = createInputLog();
  for (let i = 0; i < n; i++) {
    const t = i * 16.6667 + (i % 4 === 0 ? 0 : 3.1);
    const kind = ["look", "axes", "manual", "look", "reset", "teleport"][i % 6];
    logInput(log, { kind, dyaw: 0.006 * ((i % 7) - 3), dmove: -0.02 * ((i % 5) - 2), forward: (i % 3) - 1, strafe: 0, turn: 1, t, inputTs: t - 2 });
  }
  return log;
}

test("입력 지문: 시간이 앞으로 가며 여러 번 물어도 매번 전체 계산과 같다", () => {
  const log = createInputLog();
  const at = createInputFingerprinter(log);
  assert.equal(at(0), inputFingerprint(log, 0), "빈 기록");
  const source = sampleLog(500).events;
  let now = 0;
  for (const e of source) {
    logInput(log, e);
    now = e.t + (e.t % 3);
    if (log.events.length % 7 === 0) assert.equal(at(now), inputFingerprint(log, now), `입력 ${log.events.length}개`);
  }
  assert.equal(at(), inputFingerprint(log));
  assert.equal(at(Infinity), inputFingerprint(log, Infinity));
});

test("입력 지문: 아직 오지 않은 입력이 있는 재생 기록에서도 같다", () => {
  const log = sampleLog(300);
  const at = createInputFingerprinter(log);
  for (const until of [-1, 0, 100, 1000.5, 2500, 4999, 1e9]) assert.equal(at(until), inputFingerprint(log, until), `until=${until}`);
});

test("입력 지문: 이전보다 이른 시각을 묻거나 기록이 줄어도 전체 계산으로 돌아가 같은 값을 낸다", () => {
  const log = sampleLog(200);
  const at = createInputFingerprinter(log);
  assert.equal(at(3000), inputFingerprint(log, 3000));
  assert.equal(at(1000), inputFingerprint(log, 1000), "되돌아간 시각");
  assert.equal(at(3000), inputFingerprint(log, 3000), "다시 앞으로");
  log.events.length = 10;
  assert.equal(at(), inputFingerprint(log), "줄어든 기록");
});
