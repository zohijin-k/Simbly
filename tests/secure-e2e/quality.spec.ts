import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
const evidence = process.env.SIMBLY_EVIDENCE_DIR || "docs/testing/phase7";
test("production frontend keyboard, mobile, accessibility and measured local load", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.__quality = { lcp: 0, cls: 0, events: [] };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__quality.lcp = e.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as any)
        if (!e.hadRecentInput) w.__quality.cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    try {
      new PerformanceObserver((l) =>
        w.__quality.events.push(
          ...l
            .getEntries()
            .map((e) => ({ duration: e.duration, name: e.name })),
        ),
      ).observe({
        type: "event",
        buffered: true,
        durationThreshold: 16,
      } as any);
    } catch {}
  });
  const start = performance.now();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const scans = [];
  scans.push({
    screen: "landing",
    results: await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze(),
  });
  await page.getByRole("button", { name: "Studio", exact: true }).click();
  await expect(page.getByLabel("카탈로그 선택")).toBeVisible();
  await page.getByLabel("계정과 공유", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  scans.push({
    screen: "account-dialog",
    results: await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze(),
  });
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("계정과 공유", { exact: true })).toBeFocused();
  const layouts = [];
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    layouts.push(
      await page.evaluate(() => ({
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      })),
    );
    expect(layouts.at(-1)!.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `${evidence}/studio-${width}.png`,
      fullPage: true,
    });
  }
  await expect(page.getByLabel("계정과 공유", { exact: true })).toBeVisible();
  await page.getByLabel("계정과 공유", { exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("다크 모드", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#save-build")).toHaveCSS(
    "background-color",
    "rgb(229, 129, 91)",
  );
  scans.push({
    screen: "studio-mobile-dark",
    results: await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze(),
  });
  await page.screenshot({
    path: `${evidence}/studio-dark.png`,
    fullPage: true,
  });
  const metrics = await page.evaluate(() => ({
    ...(window as any).__quality,
    navigation: performance
      .getEntriesByType("navigation")
      .map((e) => e.toJSON()),
    resources: performance
      .getEntriesByType("resource")
      .filter((e: any) => e.name.includes(".js"))
      .map((e: any) => ({
        name: new URL(e.name).pathname,
        transferSize: e.transferSize,
        decodedBodySize: e.decodedBodySize,
      })),
  }));
  const api = await page.evaluate(async () => {
    const result: any[] = [];
    const session = await (await fetch("/api/v1/auth/session")).json();
    const meta = await (await fetch("/api/v1/data/metadata")).json();
    for (const concurrency of [1, 4, 8]) {
      let index = 0;
      const worker = async () => {
        for (;;) {
          const i = index++;
          if (i >= 24) return;
          const at = performance.now();
          const r = await fetch(
            "/api/v1/catalog/search?version=" +
              encodeURIComponent(meta.catalog.version) +
              "&q=ASUS&pageSize=5",
          );
          await r.text();
          result.push({
            scenario: "search",
            concurrency,
            status: r.status,
            durationMs: performance.now() - at,
          });
        }
      };
      await Promise.all(Array.from({ length: concurrency }, worker));
    }
    for (let i = 0; i < 8; i++) {
      const at = performance.now();
      const r = await fetch("/api/v1/builds", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": session.csrfToken,
        },
        body: JSON.stringify({
          schemaVersion: "1.0.0",
          name: "Load test " + i,
          components: [],
        }),
      });
      await r.text();
      result.push({
        scenario: "build-save",
        concurrency: 1,
        status: r.status,
        durationMs: performance.now() - at,
      });
    }
    return result;
  });
  fs.mkdirSync(evidence, { recursive: true });
  const violations = scans.flatMap((s) =>
    s.results.violations.map((v) => ({
      screen: s.screen,
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => ({
        target: n.target,
        summary: n.failureSummary,
      })),
    })),
  );
  fs.writeFileSync(
    `${evidence}/accessibility.json`,
    JSON.stringify(
      {
        environment:
          "Local production Next.js + actual Chromium; WCAG 2.1 A/AA automated subset",
        scans: scans.map((s) => ({
          screen: s.screen,
          passes: s.results.passes.length,
          incomplete: s.results.incomplete.length,
        })),
        violations,
        layouts,
        keyboard: { dialogOpen: true, escape: true, focusRestored: true },
        manualScreenReader: "Not performed",
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(
    `${evidence}/performance.json`,
    JSON.stringify(
      {
        environment:
          "Local unthrottled production frontend and loopback real API/PostgreSQL; not capacity/SLA",
        elapsedMs: performance.now() - start,
        browser: metrics,
        requests: api,
        inp: "No representative field INP measurement; event durations retained only",
      },
      null,
      2,
    ),
  );
  expect(violations).toEqual([]);
  expect(api.every((r) => r.status < 400)).toBe(true);
});
