// 입력 지문 계산 비용: 기록 전체를 매번 해시하는 inputFingerprint(개선 전 화면이 쓰던 방식)와
// 새 입력만 해시하는 createInputFingerprinter(개선 후)를 같은 Node 프로세스에서 잰다.
//   node tools/input-fingerprint-bench.mjs [--reps 15]
// 화면은 상태 갱신(약 0.5초, 60 Hz에서 30회 갱신)마다 지문을 묻고, 개선 전에는 (레인 수 + 1)번 계산했다.
// 한 번 물을 때 새로 들어오는 입력은 드래그 중 약 30개(갱신마다 pointermove 1개)로 잡는다.
import { performance } from "node:perf_hooks";
import { createInputLog, logInput, inputFingerprint, createInputFingerprinter } from "../engine/experience.mjs";

const i = process.argv.indexOf("--reps");
const REPS = i > 0 ? Number(process.argv[i + 1]) : 15;
const NEW_PER_REFRESH = 30;
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const look = (k) => ({ kind: "look", dyaw: 0.006 * ((k % 7) - 3), dmove: -0.02 * ((k % 5) - 2), t: k * 16.6667 });

const rows = [];
for (const events of [600, 1800, 3600, 7200]) {
  const full = [], incremental = [];
  for (let r = 0; r < REPS; r++) {
    const log = createInputLog();
    for (let k = 0; k < events - NEW_PER_REFRESH; k++) logInput(log, look(k));
    const at = createInputFingerprinter(log);
    at();
    for (let k = events - NEW_PER_REFRESH; k < events; k++) logInput(log, look(k));
    let t0 = performance.now();
    const a = at();
    incremental.push(performance.now() - t0);
    t0 = performance.now();
    const b = inputFingerprint(log);
    full.push(performance.now() - t0);
    if (a !== b) throw Error("fingerprints differ");
  }
  rows.push({
    "입력 수": events,
    "드래그 길이(60 Hz)": `${Math.round(events / 60)}초`,
    "전체 계산 ms(중앙값)": +median(full).toFixed(3),
    "전체 × 3 (레인 2개, 개선 전 갱신당)": +(median(full) * 3).toFixed(2),
    "증분 ms(중앙값, 개선 후 갱신당)": +median(incremental).toFixed(3),
  });
}
console.log(`Node ${process.version} · 반복 ${REPS}회 · 중앙값`);
console.table(rows);
