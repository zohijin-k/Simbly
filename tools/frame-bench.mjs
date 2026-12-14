// 화면 갱신(requestAnimationFrame) 간격과 긴 작업을 실제 브라우저에서 잰다.
//   node tools/frame-bench.mjs [--ref <git 커밋>] [--out 결과.json] [--browsers chromium,firefox,webkit]
//                              [--reps 5] [--drag-ms 60000] [--scenarios drag,idle,cpu,routes]
//                              [--device "iPhone 13"] [--cpu-throttle 4]
//                              [--before-root <폴더>] [--max-load 4] [--load-wait-s 180]
// --cpu-throttle: Chromium만. DevTools의 CPU 감속(Emulation.setCPUThrottlingRate)으로 느린 기기를 흉내 낸다.
//                 실제 저사양 기기의 측정이 아니다. 다른 브라우저에서는 무시하고 결과에 적용 여부를 남긴다.
// --ref를 주면 그 커밋을 임시 폴더에 풀어 따로 서버를 띄우고, 반복마다 순서를 바꿔 가며 작업 트리와 번갈아 잰다
// (tools/home-load.mjs와 같은 방식). 서버는 운영체제가 고른 빈 포트(또는 SIMBLY_BENCH_PORT, +1)를 쓴다.
// --before-root: 개선 전 코드를 이미 풀어 둔 폴더(예: `git worktree add <폴더> 482e757`)를 그대로 띄운다. --ref 대신 쓴다.
// --max-load: 실행마다 시작 직전 1분 부하 평균이 이 값을 넘으면 15초씩 기다린다(최대 --load-wait-s초).
//             그래도 높으면 그대로 재고, 실행 기록에 기다린 시간과 부하 평균(1·5·15분)을 남긴다. 측정 방식은 바꾸지 않는다.
//
// 조건: headless 브라우저, 1280×720(--device를 주면 Playwright 기기 에뮬레이션의 화면 크기·배율·터치·UA),
// 이 스크립트가 만든 입력(갱신마다 pointermove 1개). 실제 모니터·실제 손 입력·실제 기기의 값이 아니다.
// 에뮬레이션은 이 컴퓨터의 CPU·GPU로 실행되므로 그 기기의 성능을 대신하지 않는다. 같은 기계에서 두 버전을 비교하는 용도다.
import { chromium, firefox, webkit, devices } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir, loadavg, release, totalmem } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { startServer } from "../server.mjs";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const REF = arg("ref", null);
const BEFORE_ROOT = arg("before-root", null);
const MAX_LOAD = Number(arg("max-load", Infinity));
const LOAD_WAIT_S = Number(arg("load-wait-s", 180));
const OUT = arg("out", null);
const REPS = Number(arg("reps", 5));
const DRAG_MS = Number(arg("drag-ms", 60000));
const BROWSERS = arg("browsers", "chromium,firefox,webkit").split(",");
const SCENARIOS = arg("scenarios", "drag,idle,cpu,routes").split(",");
const PORT = Number(process.env.SIMBLY_BENCH_PORT ?? 0);
const ENGINES = { chromium, firefox, webkit };
const DEVICE = arg("device", null);
const CPU_THROTTLE = Number(arg("cpu-throttle", 1));
if (DEVICE && !devices[DEVICE]) throw Error(`알 수 없는 기기 이름: ${DEVICE}`);
const VIEWPORT = DEVICE ? devices[DEVICE].viewport : { width: 1280, height: 720 };
/** Firefox는 isMobile을 지원하지 않아 기기 설정에서 그 항목을 뺀다. */
const contextOptions = (name) => {
  if (!DEVICE) return { viewport: VIEWPORT };
  const { defaultBrowserType: _type, ...device } = devices[DEVICE];
  if (name === "firefox") delete device.isMobile;
  return device;
};

export const quantile = (xs, q) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
};
const round = (x, d = 2) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);

/** 갱신 시각 목록 → 간격 통계. slow: 중앙값의 1.5배를 넘은 간격(갱신을 한 번 이상 놓침). */
export function intervalStats(stamps) {
  const deltas = stamps.slice(1).map((t, i) => t - stamps[i]);
  if (!deltas.length) return null;
  const median = quantile(deltas, 0.5);
  const slow = deltas.filter((d) => d > median * 1.5);
  return {
    frames: deltas.length,
    medianMs: round(median),
    p95Ms: round(quantile(deltas, 0.95)),
    p99Ms: round(quantile(deltas, 0.99)),
    maxMs: round(Math.max(...deltas)),
    slowFrames: slow.length,
    slowFraction: round(slow.length / deltas.length, 4),
    // 놓친 갱신 수의 추정: 긴 간격이 중앙값 몇 개 분량이었는지.
    missedRefreshes: slow.reduce((n, d) => n + Math.max(0, Math.round(d / median) - 1), 0),
  };
}
const within = (stamps, from, to) => stamps.filter((t) => t - stamps[0] >= from && t - stamps[0] < to);

// ---------------------------------------------------------------- 페이지 안에서 도는 기록기
const recorder = () => {
  const stamps = [];
  const longTasks = [];
  let on = false;
  const tick = (ts) => {
    if (!on) return;
    stamps.push(ts);
    requestAnimationFrame(tick);
  };
  let observer = null;
  try {
    // Long Tasks API: Chromium 계열만 지원한다. 다른 브라우저에서는 null로 남는다.
    if (PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (on) longTasks.push({ start: e.startTime, duration: e.duration });
      });
      observer.observe({ entryTypes: ["longtask"] });
    }
  } catch {
    observer = null;
  }
  window.__bench = {
    start() {
      stamps.length = 0;
      longTasks.length = 0;
      on = true;
      requestAnimationFrame(tick);
    },
    stop() {
      on = false;
      return { stamps: stamps.slice(), longTasks: observer ? longTasks.slice() : null };
    },
    /** 갱신마다 pointermove 하나: 왼쪽·오른쪽으로 번갈아 3px씩, 1초마다 방향을 바꾼다. */
    drag(ms, x0, y0) {
      return new Promise((resolve) => {
        let x = x0, n = 0, sent = 0;
        const begin = performance.now();
        const step = () => {
          if (performance.now() - begin >= ms) return resolve(sent);
          x += Math.floor(n / 60) % 2 ? -3 : 3;
          n += 1;
          window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y0, bubbles: true }));
          sent += 1;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    },
  };
};

async function openPage(browser, base, hash) {
  const context = await browser.newContext({ ...contextOptions(browser.browserType().name()), reducedMotion: "no-preference" });
  const page = await context.newPage();
  if (CPU_THROTTLE > 1 && browser.browserType().name() === "chromium")
    await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: CPU_THROTTLE });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(recorder);
  await page.goto(`${base}/web/${hash}`);
  await page.locator("html[data-ready=true]").waitFor();
  return { context, page, errors };
}
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

// ---------------------------------------------------------------- 시나리오
/** GPU 직접 비교(장면 2개 나란히)를 dragMs 동안 계속 끈다. 입력 기록이 길어질수록 느려지는지 본다. */
async function scenarioDrag(browser, base) {
  const { context, page, errors } = await openPage(browser, base, "#/studio/gpu");
  try {
    await page.getByRole("radio", { name: "직접 비교", exact: true }).click();
    const canvas = page.locator('[data-stage="gpu"] canvas.scene');
    await canvas.nth(1).waitFor();
    const box = await canvas.first().boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.evaluate(() => window.__bench.start());
    const sent = await page.evaluate(([ms, x0, y0]) => window.__bench.drag(ms, x0, y0), [DRAG_MS, x, y]);
    const { stamps, longTasks } = await page.evaluate(() => window.__bench.stop());
    await page.mouse.up();
    const total = stamps.at(-1) - stamps[0];
    const lastStart = Math.max(0, total - 10000);
    return {
      inputEvents: sent,
      whole: intervalStats(stamps),
      first10s: intervalStats(within(stamps, 0, 10000)),
      last10s: intervalStats(within(stamps, lastStart, Infinity)),
      longTasks: longTasks && {
        count: longTasks.length,
        totalMs: round(longTasks.reduce((a, t) => a + t.duration, 0)),
        maxMs: round(Math.max(0, ...longTasks.map((t) => t.duration))),
        inLast10s: longTasks.filter((t) => t.start - stamps[0] >= lastStart).length,
      },
      errors,
    };
  } finally {
    await context.close();
  }
}

/** GPU 단계로 찾기(장면 1개)를 조작 없이 10초 둔다: 평소 상태의 여유. */
async function scenarioIdle(browser, base) {
  const { context, page, errors } = await openPage(browser, base, "#/studio/gpu");
  try {
    await page.locator('[data-stage="gpu"] canvas.scene').first().waitFor();
    await page.evaluate(() => window.__bench.start());
    await page.waitForTimeout(10000);
    const { stamps, longTasks } = await page.evaluate(() => window.__bench.stop());
    return { whole: intervalStats(stamps), longTasks: longTasks && { count: longTasks.length }, errors };
  } finally {
    await context.close();
  }
}

/** CPU 직접 비교(세 조건)를 끝까지 내보낸다: 코어별 진행 그림을 갱신마다 다시 그린다. */
async function scenarioCpu(browser, base) {
  const { context, page, errors } = await openPage(browser, base, "#/studio/cpu");
  try {
    await page.getByRole("radio", { name: "직접 비교", exact: true }).click();
    await page.locator('[data-stage="cpu"] .rlane').nth(2).waitFor();
    await page.evaluate(() => window.__bench.start());
    await page.locator('[data-action="run"]').click();
    await page.locator("[data-cpu-completion]:not(:empty)").waitFor({ timeout: 60000 });
    const { stamps, longTasks } = await page.evaluate(() => window.__bench.stop());
    return { whole: intervalStats(stamps), longTasks: longTasks && { count: longTasks.length }, errors };
  } finally {
    await context.close();
  }
}

/** 화면 전환: 주소를 바꾼 때부터 새 화면이 붙고 갱신 2번이 지날 때까지. 처음(모듈을 받음)과 두 번째를 나눠 잰다. */
async function scenarioRoutes(browser, base) {
  const { context, page, errors } = await openPage(browser, base, "#/studio/memory");
  try {
    const hop = (hash) =>
      page.evaluate(
        (next) =>
          new Promise((resolve) => {
            const app = document.querySelector("main#app");
            const t0 = performance.now();
            const observer = new MutationObserver(() => {
              observer.disconnect();
              requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - t0)));
            });
            observer.observe(app, { childList: true });
            location.hash = next;
          }),
        hash,
      );
    const routes = ["#/studio/cpu", "#/studio/gpu", "#/studio/storage", "#/my-specs", "#/studio/memory"];
    const out = { first: {}, second: {} };
    for (const pass of ["first", "second"])
      for (const r of routes) {
        out[pass][r] = round(await hop(r));
        await settle(page);
      }
    return { ...out, errors };
  } finally {
    await context.close();
  }
}

/** 반복 결과의 중앙값과 범위(최소~최대). 시나리오마다 대표 지표 하나씩. */
export function summarize(report) {
  const rows = [];
  const spread = (xs) => {
    const v = xs.filter((x) => typeof x === "number");
    return v.length ? { median: round(quantile(v, 0.5), 4), min: round(Math.min(...v), 4), max: round(Math.max(...v), 4), n: v.length } : null;
  };
  for (const [browser, b] of Object.entries(report.browsers))
    for (const [scenario, runs] of Object.entries(b.scenarios))
      for (const [target, list] of Object.entries(runs)) {
        const pick = {
          drag: [["last10s.slowFraction", (r) => r.last10s?.slowFraction], ["last10s.p99Ms", (r) => r.last10s?.p99Ms],
            ["first10s.slowFraction", (r) => r.first10s?.slowFraction], ["whole.maxMs", (r) => r.whole?.maxMs], ["longTasks.count", (r) => r.longTasks?.count]],
          idle: [["whole.slowFraction", (r) => r.whole?.slowFraction], ["whole.p99Ms", (r) => r.whole?.p99Ms]],
          cpu: [["whole.slowFraction", (r) => r.whole?.slowFraction], ["whole.p99Ms", (r) => r.whole?.p99Ms]],
          routes: Object.keys(list[0]?.second ?? {}).map((route) => [`second ${route} ms`, (r) => r.second?.[route]]),
        }[scenario] ?? [];
        for (const [metric, get] of pick) rows.push({ browser, scenario, target, metric, ...spread(list.map(get)) });
      }
  return rows;
}

const RUNNERS = { drag: scenarioDrag, idle: scenarioIdle, cpu: scenarioCpu, routes: scenarioRoutes };

/** 부하 평균이 높으면 잠시 기다린다. 기다린 시간과 시작 직전 부하 평균(1·5·15분)을 돌려준다. */
async function waitForLoad() {
  let waitedS = 0;
  while (loadavg()[0] > MAX_LOAD && waitedS < LOAD_WAIT_S) {
    await new Promise((r) => setTimeout(r, 15000));
    waitedS += 15;
  }
  return { waitedS, loadAverage3: loadavg().map((x) => round(x)), aboveLimit: loadavg()[0] > MAX_LOAD };
}

// ---------------------------------------------------------------- 실행
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = REF && !BEFORE_ROOT ? mkdtempSync(join(tmpdir(), "simbly-frame-bench-")) : null;
  const servers = [];
  try {
    const targets = [];
    if (REF || BEFORE_ROOT) {
      if (root)
        execFileSync("tar", ["-xf", "-", "-C", root], {
          input: execFileSync("git", ["archive", REF], { maxBuffer: 200 * 1024 * 1024 }),
        });
      const dir = BEFORE_ROOT ?? root;
      const baseline = await import(pathToFileURL(join(dir, "server.mjs")).href);
      const server = await baseline.startServer(PORT);
      servers.push(server);
      const ref = BEFORE_ROOT ? execFileSync("git", ["-C", BEFORE_ROOT, "rev-parse", "--short", "HEAD"]).toString().trim() + " (worktree)" : REF;
      targets.push({ name: "before", ref, base: `http://127.0.0.1:${server.address().port}` });
    }
    const current = await startServer(PORT ? PORT + 1 : 0);
    servers.push(current);
    targets.push({
      name: "after",
      ref: execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim() + " + 작업 트리",
      base: `http://127.0.0.1:${current.address().port}`,
    });
    const report = {
      at: new Date().toISOString(),
      conditions: {
        mode: "headless",
        viewport: VIEWPORT,
        device: DEVICE ?? "데스크톱(에뮬레이션 없음)",
        cpuThrottle: CPU_THROTTLE > 1 ? `${CPU_THROTTLE}배 감속(Chromium만 적용)` : "없음",
        repetitions: REPS,
        dragMs: DRAG_MS,
        order: REF || BEFORE_ROOT ? "반복마다 before/after 순서를 바꿈" : "작업 트리만",
        maxLoad: Number.isFinite(MAX_LOAD) ? `1분 부하 평균 ${MAX_LOAD} 초과 시 최대 ${LOAD_WAIT_S}초 대기` : "대기 없음",
        input: "스크립트가 갱신마다 pointermove 1개를 보냄(실제 손 입력 아님)",
      },
      machine: {
        cpu: cpus()[0]?.model,
        cores: cpus().length,
        memoryGb: round(totalmem() / 2 ** 30, 1),
        os: `${process.platform} ${release()}`,
        node: process.version,
        playwright: JSON.parse(readFileSync(new URL("../node_modules/playwright/package.json", import.meta.url), "utf8")).version,
        loadAverageAtStart: loadavg().map((x) => round(x)),
      },
      targets: targets.map(({ name, ref }) => ({ name, ref })),
      browsers: {},
    };
    for (const name of BROWSERS) {
      const browser = await ENGINES[name].launch();
      report.browsers[name] = { version: browser.version(), scenarios: {} };
      try {
        for (const scenario of SCENARIOS) {
          const runs = Object.fromEntries(targets.map((t) => [t.name, []]));
          for (let i = 0; i < REPS; i++) {
            const order = i % 2 ? [...targets].reverse() : targets;
            for (const t of order) {
              const load = await waitForLoad();
              const startedAt = new Date().toISOString();
              const result = await RUNNERS[scenario](browser, t.base);
              runs[t.name].push({ ...result, loadAverage: round(loadavg()[0]), startedAt, loadBefore: load });
              console.log(name, scenario, t.name, `#${i + 1}`, JSON.stringify(result.last10s ?? result.whole ?? result.second));
            }
          }
          report.browsers[name].scenarios[scenario] = runs;
        }
      } finally {
        await browser.close();
      }
    }
    report.machine.loadAverageAtEnd = loadavg().map((x) => round(x));
    report.summary = summarize(report);
    console.table(report.summary);
    if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n");
  } finally {
    await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
    if (root) rmSync(root, { recursive: true, force: true });
  }
}
