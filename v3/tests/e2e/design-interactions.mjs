// Interaction/accessibility regression for the refactored entry flow, in real Chromium.
import { chromium } from "@playwright/test";
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { startServer } from "../../server.mjs";
import { ROOT } from "../helpers.mjs";

if (existsSync(join(ROOT, "v3/results/.measuring")))
  throw Error("Registered measurement active");
const server = await startServer(4322);
const browser = await chromium.launch();
const results = [];
const errors = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push({ name, status: "PASS" });
    console.log("PASS", name);
  } catch (e) {
    results.push({ name, status: "FAIL", error: String(e.stack) });
    console.log("FAIL", name, e.message);
  }
};
const assert = (v, m) => {
  if (!v) throw Error(m);
};
const url = "http://127.0.0.1:4322/v3/web/";
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  colorScheme: "light",
});
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const go = async (hash) => {
  await page.goto(url + (hash ?? ""));
  await page.waitForSelector("html[data-ready=true]");
};
try {
  await check(
    "Home: one active experience, concise global navigation, consumer language",
    async () => {
      await go();
      assert(
        (await page.locator("[data-preview]").count()) === 1,
        "one active preview",
      );
      assert(
        (await page.locator(".nav a").count()) === 2,
        "two global menu items",
      );
      const text = await page.locator("main").innerText();
      assert(
        !/타일|엔진 계산|가상 처리량/.test(text),
        "no developer vocabulary on home",
      );
      assert(
        await page.locator("[data-entry=mac] h2").isVisible(),
        "MacBook is a section with a heading",
      );
      assert(
        (await page.locator("[data-entry=mac] .mac-illustration").count()) ===
          1,
        "product-led guide entry",
      );
    },
  );
  await check(
    "Home tabs: arrows, Home/End, one Tab stop and actual unmounting",
    async () => {
      await page.locator("#tab-gpu").focus();
      await page.keyboard.press("ArrowRight");
      assert(
        (await page.locator("#tab-cpu").getAttribute("aria-selected")) ===
          "true",
        "right selects CPU",
      );
      assert(
        (await page.locator(".experience-panel canvas.scene").count()) === 0,
        "GPU canvases removed",
      );
      assert(
        (await page.locator(".experience-panel canvas.tiles").count()) === 2,
        "CPU mounts",
      );
      await page.keyboard.press("End");
      assert(
        (await page.locator("#tab-storage").getAttribute("aria-selected")) ===
          "true",
        "End selects storage",
      );
      await page.keyboard.press("Home");
      assert(
        (await page.locator("#tab-gpu").getAttribute("aria-selected")) ===
          "true",
        "Home selects GPU",
      );
      assert(
        (await page.locator('.starter-tabs [tabindex="0"]').count()) === 1,
        "one Tab stop",
      );
      assert(
        (await page.locator(".experience-panel canvas.scene").count()) === 2,
        "GPU remounts",
      );
    },
  );
  await check(
    "Scene keyboard: focusable canvases, synchronized input, no arrow-key hijack on tabs",
    async () => {
      await page.locator(".scene").first().focus();
      await page.keyboard.down("KeyW");
      await page.waitForTimeout(150);
      await page.keyboard.up("KeyW");
      const before = await page.evaluate(() => window.__simbly.preview());
      assert(before.inputEvents >= 2, "keyboard input logged");
      assert(
        new Set(before.lanes.map((l) => l.inputFingerprint)).size === 1,
        "both scenes share input",
      );
      await page.locator("#tab-gpu").focus();
      await page.keyboard.press("ArrowLeft");
      assert(
        (await page.locator("#tab-storage").getAttribute("aria-selected")) ===
          "true",
        "left arrow changes tab",
      );
    },
  );
  await check(
    "Motion: pause actually stops frame collection; resume works",
    async () => {
      await page.click("#tab-gpu");
      await page.waitForTimeout(250);
      await page.click("[data-action=pv-gpu-pause]");
      const a = await page.evaluate(() => window.__simbly.preview());
      await page.waitForTimeout(250);
      const b = await page.evaluate(() => window.__simbly.preview());
      assert(
        a.paused && a.rafSamples === b.rafSamples,
        "paused frames stay frozen",
      );
      await page.click("[data-action=pv-gpu-pause]");
      await page.waitForTimeout(250);
      assert(
        !(await page.evaluate(() => window.__simbly.preview())).paused,
        "resumed",
      );
    },
  );
  await check(
    "Radio groups: arrow-key selection in the preview and MacBook options",
    async () => {
      await page.locator(".pv-act [role=radio][data-value=fps]").focus();
      await page.keyboard.press("ArrowRight");
      assert(
        (await page
          .locator(".pv-act [role=radio][data-value=latency]")
          .getAttribute("aria-checked")) === "true",
        "preview radio arrow",
      );
      await go("#/mac");
      const radio = page.locator("[data-group=memory] [role=radio]").first();
      await radio.focus();
      await page.keyboard.press("ArrowRight");
      assert(
        (await page
          .locator("[data-group=memory] [role=radio]")
          .nth(1)
          .getAttribute("aria-checked")) === "true",
        "MacBook radio arrow",
      );
      assert(
        (await page
          .locator('[data-group=memory] [role=radio][tabindex="0"]')
          .count()) === 1,
        "one MacBook Tab stop",
      );
    },
  );
  await check(
    "Theme: explicit light/dark choice persists across reload and respects contrast roles",
    async () => {
      await go();
      await page.click("#theme");
      assert(
        (await page.locator("html").getAttribute("data-theme")) === "dark",
        "dark toggle",
      );
      await page.reload();
      await page.waitForSelector("html[data-ready=true]");
      assert(
        (await page.locator("html").getAttribute("data-theme")) === "dark",
        "dark persisted",
      );
      assert(
        (await page.locator("#theme").getAttribute("aria-pressed")) === "true",
        "dark announced",
      );
      await page.click("#theme");
      assert(
        (await page.locator("html").getAttribute("data-theme")) === "light",
        "light toggle",
      );
    },
  );
  await check(
    "Compare: labeled results precede optional replay; selections persist to My Specs",
    async () => {
      await go("#/compare/cpu");
      const positions = await page.evaluate(() => ({
        table: document
          .querySelector("[data-table=cpu]")
          .getBoundingClientRect().top,
        replay: document
          .querySelector("[data-section=replay]")
          .getBoundingClientRect().top,
      }));
      assert(positions.table < positions.replay, "results first");
      assert(
        !(await page.locator("[data-section=replay]").getAttribute("open")),
        "replay initially collapsed",
      );
      await page.check('[data-enough=cmp-cpu] input[data-value="1.5"]');
      await page.click("[data-action=to-my-specs]");
      assert(
        (
          await page
            .locator("[data-section=demo1] [data-summary=cpu]")
            .innerText()
        ).includes("1.5"),
        "choice retained",
      );
      assert(
        (await page.locator("[data-action=to-my-specs]").count()) === 0,
        "My Specs omits its own navigation button",
      );
      assert(
        (await page.locator("[data-action=export-summary]").count()) === 1,
        "summary export remains available",
      );
    },
  );
  await check(
    "Reduced motion: drawn still frame, no autoplay, keyboard can start the experience",
    async () => {
      const c = await browser.newContext({
        reducedMotion: "reduce",
        viewport: { width: 1280, height: 800 },
      });
      const p = await c.newPage();
      await p.goto(url);
      await p.waitForSelector("html[data-ready=true]");
      await p.waitForTimeout(250);
      assert(
        await p.evaluate(() => window.__simbly.preview().paused),
        "no autoplay",
      );
      const pixels = await p
        .locator(".scene")
        .first()
        .evaluate(
          (c) =>
            new Set(
              c.getContext("2d").getImageData(0, 0, c.width, c.height).data,
            ).size,
        );
      assert(pixels > 5, "still frame is drawn");
      await p.locator(".scene").first().focus();
      await p.keyboard.down("KeyW");
      await p.waitForTimeout(100);
      await p.keyboard.up("KeyW");
      assert(
        !(await p.evaluate(() => window.__simbly.preview().paused)),
        "keyboard resumes",
      );
      assert(
        (await p.evaluate(() => window.__simbly.preview().inputEvents)) >= 2,
        "keyboard events retained",
      );
      await c.close();
    },
  );
  await check(
    "390px touch: real Chromium touch drag changes both scenes from one input",
    async () => {
      const c = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const p = await c.newPage();
      await p.goto(url);
      await p.waitForSelector("html[data-ready=true]");
      const canvas = p.locator(".scene").first();
      await canvas.scrollIntoViewIfNeeded();
      const b = await canvas.boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      const cdp = await c.newCDPSession(p);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y }],
      });
      for (let i = 1; i <= 5; i++)
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + i * 8, y: y - i * 3 }],
        });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      const s = await p.evaluate(() => window.__simbly.preview());
      assert(s.inputEvents >= 2, "touch events logged");
      assert(
        new Set(s.lanes.map((l) => l.inputFingerprint)).size === 1,
        "synchronized touch",
      );
      await p.locator("#tab-memory").tap();
      const visible = await p.locator(".experience-panel").evaluate((el) => ({
        top: el.getBoundingClientRect().top,
        preview: el.dataset.preview,
        focused: document.activeElement === el,
      }));
      assert(
        visible.preview === "memory" &&
          visible.top >= 68 &&
          visible.top < 150 &&
          visible.focused,
        "tab change returns the new experience to view",
      );
      await c.close();
    },
  );
  await check(
    "Review gallery: desktop, mobile, theme and supplementary Compare screenshots load",
    async () => {
      await page.goto(
        pathToFileURL(join(ROOT, "v3/results/design/index.html")).href,
      );
      for (const [screen, theme, size, extent] of [
        ["starter", "dark", "390", "viewport"],
        ["mac", "light", "1440", "full"],
        ["compare-gpu", "dark", "768", "full"],
      ]) {
        await page.selectOption("#screen", screen);
        await page.selectOption("#theme", theme);
        await page.selectOption("#size", size);
        if (screen === "starter") await page.selectOption("#extent", extent);
        const expected = `${screen}-${theme}-${size}${screen === "starter" && extent === "viewport" ? "-viewport" : ""}.png`;
        await page.waitForFunction((name) => {
          const i = document.getElementById("after-image");
          return i.src.endsWith(name) && i.complete && i.naturalWidth > 0;
        }, expected);
        assert(
          await page.locator("#selected").innerText(),
          "selected screen described",
        );
      }
    },
  );
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
results.push({
  name: "No page or console errors",
  status: errors.length ? "FAIL" : "PASS",
  errors,
});
const out = {
  run: new Date().toISOString(),
  pass: results.filter((r) => r.status === "PASS").length,
  fail: results.filter((r) => r.status === "FAIL").length,
  results,
};
writeFileSync(
  join(ROOT, "v3/results/design/interactions.json"),
  JSON.stringify(out, null, 2),
);
console.log(`${out.pass} passed, ${out.fail} failed`);
if (out.fail) process.exitCode = 1;
