#!/usr/bin/env node
// FX-2 judged browser run (registered: research/validation/FX-2.protocol.json). Judges FX-1's unjudged F2 criterion once.
// The F2 procedure is copied unchanged from run-fx1.mjs; only open() gained setup verification + bounded setup retries.
//   node research/validation/run-fx2.mjs        (normally started by research/measure/phase4-queue.sh in a quiet window)
import { chromium } from "@playwright/test";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import { join } from "node:path";
import { startServer } from "../../server.mjs";
import { ROOT } from "../../tests/helpers.mjs";
import { meanFrameMs } from "../engine/index.mjs";
import { externalCpuPercent } from "../measure/record-tiles.mjs";

const proto = readFileSync(join(ROOT, "research/validation/FX-2.protocol.json"));
const reg = JSON.parse(readFileSync(join(ROOT, "research/validation/FX-2.REGISTRATION.json"), "utf8"));
const sha = createHash("sha256").update(proto).digest("hex");
if (sha !== reg.sha256) throw Error("FX-2 protocol changed after registration; refusing to run");
const RES = join(ROOT, "research/results");
const judgedPath = join(RES, "fx2-browser-judged.json");
if (existsSync(judgedPath)) {
  console.error("FX-2 already judged (research/results/fx2-browser-judged.json); later invocations are refused.");
  process.exit(2);
}
const invalid = readdirSync(RES).filter((f) => /^fx2-invocation-\d+\.json$/.test(f)).length;
if (invalid >= 3) {
  console.error("FX-2: 3 setup-invalid invocations already recorded; F2 stays not judged (registered limit).");
  process.exit(2);
}
const invocation = invalid + 1;

const PORT = 4320;
const BASE = `http://127.0.0.1:${PORT}/v3/web/`;
const MAX_SETUP = 3;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const setupLog = [];
class SetupInvalid extends Error {}

const out = {
  schema: "simbly-v3-fx2-run",
  protocol: { id: "simbly-v3-fx-2", sha256: sha },
  invocation,
  ranAt: new Date().toISOString(),
  environment: { externalCpuBefore: externalCpuPercent(), loadAverageBefore: os.loadavg(), platform: `${os.platform()} ${os.release()}`, headless: true },
  setupAttempts: setupLog,
  criteria: {},
};

const server = await startServer(PORT);
const browser = await chromium.launch();
out.environment.chromium = browser.version();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, colorScheme: "light" });
const page = await ctx.newPage();

async function open(conditions, view = "side") {
  const expect = view === "sequential" ? conditions.slice(0, 1) : conditions;
  for (let attempt = 1; attempt <= MAX_SETUP; attempt++) {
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
    const ok = JSON.stringify(got) === JSON.stringify(expect);
    setupLog.push({ screen: `${view}:${conditions.join(",")}`, attempt, expected: expect, got, ok });
    if (ok) return;
  }
  throw new SetupInvalid(`setup could not be verified after ${MAX_SETUP} attempts: ${view} ${conditions.join(",")}`);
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

let setupInvalid = null;
try {
  // F2 — multi-screen self-load: 3 lanes side-by-side vs one lane at a time (procedure identical to run-fx1.mjs)
  const three = ["steady-60", "low-30", "paced-30"];
  await open(three, "side");
  await scriptedInput(6500);
  await wait(500);
  const s = await stats();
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
} catch (e) {
  if (e instanceof SetupInvalid) setupInvalid = e.message;
  else out.criteria.F2 = { pass: false, error: String(e.message ?? e).slice(0, 300), verdict: "RUNNER-ERROR" };
} finally {
  out.environment.loadAverageAfter = os.loadavg();
  out.environment.externalCpuAfter = externalCpuPercent();
  await browser.close();
  server.close();
}

if (setupInvalid) {
  out.judged = false;
  out.criteria.F2 = { verdict: "SETUP-INVALID", detail: setupInvalid };
  const p = join(RES, `fx2-invocation-${invocation}.json`);
  writeFileSync(p, JSON.stringify(out, null, 1) + "\n", { flag: "wx" });
  console.log(`FX-2 invocation ${invocation}: SETUP-INVALID → ${p}`);
  process.exit(3);
}
out.judged = true;
out.criteria.F2.verdict = out.criteria.F2.verdict ?? (out.criteria.F2.pass ? "PASS" : "FAIL");
writeFileSync(judgedPath, JSON.stringify(out, null, 1) + "\n", { flag: "wx" });
console.log(`FX-2 JUDGED (invocation ${invocation}) → ${judgedPath}`);
console.log("F2", out.criteria.F2.verdict);
