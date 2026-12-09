// Browser smoke test for prototypes/v2-wireframe (real Chromium, real engine).
// Usage: node lab/v2/tests/wireframe-smoke.mjs   (serves the repo root on 127.0.0.1:4174)
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const PORT = 4174;
const out = "lab/v2/results/screenshots";
mkdirSync(out, { recursive: true });
const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const errors = [];
const results = [];
const check = (name, fn) => fn().then(() => results.push(["PASS", name]), (e) => { results.push(["FAIL", name, e.message]); });
try {
  for (const scheme of ["light", "dark"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`http://127.0.0.1:${PORT}/prototypes/v2-wireframe/`);
    if (scheme === "dark") {
      await page.click('[data-step="simulate"]');
      await page.fill("#seek", "400");
      await page.screenshot({ path: `${out}/simulate-dark.png`, fullPage: true });
      await page.close();
      continue;
    }
    await check("environment renders with unsupported programs disabled", async () => {
      await page.waitForSelector("h1:text('My Environment')");
      assert.equal(await page.locator('input[data-program="game"]').isDisabled(), true);
      await page.screenshot({ path: `${out}/environment.png`, fullPage: true });
    });
    await check("add data-processing workload and open build", async () => {
      await page.check('input[data-program="data"]');
      await page.click('[data-go="build"]');
      await page.waitForSelector("h1:text('Build')");
      assert.ok(await page.locator("text=초기 구성 제안").count());
      await page.screenshot({ path: `${out}/build.png`, fullPage: true });
    });
    await check("simulate shows a trace fingerprint and seek moves the clock", async () => {
      await page.click('[data-go="simulate"]');
      await page.waitForSelector("#pc svg");
      const fp = await page.locator("text=/trace [0-9a-f]{16}/").first().textContent();
      assert.match(fp, /[0-9a-f]{16}/);
      const c0 = await page.textContent("#clock");
      await page.fill("#seek", "350");
      const c1 = await page.textContent("#clock");
      assert.notEqual(c0, c1);
      assert.ok((await page.locator("#explain li").count()) >= 1);
      await page.screenshot({ path: `${out}/simulate.png`, fullPage: true });
    });
    await check("play advances simulated time", async () => {
      await page.click('[data-sim="reset"]');
      await page.click("#playBtn");
      await page.waitForTimeout(600);
      await page.click("#playBtn");
      const t = parseFloat((await page.textContent("#clock")).split("/")[0]);
      assert.ok(t > 0, "clock did not advance");
    });
    await check("same input gives same fingerprint after navigation", async () => {
      const a = await page.locator("text=/trace [0-9a-f]{16}/").first().textContent();
      await page.click('[data-step="env"]');
      await page.click('[data-step="simulate"]');
      const b = await page.locator("text=/trace [0-9a-f]{16}/").first().textContent();
      assert.equal(a, b);
    });
    await check("experiment preserves base and compare uses same work conditions", async () => {
      await page.click('[data-step="experiment"]');
      await page.click("[data-exp-new]");
      await page.selectOption('select[data-field="profileId"]', "syn-c");
      await page.screenshot({ path: `${out}/experiment.png`, fullPage: true });
      await page.click("[data-compare]");
      await page.waitForSelector("h1:text('Compare')");
      assert.ok(await page.locator("text=같은 작업 조건").count());
      assert.ok(await page.locator("text=전체 완료 시간").count());
      await page.screenshot({ path: `${out}/compare.png`, fullPage: true });
    });
    await check("final build lists unverified areas", async () => {
      await page.click('[data-final="syn-c"]');
      await page.waitForSelector("h1:text('Final Build')");
      assert.ok(await page.locator("text=미확인 영역").count());
      await page.screenshot({ path: `${out}/final.png`, fullPage: true });
    });
    await check("mobile width has no horizontal page scroll", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.click('[data-step="simulate"]');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `overflow ${overflow}px`);
      await page.screenshot({ path: `${out}/simulate-mobile.png`, fullPage: true });
    });
    await page.close();
  }
  await check("no console or page errors", async () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
  server.kill();
}
for (const r of results) console.log(r.join(" · "));
if (results.some((r) => r[0] === "FAIL")) process.exit(1);
