// 상태 갱신 1회의 입력 지문 비용을 개선 전 코드와 개선 후 코드로, 같은 스크립트 · 같은 입력 · 같은 기계에서 번갈아 잰다.
//   git worktree add <폴더> 482e757
//   node tools/fingerprint-per-update-bench.mjs --before-root <폴더> [--reps 10] [--lanes 2] [--seconds 60]
//                                              [--json 결과.json] [--max-load 4] [--load-wait-s 180]
//                                              [--browser chromium] [--cpu-throttle 4]
//
// 왜 따로 만들었나: tools/input-fingerprint-bench.mjs는 "전체 계산 3회 연속"(개선 전 갱신당)과 "증분 1회"(개선 후 갱신당)를
// 같은 반복 안에서 고정된 순서로 재고, 개선 전 호출 방식은 개선 후 엔진의 inputFingerprint로 흉내 냈다. 이 도구는 단위를
// "화면 상태 갱신(getStats) 1번이 지문 계산에 쓰는 시간" 하나로 고정하고, 각 버전의 엔진 모듈과 각 버전의 getStats 호출 방식을 쓴다.
//   개선 전(482e757 web/components/frame-lanes.js:189, :197): inputFingerprint(log, now)를 맨 위 1번 + 레인마다 1번
//   개선 후(web/components/frame-lanes.js:88, :183):         시작할 때 만든 createInputFingerprinter(log)를 갱신마다 1번
// 화면 코드(DOM · Canvas)는 불러오지 않고, 위 줄의 지문 계산만 옮겨 실행한다. 그리기 · 통계 정렬 · 문구 갱신 시간은 들어가지 않는다.
//
// 세션: 60 Hz 화면 갱신마다 입력 1개를 기록하고, 개선 전후 화면과 같이 갱신 30회마다(rafCount % 30 === 10) 상태를 갱신한다.
// 입력 모양은 tools/input-fingerprint-bench.mjs와 같은 합성 "look" 입력이다(실제 손 입력이 아님).
// 순서: 반복마다 개선 전/후 순서를 바꾼다. Node는 실행마다 새 프로세스, 브라우저는 실행마다 새 컨텍스트에서 잰다.
// 부하: 실행 직전 1 · 5 · 15분 부하 평균을 기록하고, --max-load를 넘으면 15초씩 기다린다(최대 --load-wait-s초, 그래도 높으면 그대로 잰다).
// 두 버전의 지문은 갱신마다 같아야 한다(다르면 중단).
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg, release, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const HERE = fileURLToPath(new URL("..", import.meta.url));
const LANES = Number(arg("lanes", 2));
const SECONDS = Number(arg("seconds", 60));

/** 한 버전의 드래그 세션. 브라우저 페이지에서도 돌도록 바깥 변수를 쓰지 않는다. */
function session(mod, version, lanes, seconds, perf) {
  const look = (k) => ({ kind: "look", dyaw: 0.006 * ((k % 7) - 3), dmove: -0.02 * ((k % 5) - 2), t: k * 16.6667 });
  const log = mod.createInputLog();
  const at = version === "after" ? mod.createInputFingerprinter(log) : null; // 개선 후 frame-lanes.js:88
  const updates = [];
  let rafCount = 0;
  for (let k = 1; k <= seconds * 60; k++) {
    mod.logInput(log, look(k));
    rafCount += 1;
    if (rafCount % 30 !== 10) continue;
    const now = k * 16.6667 + 1;
    const t0 = perf.now();
    let top, laneValues;
    if (version === "before") {
      // 482e757 frame-lanes.js getStats: 맨 위 1번(:189) + 레인마다 1번(:197)
      top = mod.inputFingerprint(log, now);
      laneValues = Array.from({ length: lanes }, () => mod.inputFingerprint(log, now));
    } else {
      // 개선 후 frame-lanes.js getStats: 1번 계산(:183)해 맨 위와 모든 레인에 같은 값
      top = at(now);
      laneValues = Array.from({ length: lanes }, () => top);
    }
    const ms = perf.now() - t0;
    if (laneValues.some((v) => v !== top)) throw Error("lane fingerprint differs");
    updates.push({ events: log.events.length, ms, fp: top });
  }
  return updates;
}

const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/** 한 실행의 요약: 입력 수 구간별 갱신당 중앙값과 세션 합계. */
function summarizeRun(updates) {
  const windowMedian = (hi) => {
    const xs = updates.filter((u) => u.events <= hi).slice(-10).map((u) => u.ms); // 그 시점까지의 마지막 갱신 10번
    return xs.length ? median(xs) : null;
  };
  return {
    updates: updates.length,
    perUpdateMedianMs: { at600: windowMedian(600), at1800: windowMedian(1800), at3600: windowMedian(3600) },
    sessionTotalMs: updates.reduce((s, u) => s + u.ms, 0),
  };
}

// ---------------------------------------------------------------- 자식 프로세스(Node 한 실행)
if (process.argv.includes("--worker")) {
  const version = arg("worker", null);
  const root = arg("root", null);
  const mod = await import(pathToFileURL(join(root, "engine/experience.mjs")).href);
  const updates = session(mod, version, LANES, SECONDS, performance);
  process.stdout.write(JSON.stringify(updates));
  process.exit(0);
}

const BEFORE_ROOT = arg("before-root", null);
if (!BEFORE_ROOT) throw Error("--before-root <개선 전 코드 폴더>가 필요하다 (예: git worktree add ../simbly-before 482e757)");
const REPS = Number(arg("reps", 10));
const JSON_OUT = arg("json", null);
const MAX_LOAD = Number(arg("max-load", Infinity));
const LOAD_WAIT_S = Number(arg("load-wait-s", 180));
const BROWSER = arg("browser", null);
const CPU_THROTTLE = Number(arg("cpu-throttle", 1));
const roots = { before: resolve(BEFORE_ROOT), after: HERE };
const rev = (dir) => spawnSync("git", ["-C", dir, "rev-parse", "--short", "HEAD"]).stdout.toString().trim();

async function waitForLoad() {
  let waitedS = 0;
  while (loadavg()[0] > MAX_LOAD && waitedS < LOAD_WAIT_S) {
    await new Promise((r) => setTimeout(r, 15000));
    waitedS += 15;
  }
  return { waitedS, loadAverage3: loadavg().map((x) => round(x, 2)) };
}

let runOne, browser, servers = [], where;
if (BROWSER) {
  const engines = await import("playwright");
  const port = Number(process.env.SIMBLY_BENCH_PORT ?? 0);
  const before = await (await import(pathToFileURL(join(roots.before, "server.mjs")).href)).startServer(port);
  const after = await (await import("../server.mjs")).startServer(port ? port + 1 : 0);
  servers = [before, after];
  const base = { before: before.address().port, after: after.address().port };
  browser = await engines[BROWSER].launch();
  const throttled = CPU_THROTTLE > 1 && BROWSER === "chromium";
  where = `${BROWSER} ${browser.version()} headless · CPU 감속 ${throttled ? `${CPU_THROTTLE}배` : "없음"}`;
  runOne = async (version) => {
    // 측정 함수를 페이지에 넘기려고 이 측정 페이지에서만 CSP를 끈다(bypassCSP). 앱 코드와 설정은 바꾸지 않는다.
    const context = await browser.newContext({ bypassCSP: true });
    try {
      const page = await context.newPage();
      if (throttled) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE });
      await page.goto(`http://127.0.0.1:${base[version]}/web/`);
      await page.waitForLoadState("networkidle");
      return await page.evaluate(
        async ([src, version, lanes, seconds]) => {
          const mod = await import("/engine/experience.mjs");
          return (0, eval)(`(${src})`)(mod, version, lanes, seconds, performance);
        },
        [session.toString(), version, LANES, SECONDS],
      );
    } finally {
      await context.close();
    }
  };
} else {
  where = `Node ${process.version} (실행마다 새 프로세스)`;
  runOne = async (version) => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--worker", version, "--root", roots[version],
      "--lanes", String(LANES), "--seconds", String(SECONDS)], { maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) throw Error(r.stderr.toString());
    return JSON.parse(r.stdout.toString());
  };
}

const report = {
  at: new Date().toISOString(),
  where,
  definition: "화면 상태 갱신 1번(getStats)이 입력 지문 계산에 쓰는 시간. 개선 전: inputFingerprint × (1 + 레인 수), 개선 후: 증분 지문 1번",
  conditions: { lanes: LANES, seconds: SECONDS, refreshHz: 60, stateUpdateEvery: "갱신 30회(rafCount % 30 === 10)", repetitions: REPS,
    order: "반복마다 before/after 순서를 바꿈", input: "합성 look 입력, 갱신마다 1개",
    maxLoad: Number.isFinite(MAX_LOAD) ? `1분 부하 평균 ${MAX_LOAD} 초과 시 최대 ${LOAD_WAIT_S}초 대기` : "대기 없음" },
  targets: { before: `${rev(roots.before)} (--before-root 폴더, 경로는 기록하지 않음)`, after: `${rev(roots.after)} + 작업 트리` },
  machine: { cpu: cpus()[0]?.model, cores: cpus().length, memoryGb: round(totalmem() / 2 ** 30, 1), os: `${process.platform} ${release()}`,
    node: process.version, loadAverageAtStart: loadavg().map((x) => round(x, 2)) },
  runs: { before: [], after: [] },
};
try {
  for (let i = 0; i < REPS; i++) {
    const order = i % 2 ? ["after", "before"] : ["before", "after"];
    const fps = {};
    for (const version of order) {
      const loadBefore = await waitForLoad();
      const startedAt = new Date().toISOString();
      const updates = await runOne(version);
      fps[version] = updates.map((u) => u.fp).join();
      const s = summarizeRun(updates);
      report.runs[version].push({ rep: i + 1, startedAt, loadBefore, ...s, perUpdateMs: updates.map((u) => round(u.ms, 4)) });
      console.log(version, `#${i + 1}`, `load ${loadBefore.loadAverage3.join(" ")}`, JSON.stringify(s.perUpdateMedianMs), `합계 ${round(s.sessionTotalMs, 1)} ms`);
    }
    if (fps.before !== fps.after) throw Error(`반복 ${i + 1}: 두 버전의 지문이 다르다`);
  }
} finally {
  await browser?.close();
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
}
report.machine.loadAverageAtEnd = loadavg().map((x) => round(x, 2));
const spread = (xs) => ({ median: round(median(xs), 4), min: round(Math.min(...xs), 4), max: round(Math.max(...xs), 4) });
report.summary = Object.fromEntries(["before", "after"].map((v) => [v, {
  perUpdateAt600: spread(report.runs[v].map((r) => r.perUpdateMedianMs.at600)),
  perUpdateAt1800: spread(report.runs[v].map((r) => r.perUpdateMedianMs.at1800)),
  perUpdateAt3600: spread(report.runs[v].map((r) => r.perUpdateMedianMs.at3600)),
  sessionTotal: spread(report.runs[v].map((r) => r.sessionTotalMs)),
}]));
console.log(`${where} · 레인 ${LANES} · ${SECONDS}초 · 반복 ${REPS}회 · 끝날 때 부하 평균 ${report.machine.loadAverageAtEnd.join(" ")}`);
console.table(Object.fromEntries(["before", "after"].map((v) => [v, Object.fromEntries(Object.entries(report.summary[v]).map(([k, s]) => [k, `${s.median} (${s.min}~${s.max})`]))])));
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(report, null, 2) + "\n");
