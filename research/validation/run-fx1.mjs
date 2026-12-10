#!/usr/bin/env node
// FX-1 judged browser run (registered: research/validation/FX-1.protocol.json). Run 1 is judged and never overwritten;
// later invocations write regression files only.
//   node research/validation/run-fx1.mjs
import { chromium } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import { join } from "node:path";
import { startServer } from "../../server.mjs";
import { ROOT } from "../../tests/helpers.mjs";
import { meanFrameMs } from "../engine/index.mjs";

const proto = readFileSync(join(ROOT, "research/validation/FX-1.protocol.json"));
const reg = JSON.parse(readFileSync(join(ROOT, "research/validation/FX-1.REGISTRATION.json"), "utf8"));
const sha = createHash("sha256").update(proto).digest("hex");
if (sha !== reg.sha256) throw Error("FX-1 protocol changed after registration; refusing to run");
const judgedPath = join(ROOT, "research/results/fx1-browser-run1.json");
const judged = !existsSync(judgedPath);
const outPath = judged ? judgedPath : join(ROOT, `research/results/fx1-browser-regression-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);

const PORT = 4319;
const BASE = `http://127.0.0.1:${PORT}/v3/web/`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(PORT);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: "light" });
const page = await ctx.newPage();
const out = { schema: "simbly-v3-fx1-run-1", protocol: { id: "simbly-v3-fx-1", sha256: sha }, judged, priorInvocations: judged ? "invocation 1 crashed without output (runner bug, see research/results/fx1-runner-crash-1.log)" : "judged run 1 exists; this is a regression run and never replaces it", ranAt: new Date().toISOString(), environment: { chromium: browser.version(), headless: true, loadAverageBefore: os.loadavg(), platform: `${os.platform()} ${os.release()}` }, criteria: {} };

async function open(conditions, view = "side") {
  // Set the state on the studio page itself and reload; a hash navigation would let the app re-save its old state.
  await page.goto(BASE + "#/studio/frame-experience");
  await page.waitForSelector("html[data-ready=true]");
  await page.evaluate(
    ([c, v]) => {
      const s = JSON.parse(localStorage.getItem("simbly.v3.state.2") ?? "{}");
      localStorage.setItem("simbly.v3.state.2", JSON.stringify({ ...s, frameConditions: c, frameView: v }));
    },
    [conditions, view],
  );
  await page.reload();
  await page.waitForSelector("html[data-ready=true]");
  await page.waitForFunction(() => { const raw=document.querySelector(".frame-stage")?.dataset.frameStats; return raw&&JSON.parse(raw).display; }, null, { timeout: 10000 });
  const got = await page.evaluate(() => JSON.parse(document.querySelector(".frame-stage").dataset.frameStats).lanes.map((l) => l.condition.id));
  const expect = view === "sequential" ? conditions.slice(0, 1) : conditions;
  if (JSON.stringify(got) !== JSON.stringify(expect)) throw Error(`setup mismatch: ${got} != ${expect}`);
}
async function criterion(id, fn) {
  try {
    await fn();
  } catch (e) {
    out.criteria[id] = { ...(out.criteria[id] ?? {}), pass: false, error: String(e.message ?? e).slice(0, 300), verdict: "RUNNER-ERROR" };
  }
}
async function scriptedInput(ms) {
  const box = await page.locator(".frame-stage .scene").first().boundingBox();
  const t0 = Date.now();
  let k = 0;
  while (Date.now() - t0 < ms) {
    await page.keyboard.down(k % 2 ? "KeyD" : "KeyA");
    await wait(160);
    await page.keyboard.up(k % 2 ? "KeyD" : "KeyA");
    await page.mouse.move(box.x + 60 + (k % 10) * 12, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 110 + (k % 10) * 12, box.y + 90, { steps: 3 });
    await page.mouse.up();
    await wait(140);
    k++;
  }
}
const stats = () => page.evaluate(() => JSON.parse(document.querySelector(".frame-stage").dataset.frameStats));
const laneRows = (s) =>
  s.lanes.map((l) => {
    const D = s.display.intervalMs;
    const expected = Math.max(meanFrameMs(l.condition), D);
    return { id: l.condition.id, representable: l.representability?.representable ?? null, expectedMs: expected, meanMs: l.stats.presentedIntervalMeanMs, sdMs: l.stats.presentedIntervalSdMs, err: Math.abs(l.stats.presentedIntervalMeanMs - expected) / expected };
  });

try {
  await criterion("F1", async () => {
  // F1 — equal mean, different pacing
  await open(["low-30", "paced-30"]);
  await scriptedInput(6500);
  await wait(500);
  const s1 = await stats();
  const f1 = laneRows(s1);
  const [even, paced] = [f1.find((x) => x.id === "low-30"), f1.find((x) => x.id === "paced-30")];
  out.criteria.F1 = {
    displayHz: s1.display.hz,
    lanes: f1,
    meanDiff: Math.abs(even.meanMs - paced.meanMs) / even.meanMs,
    sdRatio: paced.sdMs / Math.max(even.sdMs, 1e-9),
  };
  out.criteria.F1.pass = f1.every((x) => x.err <= 0.1) && out.criteria.F1.meanDiff <= 0.1 && paced.sdMs >= 2 * even.sdMs;
  });
  let s;
  await criterion("F2", async () => {

  // F2 — multi-screen self-load: 3 lanes side-by-side vs one lane at a time
  const three = ["steady-60", "low-30", "paced-30"];
  await open(three, "side");
  await scriptedInput(6500);
  await wait(500);
  s = await stats();
  const multi = { lanes: laneRows(s), selfLoad: s.selfLoad, slowFraction: s.browser.slowFraction, warning: s.selfLoadWarning };
  const single = [];
  for (const id of three) {
    await open([id, three.find((x) => x !== id)], "sequential"); // single-screen mode shows only the first condition
    await scriptedInput(4000);
    await wait(400);
    const x = await stats();
    single.push({ id, lanes: laneRows(x), selfLoad: x.selfLoad, slowFraction: x.browser.slowFraction });
  }
  const interval = s.display.intervalMs;
  out.criteria.F2 = {
    displayIntervalMs: interval,
    multi,
    single,
    drawP95Ratio: multi.selfLoad && single.every((x) => x.selfLoad) ? multi.selfLoad.drawMsP95 / Math.max(...single.map((x) => x.selfLoad.drawMsP95)) : null,
    pass: multi.lanes.filter((x) => x.representable).every((x) => x.err <= 0.1) && Boolean(multi.selfLoad) && multi.selfLoad.drawMsP95 < 0.5 * interval,
  };
  });
  await criterion("F3", async () => {

  // F3 — limit handling with the warning path executed (a) and false-positive check (b)
  await open(["steady-60", "low-30"], "side");
  await wait(2500);
  await page.evaluate(() => {
    window.__busy = setInterval(() => {
      const t = performance.now();
      while (performance.now() - t < 45);
    }, 16);
  });
  await wait(4000);
  s = await stats();
  const statusA = await page.locator(".lane-status").textContent();
  await page.evaluate(() => clearInterval(window.__busy));
  const a = { slowFraction: s.browser.slowFraction, degraded: s.browser.degraded, warningShown: statusA.includes("제때") };
  await open(["steady-60", "low-30"], "side");
  await wait(5000);
  s = await stats();
  const statusB = await page.locator(".lane-status").textContent();
  const b = { slowFraction: s.browser.slowFraction, degraded: s.browser.degraded, warningShown: statusB.includes("제때") };
  out.criteria.F3 = { a, b, valid: a.slowFraction > 0.1 };
  out.criteria.F3.pass = out.criteria.F3.valid ? a.degraded && a.warningShown && !b.degraded && !b.warningShown : null;
  if (!out.criteria.F3.valid) out.criteria.F3.verdict = "INVALID";
  });
  await criterion("F4", async () => {

  // F4 — sequential mode replays the same input
  await open(["steady-60", "low-30"], "sequential");
  await scriptedInput(3000);
  await page.click('.seq-tabs [data-seq="1"]');
  await page.waitForFunction(() => JSON.parse(document.querySelector(".frame-stage").dataset.frameStats).replaying === false, null, { timeout: 15000 });
  const seq = await page.evaluate(() => JSON.parse(document.querySelector(".frame-stage").dataset.sequence));
  out.criteria.F4 = { ...seq, pass: Boolean(seq.recordedFingerprint) && seq.recordedFingerprint === seq.appliedFingerprint && seq.cur === 1 };
  });
  await criterion("F5", async () => {

  // F5 — disclosure in Studio and Compare
  await open(["steady-60", "low-30"], "side");
  await scriptedInput(1500);
  const studioText = await page.locator(".page.studio").textContent();
  await page.click('[data-action="to-compare"]');
  await page.waitForSelector(".cmp-table thead");
  const head = await page.locator(".cmp-table thead").textContent();
  const photonCells = await page.$$eval('.cmp-table tbody td .ev[data-class="Unknown"]', (xs) => xs.map((x) => x.textContent));
  out.criteria.F5 = {
    studioBrowserLabel: studioText.includes("브라우저 입력→화면 갱신"),
    studioPhotonUnknown: studioText.includes("실제 입력→빛"),
    compareColumns: head.includes("브라우저 입력→화면 갱신") && head.includes("실제 입력→빛"),
    comparePhotonUnknownCells: photonCells.filter((t) => t.includes("장비 없음")).length,
  };
  out.criteria.F5.pass = out.criteria.F5.studioBrowserLabel && out.criteria.F5.studioPhotonUnknown && out.criteria.F5.compareColumns && out.criteria.F5.comparePhotonUnknownCells >= 2;
  });
} finally {
  out.environment.loadAverageAfter = os.loadavg();
  await browser.close();
  server.close();
}
writeFileSync(outPath, JSON.stringify(out, null, 1) + "\n");
console.log(`${judged ? "JUDGED" : "regression"} → ${outPath}`);
for (const [k, v] of Object.entries(out.criteria)) console.log(k, v.pass === null ? v.verdict : v.pass ? "PASS" : "FAIL");
