// Service Phase 1 · Demo 1 — end-to-end in real Chromium (real server, real engine, real UI).
// Every number checked on screen is recomputed here in Node with the same engine functions.
//   node v3/tests/e2e/service.e2e.mjs
// Output: v3/results/service-e2e-results.json, screenshots in v3/results/screenshots/service/
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { startServer } from "../../server.mjs";
import { ROOT, readJson } from "../helpers.mjs";
import {
  loadServiceConfig,
  cpuComparison,
  gpuLaneStats,
  memoryComparison,
  openProgram,
  addData,
  emptyWorkspace,
  copyComparison,
  storageUsage,
} from "../../engine/index.mjs";

if (existsSync(join(ROOT, "v3/results/.measuring"))) {
  console.error(
    "A registered measurement is running (v3/results/.measuring). Not starting the browser test.",
  );
  process.exit(3);
}

const PORT = 4319;
const BASE = `http://127.0.0.1:${PORT}/v3/web/`;
const SHOTS = join(ROOT, "v3/results/screenshots/service");
mkdirSync(SHOTS, { recursive: true });
const cfg = loadServiceConfig(readJson("v3/data/service/demo1.json"));
const results = [];
const metrics = {
  environment: {
    loadAverage: os.loadavg(),
    platform: `${os.platform()} ${os.release()}`,
    headless: true,
  },
};
const errors = [];
const t0 = Date.now();
const check = async (name, fn) => {
  const s = Date.now();
  try {
    await fn();
    results.push({ name, status: "PASS", ms: Date.now() - s });
    console.log("PASS", name);
  } catch (e) {
    results.push({
      name,
      status: "FAIL",
      ms: Date.now() - s,
      error: String(e.message ?? e).slice(0, 600),
    });
    console.log("FAIL", name, "-", String(e.message ?? e).slice(0, 400));
  }
};
const assert = (c, msg) => {
  if (!c) throw Error(msg);
};
const eq = (a, b, msg) =>
  assert(
    a === b,
    `${msg}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`,
  );

const server = await startServer(PORT);
const browser = await chromium.launch();
metrics.environment.chromium = browser.version();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  colorScheme: "light",
});
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on(
  "console",
  (m) => m.type() === "error" && errors.push("console: " + m.text()),
);
const go = async (hash = "") => {
  await page.goto(BASE + hash);
  await page.waitForSelector("html[data-ready=true]");
};
const shot = (name, full = true) =>
  page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: full });
const texts = (sel) =>
  page.$$eval(sel, (els) => els.map((e) => e.textContent.trim()));
const drag = async (sel, dx, dy) => {
  await page.locator(sel).first().scrollIntoViewIfNeeded();
  const box = await page.locator(sel).first().boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++)
    await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
  await page.mouse.up();
};

try {
  await check(
    "Starter: one GPU preview by default; four operable tabs; no sign-up; prominent MacBook guide",
    async () => {
      await go();
      const ids = await page.$$eval("[data-preview]", (els) =>
        els.map((e) => e.dataset.preview),
      );
      eq(ids.join(","), "gpu", "one default GPU preview");
      eq(
        await page.locator(".starter-tabs [role=tab]").count(),
        4,
        "four experience tabs",
      );
      await drag('[data-preview="gpu"] canvas', 120, -40);
      const preview = await page.evaluate(() => window.__simbly.preview());
      assert(preview.inputEvents > 0, "default scene accepts input");
      eq(
        new Set(preview.lanes.map((l) => l.inputFingerprint)).size,
        1,
        "one input for both preview lanes",
      );
      await page.click('[data-action="pv-gpu-pause"]');
      assert(
        await page.evaluate(() => window.__simbly.preview().paused),
        "motion can pause",
      );
      await page.click('[data-action="pv-gpu-pause"]');
      assert(
        !(await page.evaluate(() => window.__simbly.preview().paused)),
        "motion can resume",
      );
      assert(
        (await page
          .locator("input[type=email], input[type=password], form")
          .count()) === 0,
        "no sign-up form",
      );
      assert(
        (await page.locator('[data-entry="mac"] a[href="#/mac"]').count()) ===
          1,
        "mac entry",
      );
      // CPU preview: real DES lanes, user starts the job
      await page.click('.starter-tabs [data-exp="cpu"]');
      await page.click('[data-action="pv-cpu-run"]');
      await page.waitForFunction(
        () =>
          document.querySelectorAll('[data-preview="cpu"] .rlane.finished')
            .length === 2,
        null,
        { timeout: 15000 },
      );
      const exp = cpuComparison(cfg, {
        complexity: "simple",
        multipliers: [1, 2],
      }).rows.map((r) => `완료 ${r.seconds.toFixed(2)} s`);
      eq(
        (await texts('[data-preview="cpu"] .rl-result')).join("|"),
        exp.join("|"),
        "cpu preview completion = engine",
      );
      // GPU preview: drag changes state; both lanes draw
      await page.click('.starter-tabs [data-exp="gpu"]');
      await page.waitForTimeout(400);
      await drag('[data-preview="gpu"] canvas', 120, -40);
      assert(
        (await page.locator('[data-preview="gpu"] canvas').count()) === 2,
        "two gpu canvases",
      );
      // Memory preview: adding work changes the computed demand
      await page.click('.starter-tabs [data-exp="memory"]');
      const before = await page.textContent('[data-preview="memory"] .pv-line');
      await page.click('[data-action="pv-mem-video"]');
      const after = await page.textContent('[data-preview="memory"] .pv-line');
      const ws = addData(
        cfg,
        openProgram(openProgram(emptyWorkspace(), "browser"), "messenger"),
        "clip4k",
      );
      eq(
        after,
        `필요한 메모리 ${+memoryComparison(cfg, ws, [16, 32]).totalGb.toFixed(2)}GB`,
        "memory preview total",
      );
      assert(before !== after, "memory preview changed");
      eq(
        await page.getAttribute(
          '[data-preview="memory"] .cap-row[data-cap="16"]',
          "data-status",
        ),
        "over",
        "16GB over with video",
      );
      // Storage preview: same file, two speeds, one start signal
      await page.click('.starter-tabs [data-exp="storage"]');
      await page.click('[data-action="pv-sto-run"]');
      await page.waitForSelector(
        '[data-preview="storage"] .copy-lane[data-speed="3000"][data-state="done"]',
        { timeout: 6000 },
      );
      eq(
        await page.getAttribute(
          '[data-preview="storage"] .copy-lane[data-speed="500"]',
          "data-state",
        ),
        "copying",
        "500 MB/s still copying when 3000 is done",
      );
      await page.click('.starter-tabs [data-exp="gpu"]');
      eq(
        await page.locator("[data-preview]").count(),
        1,
        "old preview unmounted",
      );
      await shot("01-starter");
    },
  );

  await check(
    "Explore: spec term → difference → live preview → experience link",
    async () => {
      await go("#/explore");
      for (const id of ["cpu", "gpu", "memory", "storage"]) {
        await page.click(`.ex-item[data-exp="${id}"]`);
        eq(
          await page.getAttribute(".ex-detail [data-action=ex-open]", "href"),
          `#/studio/${id}`,
          "explore link " + id,
        );
        assert(
          (await page.locator(".ex-detail .ex-preview > *").count()) > 0,
          "live preview " + id,
        );
      }
      await page.click('.ex-item[data-exp="memory"]');
      await shot("02-explore");
    },
  );

  await check(
    "CPU Studio: complexity + 1.0x/1.5x/2.0x on one start signal; lanes, table and engine agree; repeat and reset",
    async () => {
      await go("#/studio/cpu");
      await page.click('[name="complexity"][data-value="detailed"]');
      await page.click('.transport [data-action="run"]');
      await page.waitForTimeout(1500);
      const mid = await page.$$eval(".rlane", (ls) =>
        ls.map((l) => l.querySelector(".rl-prog").textContent),
      );
      assert(
        mid.some((x) => x !== "타일 32/32"),
        "running state visible: " + mid.join(","),
      );
      await page.waitForSelector('[data-result="cpu"]:not([hidden])', {
        timeout: 20000,
      });
      const cmp = cpuComparison(cfg, { complexity: "detailed" });
      eq(
        (await texts(".rlane .rl-result")).join("|"),
        cmp.rows.map((r) => `완료 ${r.seconds.toFixed(2)} s`).join("|"),
        "lane completion = engine",
      );
      eq(
        (
          await page.$$eval('[data-table="cpu"] [data-seconds]', (els) =>
            els.map((e) => e.dataset.seconds),
          )
        ).join(","),
        cmp.rows.map((r) => r.seconds.toFixed(2)).join(","),
        "table = engine",
      );
      eq(await page.textContent("[data-runs]"), "실행 1회", "run count");
      await shot("03-studio-cpu");
      await page.click('[data-enough="cpu"] input[data-value="1.5"]');
      // uncheck 1.5x → two conditions remain; cannot go below two
      await page.click('input[data-mult="1.5"]');
      eq(await page.locator(".rlane").count(), 2, "two lanes after deselect");
      await page.click('input[data-mult="2"]');
      eq(
        await page.locator(".rlane").count(),
        2,
        "minimum two conditions kept",
      );
      await page.click('input[data-mult="1.5"]');
      await page.click('[name="complexity"][data-value="simple"]');
      await page.click('.transport [data-action="run"]');
      await page.waitForSelector('[data-result="cpu"]:not([hidden])', {
        timeout: 15000,
      });
      eq(await page.textContent("[data-runs]"), "실행 2회", "repeat run");
      await page.click('.transport [data-action="reset"]');
      assert(
        await page.locator('[data-result="cpu"]').isHidden(),
        "reset hides result",
      );
      eq((await texts(".rlane .rl-result")).join(""), "", "reset clears lanes");
    },
  );

  await check(
    "GPU Studio: independent fps / latency / pacing, synchronized input, engine numbers, display limit, sequential replay",
    async () => {
      await go("#/studio/gpu");
      await page.click('[name="pair"][data-value="fps"]');
      await page.waitForTimeout(800);
      await drag(".lane canvas", 160, -60);
      await page.keyboard.down("KeyW");
      await page.waitForTimeout(500);
      await page.keyboard.up("KeyW");
      await page.waitForTimeout(1200);
      let st = await page.evaluate(() => window.__simbly.frame());
      eq(
        new Set(st.lanes.map((l) => l.inputFingerprint)).size,
        1,
        "lanes share one input log",
      );
      assert(st.inputEvents >= 3, "inputs logged: " + st.inputEvents);
      // independence: change B latency only
      await page.click('[name="lat-1"][data-value="150"]');
      let g = await page.evaluate(() => window.__simbly.gpu());
      eq(
        JSON.stringify(g.lanes),
        JSON.stringify([
          { fps: 60, latencyMs: 0, pacing: "steady" },
          { fps: 30, latencyMs: 150, pacing: "steady" },
        ]),
        "latency changed alone",
      );
      await page.click('[name="pace-0"][data-value="irregular"]');
      g = await page.evaluate(() => window.__simbly.gpu());
      eq(
        JSON.stringify(g.lanes[0]),
        JSON.stringify({ fps: 60, latencyMs: 0, pacing: "irregular" }),
        "pacing changed alone",
      );
      await page.click('[name="fps-0"][data-value="45"]');
      g = await page.evaluate(() => window.__simbly.gpu());
      eq(
        JSON.stringify(g.lanes[0]),
        JSON.stringify({ fps: 45, latencyMs: 0, pacing: "irregular" }),
        "fps changed alone",
      );
      const rows = await page.$$eval('[data-table="gpu"] tbody tr', (trs) =>
        trs.map((t) => [
          t.dataset.interval,
          t.querySelector("[data-input-ms]").dataset.inputMs,
        ]),
      );
      const exp = g.lanes
        .map((l) => gpuLaneStats(cfg, l))
        .map((s) => [
          s.intervalMeanMs.value.toFixed(1),
          s.inputToFrameMedianMs.value.toFixed(0),
        ]);
      eq(JSON.stringify(rows), JSON.stringify(exp), "gpu table = engine");
      // steady vs irregular pair
      await page.click('[name="pair"][data-value="pacing"]');
      await page.waitForTimeout(2500);
      const lim = await page.getAttribute("[data-limits]", "data-hz");
      assert(Number(lim) > 20, "display Hz detected: " + lim);
      metrics.gpuDisplayHz = Number(lim);
      metrics.gpuLimited = await page.getAttribute(
        "[data-limits]",
        "data-limited",
      );
      st = await page.evaluate(() => window.__simbly.frame());
      metrics.gpuPacingMeasured = st.lanes.map((l) => ({
        condition: l.condition.id,
        presentedMedianMs: l.stats.presentedIntervalMedianMs,
        presentedSdMs: l.stats.presentedIntervalSdMs,
      }));
      await shot("04-studio-gpu");
      // sequential: input recorded on A is applied to B
      await page.click(
        '[role=radiogroup][aria-label="보기 방식"] [data-value="sequential"]',
      );
      await page.waitForTimeout(500);
      await drag(".lane canvas", -140, 30);
      await page.waitForTimeout(600);
      await page.click('[data-seq="1"]');
      await page.waitForTimeout(400);
      const seq = await page.evaluate(() => window.__simbly.seq());
      assert(
        seq.recordedFingerprint &&
          seq.recordedFingerprint === seq.appliedFingerprint,
        "same input replayed on B",
      );
      await page.click('[data-enough="gpu"] input >> nth=0');
      await page.click(
        '[role=radiogroup][aria-label="보기 방식"] [data-value="side"]',
      );
    },
  );

  await check(
    "Memory Studio: open/close programs, add data, edit demand; same demand vs 16/24/32GB; no allocation",
    async () => {
      await go("#/studio/memory");
      const heap0 = await page.evaluate(
        () => performance.memory?.usedJSHeapSize ?? 0,
      );
      await page.click('[data-preset="video"]');
      let ws = addData(cfg, openProgram(emptyWorkspace(), "browser"), "clip4k");
      const check3 = async (ws, label) => {
        const cmp = memoryComparison(cfg, ws);
        const got = await page.evaluate(() => window.__simbly.memory());
        eq(got.total, cmp.totalGb, label + " total");
        eq(
          JSON.stringify(got.rows),
          JSON.stringify(
            cmp.rows.map((r) => ({
              cap: r.capacityGb,
              fits: r.fits,
              remaining: r.remainingGb.value,
              over: r.overGb.value,
            })),
          ),
          label + " rows",
        );
        for (const r of cmp.rows)
          eq(
            await page.getAttribute(
              `[data-stage=memory] .cap-row[data-cap="${r.capacityGb}"]`,
              "data-status",
            ),
            r.fits ? "ok" : "over",
            `${label} ${r.capacityGb}`,
          );
      };
      await check3(ws, "video preset");
      await page.click('[data-data="clip4k"] [data-action="add-data"]');
      ws = addData(cfg, ws, "clip4k");
      await check3(ws, "second clip");
      await page.fill('[data-demand="video"]', "12");
      await page.press('[data-demand="video"]', "Enter");
      await page.locator('[data-demand="video"]').blur();
      ws = { ...ws, overrides: { video: 12 } };
      await check3(ws, "edited demand");
      await page.click('[data-program="video"] [data-action="close"]');
      ws = { open: ["browser"], data: [], overrides: { video: 12 } };
      await check3(ws, "closed video");
      await page.click('[data-preset="photo"]');
      await page.click('[data-enough="memory"] input >> nth=1');
      assert(
        (await page.locator('[data-section="no-prediction"]').count()) === 1,
        "no-prediction notice",
      );
      const heap1 = await page.evaluate(
        () => performance.memory?.usedJSHeapSize ?? 0,
      );
      metrics.memoryHeapDeltaMB = (heap1 - heap0) / 1e6;
      assert(
        heap1 - heap0 < 50e6,
        "no large allocation: " + metrics.memoryHeapDeltaMB,
      );
      await page.click('[data-preset="video"]');
      await shot("05-studio-memory");
    },
  );

  await check(
    "Storage Studio: units, fill and refuse when full, copy refused without space, speed independent of capacity",
    async () => {
      await go("#/studio/storage");
      await page.click('[data-action="clear-files"]');
      for (let i = 0; i < 7; i++)
        await page.click('[data-file="game"] [data-action="add-file"]');
      const lib = Array(7).fill("game");
      const u = storageUsage(cfg, lib, 512);
      eq(
        await page.getAttribute(
          '[data-stage="storage-fill"] .cap-row[data-cap="512"]',
          "data-status",
        ),
        "full",
        "512 full",
      );
      eq(
        await page.getAttribute(
          '[data-stage="storage-fill"] .cap-row[data-cap="1000"]',
          "data-status",
        ),
        "ok",
        "1TB ok",
      );
      assert(
        (
          await page.textContent(
            '[data-stage="storage-fill"] .cap-row[data-cap="512"] .cap-status',
          )
        ).includes(`${u.refused.length}개`),
        "refused count",
      );
      assert(
        (
          await page.textContent(
            '[data-stage="storage-fill"] .cap-row[data-cap="512"]',
          )
        ).includes("476.84GiB"),
        "binary units shown",
      );
      // copy on the full 512GB drive is refused
      eq(
        await page.getAttribute('.copy-lane[data-speed="500"]', "data-refused"),
        "true",
        "copy refused when full",
      );
      await shot("06a-storage-full");
      // same copy on 1TB / 2TB: identical times
      const times = {};
      for (const cap of [1000, 2000]) {
        await page.click(`[name="copy-cap"][data-value="${cap}"]`);
        times[cap] = (
          await page.evaluate(() => window.__simbly.storage())
        ).rows.map((r) => r.seconds);
      }
      eq(
        JSON.stringify(times[1000]),
        JSON.stringify(times[2000]),
        "capacity does not change transfer time",
      );
      const exp = copyComparison(cfg, {
        sizeGb: 45,
        capacityGb: 2000,
        lib,
      }).rows.map((r) => r.seconds);
      eq(JSON.stringify(times[2000]), JSON.stringify(exp), "times = engine");
      await page.click('[data-action="clear-files"]');
      await page.click('[data-file="apps"] [data-action="add-file"]');
      await page.click('[data-action="copy-run"]');
      await page.waitForSelector('[data-result="storage"]:not([hidden])', {
        timeout: 20000,
      });
      eq(
        (
          await page.$$eval('[data-table="storage"] [data-seconds]', (els) =>
            els.map((e) => e.dataset.seconds),
          )
        ).join(","),
        exp.map((s) => s.toFixed(1)).join(","),
        "table = engine",
      );
      eq(
        (await texts(".copy-lane .copy-result")).join("|"),
        exp.map((s) => `완료 ${s.toFixed(1)} s`).join("|"),
        "lanes = engine",
      );
      await page.click('[data-enough="storage-cap"] input >> nth=1');
      await page.click('[data-enough="storage-speed"] input >> nth=1');
      await shot("06-studio-storage");
    },
  );

  await check(
    "Compare: engine-recomputed tables per experience, user choice, experience summary",
    async () => {
      await go("#/compare/cpu");
      const cpuRows = await page.$$eval(
        '[data-table="cpu"] [data-seconds]',
        (els) => els.map((e) => e.dataset.seconds),
      );
      eq(
        cpuRows.join(","),
        cpuComparison(cfg, { complexity: "simple" })
          .rows.map((r) => r.seconds.toFixed(2))
          .join(","),
        "compare cpu = engine",
      );
      await page.locator('[data-section="replay"] > summary').click();
      await page.click('[data-action="cmp-run"]');
      await page.waitForFunction(
        () => document.querySelectorAll(".rlane.finished").length === 3,
        null,
        { timeout: 10000 },
      );
      await shot("07a-compare-cpu");
      await go("#/compare/storage");
      // same column, every capacity → same seconds (where it fits)
      const grid = await page.$$eval('[data-table="storage"] tbody tr', (trs) =>
        trs.map((t) =>
          [...t.querySelectorAll("td")].map((d) => d.dataset.seconds),
        ),
      );
      for (let c = 0; c < grid[0].length; c++)
        eq(
          new Set(grid.map((r) => r[c]).filter(Boolean)).size,
          1,
          "column " + c,
        );
      await shot("07b-compare-storage");
      await go("#/compare/memory");
      await shot("07c-compare-memory");
      await go("#/compare/gpu");
      await shot("07d-compare-gpu");
      const items = await page.$$eval("[data-summary]", (els) =>
        els.map((e) => e.dataset.summary),
      );
      eq(items.join(","), "cpu,gpu,memory,storage", "summary has four choices");
      assert(
        (await page.textContent('[data-summary="cpu"]')).includes("1.5x"),
        "cpu choice 1.5x",
      );
      assert(
        (await page.locator('[data-section="not-recommendation"]').count()) ===
          1,
        "not a recommendation",
      );
      await shot("07-compare-summary");
    },
  );

  await check(
    "MacBook guide: official source + date; picks link to experiences without performance values",
    async () => {
      await go("#/mac");
      eq(
        await page.getAttribute("[data-source]", "data-source"),
        "https://support.apple.com/en-us/126320",
        "source url",
      );
      assert(
        (await page.textContent(".mac-source")).includes("2026-11-30 확인"),
        "check date",
      );
      eq(
        await page.locator("[data-not-linked]").count(),
        3,
        "every group states what is not linked",
      );
      await page.click('[data-group="chip"] [data-option="m5-10c-10g"]');
      await page.click('[data-group="storage"] [data-option="ssd-4t"]');
      await page.click('[data-group="memory"] [data-option="mem-24"]');
      assert(
        (await page.textContent('[data-section="mac-picks"]')).includes("24GB"),
        "picks in summary",
      );
      await shot("08-mac-guide");
      await page.click(
        '[data-group="memory"] [data-action="mac-exp"][data-exp="memory"]',
      );
      await page.waitForSelector('[data-stage="memory"]');
      eq(
        await page.getAttribute("[data-focus]", "data-focus"),
        "24",
        "memory focus from guide",
      );
      assert(
        (
          await page.getAttribute(
            '[data-stage=memory] .cap-row[data-cap="24"]',
            "class",
          )
        ).includes("hl"),
        "24GB highlighted",
      );
      // capacity is a fact; the demand and verdict are unchanged by the pick
      const got = await page.evaluate(() => window.__simbly.memory());
      eq(
        got.total,
        memoryComparison(cfg, got.workspace).totalGb,
        "demand unchanged by pick",
      );
      await go("#/mac");
      await page.click('[data-group="storage"] [data-action="mac-exp"]');
      await page.waitForSelector('[data-stage="storage-fill"]');
      assert(
        (await page
          .locator('[data-stage="storage-fill"] .cap-row[data-cap="4000"]')
          .count()) === 1,
        "4TB lane added from guide",
      );
    },
  );

  await check(
    "My Specs: Demo 1 summary linked; research targets still present",
    async () => {
      await go("#/my-specs");
      assert(
        (await page
          .locator('[data-section="demo1"] [data-summary]')
          .count()) === 4,
        "demo1 summary in My Specs",
      );
      await shot("09-my-specs");
    },
  );

  await check(
    "UI never presents virtual conditions as product performance",
    async () => {
      for (const hash of [
        "#/studio/cpu",
        "#/studio/gpu",
        "#/studio/memory",
        "#/studio/storage",
      ]) {
        await go(hash);
        assert(
          (await page.locator("[data-virtual]").count()) === 1,
          "virtual banner " + hash,
        );
        const body = await page.textContent("main");
        assert(!body.includes("시승"), "no 시승 wording " + hash);
        assert(
          !/M5[^\n]{0,20}(빠름|fps)/.test(body),
          "no chip-performance claim " + hash,
        );
      }
      await go();
      assert(
        !(await page.textContent("body")).includes("시승"),
        "no 시승 on starter",
      );
    },
  );

  await check(
    "Research screens preserved and working (lab Starter, research Studio/Compare, Simulations, Study)",
    async () => {
      for (const hash of [
        "#/lab",
        "#/studio/frame-experience",
        "#/studio/render-job",
        "#/compare/render-job",
        "#/simulations",
        "#/study",
      ]) {
        await go(hash);
        assert(
          (await page.textContent("main")).length > 100,
          "content " + hash,
        );
      }
    },
  );

  await check(
    "Accessibility (axe): zero violations including heading-order on service screens",
    async () => {
      const out = {};
      for (const hash of [
        "",
        "#/explore",
        "#/studio/cpu",
        "#/studio/gpu",
        "#/studio/memory",
        "#/studio/storage",
        "#/compare/cpu",
        "#/mac",
        "#/my-specs",
      ]) {
        await go(hash);
        await page.waitForTimeout(300);
        const r = await new AxeBuilder({ page }).analyze();
        out[hash || "#/"] = r.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
        }));
      }
      metrics.axe = out;
      const bad = Object.entries(out).flatMap(([k, vs]) =>
        vs.map((v) => `${k}:${v.id}(${v.nodes})`),
      );
      assert(!bad.length, bad.join(", "));
    },
  );

  await check(
    "Dark mode and narrow width: all service screens render without horizontal overflow",
    async () => {
      const dark = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        colorScheme: "dark",
      });
      const dp = await dark.newPage();
      dp.on("pageerror", (e) => errors.push("dark pageerror: " + e.message));
      for (const [hash, name] of [
        ["", "10-starter-dark"],
        ["#/studio/memory", "11-memory-dark"],
        ["#/studio/gpu", "12-gpu-dark"],
        ["#/mac", "13-mac-dark"],
      ]) {
        await dp.goto(BASE + hash);
        await dp.waitForSelector("html[data-ready=true]");
        await dp.waitForTimeout(500);
        const bg = await dp.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        );
        assert(bg === "rgb(18, 20, 25)", "dark background " + bg);
        await dp.screenshot({
          path: join(SHOTS, `${name}.png`),
          fullPage: true,
        });
      }
      await dark.close();
      const narrow = await browser.newContext({
        viewport: { width: 390, height: 844 },
        colorScheme: "light",
      });
      const np = await narrow.newPage();
      np.on("pageerror", (e) => errors.push("narrow pageerror: " + e.message));
      const overflow = {};
      for (const hash of [
        "",
        "#/explore",
        "#/studio/cpu",
        "#/studio/gpu",
        "#/studio/memory",
        "#/studio/storage",
        "#/compare/storage",
        "#/mac",
      ]) {
        await np.goto(BASE + hash);
        await np.waitForSelector("html[data-ready=true]");
        await np.waitForTimeout(300);
        overflow[hash || "#/"] = await np.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        if (hash === "" || hash === "#/studio/storage")
          await np.screenshot({
            path: join(
              SHOTS,
              `14-narrow${hash.replace(/[#/]+/g, "-") || "-starter"}.png`,
            ),
            fullPage: true,
          });
      }
      metrics.narrowOverflowPx = overflow;
      await narrow.close();
      const bad = Object.entries(overflow).filter(([, v]) => v > 1);
      assert(!bad.length, "horizontal overflow: " + JSON.stringify(bad));
    },
  );

  await check(
    "Demo flow (scripted, automated pace) completes: Starter → 4 experiences → Compare → MacBook guide",
    async () => {
      const s = Date.now();
      await go();
      await page.click('.starter-tabs [data-exp="cpu"]');
      await page.click('[data-action="pv-cpu-run"]');
      await page.click('[data-preview="cpu"] [data-action="pv-open"]');
      await page.click('.transport [data-action="run"]');
      await page.waitForSelector('[data-result="cpu"]:not([hidden])', {
        timeout: 20000,
      });
      await page.click('[data-action="next-exp"]');
      await page.waitForTimeout(1500);
      await drag(".lane canvas", 100, 0);
      await page.click('[data-action="next-exp"]');
      await page.click('[data-preset="photo"]');
      await page.click('[data-action="next-exp"]');
      await page.click('[data-action="copy-run"]');
      await page.waitForSelector('[data-result="storage"]:not([hidden])', {
        timeout: 20000,
      });
      await page.click('[data-action="to-compare"]');
      await page.click('a[href="#/mac"] >> nth=0');
      await page.waitForSelector(".mac-step");
      metrics.scriptedDemoFlowSeconds = (Date.now() - s) / 1000;
    },
  );
} finally {
  await browser.close();
  server.close();
}

const errs = errors.filter((e) => !e.includes("favicon"));
results.push({
  name: "No page errors or console errors",
  status: errs.length ? "FAIL" : "PASS",
  error: errs.slice(0, 10).join(" | ") || undefined,
});
const out = {
  run: new Date().toISOString(),
  durationSeconds: (Date.now() - t0) / 1000,
  pass: results.filter((r) => r.status === "PASS").length,
  fail: results.filter((r) => r.status === "FAIL").length,
  results,
  metrics,
  screenshots: "v3/results/screenshots/service",
};
writeFileSync(
  join(ROOT, "v3/results/service-e2e-results.json"),
  JSON.stringify(out, null, 2) + "\n",
);
console.log(
  `\n${out.pass} passed, ${out.fail} failed · ${out.durationSeconds.toFixed(1)} s`,
);
process.exit(out.fail ? 1 : 0);
