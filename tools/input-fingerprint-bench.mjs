// 입력 지문 계산 비용: 기록 전체를 매번 해시하는 inputFingerprint(개선 전 화면이 쓰던 방식)와
// 새 입력만 해시하는 createInputFingerprinter(개선 후)를 같은 프로세스에서 잰다.
//   node tools/input-fingerprint-bench.mjs [--reps 15] [--json 결과.json]
//                                          [--browser chromium|firefox|webkit] [--cpu-throttle 4]
// 화면은 상태 갱신(약 0.5초, 60 Hz에서 30회 갱신)마다 지문을 묻고, 개선 전에는 (레인 수 + 1)번 계산했다.
// 한 번 물을 때 새로 들어오는 입력은 드래그 중 약 30개(갱신마다 pointermove 1개)로 잡는다.
//
// 무엇을 재는가: 지문 함수 호출 시간만 잰다. 화면 갱신 전체(그리기 · 통계 정렬 · 문구 갱신)나 프레임 시간이 아니다.
// "전체 × 3"은 1회 중앙값에 3을 곱한 값(계산)이고, "전체 3회 연속"은 실제로 세 번 이어 부른 시간(측정)이다.
// 반복마다 새 기록을 만들므로 첫 반복은 JIT 준비가 덜 된 값일 수 있다(--json의 원값에서 확인할 수 있다).
// --browser: 같은 측정을 headless 브라우저 페이지 안에서 실행한다(로컬 서버, 포트는 SIMBLY_BENCH_PORT 또는 빈 포트).
// --cpu-throttle: Chromium만. DevTools의 CPU 감속(Emulation.setCPUThrottlingRate). 실제 저사양 기기의 측정이 아니다.
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";
import { loadavg } from "node:os";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const REPS = Number(arg("reps", 15));
const JSON_OUT = arg("json", null);
const BROWSER = arg("browser", null);
const CPU_THROTTLE = Number(arg("cpu-throttle", 1));
const SIZES = [600, 1800, 3600, 7200];

/** 측정 본체. Node와 브라우저 페이지에서 같은 코드가 돌도록 바깥 변수를 쓰지 않는다. */
function measure(mod, reps, sizes, perf) {
  const { createInputLog, logInput, inputFingerprint, createInputFingerprinter } = mod;
  const NEW_PER_REFRESH = 30;
  const look = (k) => ({ kind: "look", dyaw: 0.006 * ((k % 7) - 3), dmove: -0.02 * ((k % 5) - 2), t: k * 16.6667 });
  const out = [];
  for (const events of sizes) {
    const full = [], incremental = [], full3 = [];
    for (let r = 0; r < reps; r++) {
      const log = createInputLog();
      for (let k = 0; k < events - NEW_PER_REFRESH; k++) logInput(log, look(k));
      const at = createInputFingerprinter(log);
      at();
      for (let k = events - NEW_PER_REFRESH; k < events; k++) logInput(log, look(k));
      let t0 = perf.now();
      const a = at();
      incremental.push(perf.now() - t0);
      t0 = perf.now();
      const b = inputFingerprint(log);
      full.push(perf.now() - t0);
      if (a !== b) throw Error("fingerprints differ");
      // 개선 전 getStats: 맨 위 1번 + 레인(2개)마다 1번, 같은 기록 · 같은 시각.
      t0 = perf.now();
      for (let i = 0; i < 3; i++) inputFingerprint(log, Infinity);
      full3.push(perf.now() - t0);
    }
    out.push({ events, full, incremental, full3 });
  }
  return out;
}

const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const range = (xs) => `${Math.min(...xs).toFixed(3)}~${Math.max(...xs).toFixed(3)}`;

let raw, where;
if (BROWSER) {
  const { chromium, firefox, webkit } = await import("playwright");
  const { startServer } = await import("../server.mjs");
  const server = await startServer(Number(process.env.SIMBLY_BENCH_PORT ?? 0));
  const browser = await { chromium, firefox, webkit }[BROWSER].launch();
  try {
    // 측정 함수를 페이지에 넘기려고 이 측정 페이지에서만 CSP를 끈다(bypassCSP). 앱 코드와 설정은 바꾸지 않는다.
    const page = await (await browser.newContext({ bypassCSP: true })).newPage();
    const throttled = CPU_THROTTLE > 1 && BROWSER === "chromium";
    if (throttled) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE });
    await page.goto(`http://127.0.0.1:${server.address().port}/web/`);
    raw = await page.evaluate(
      async ([src, reps, sizes]) => {
        const mod = await import("/engine/experience.mjs");
        return (0, eval)(`(${src})`)(mod, reps, sizes, performance);
      },
      [measure.toString(), REPS, SIZES],
    );
    where = `${BROWSER} ${browser.version()} headless · CPU 감속 ${throttled ? `${CPU_THROTTLE}배` : "없음"}`;
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
} else {
  raw = measure(await import("../engine/experience.mjs"), REPS, SIZES, performance);
  where = `Node ${process.version}`;
}

const rows = raw.map(({ events, full, incremental, full3 }) => ({
  "입력 수": events,
  "드래그 길이(60 Hz)": `${Math.round(events / 60)}초`,
  "전체 계산 ms(중앙값)": +median(full).toFixed(3),
  "전체 × 3 (레인 2개, 개선 전 갱신당)": +(median(full) * 3).toFixed(2),
  "증분 ms(중앙값, 개선 후 갱신당)": +median(incremental).toFixed(3),
  "전체 범위": range(full),
  "전체 3회 연속 ms(중앙값, 측정)": +median(full3).toFixed(2),
  "3회 연속 범위": range(full3),
  "증분 범위": range(incremental),
}));
const load = loadavg().map((x) => x.toFixed(2)).join(" ");
console.log(`${where} · 반복 ${REPS}회 · 중앙값 · 끝날 때 부하 평균 ${load}`);
console.table(rows);
if (JSON_OUT)
  writeFileSync(JSON_OUT, JSON.stringify({ at: new Date().toISOString(), where, reps: REPS, loadAverageAtEnd: loadavg(), raw }, null, 2) + "\n");
