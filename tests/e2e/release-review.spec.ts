import { test, expect } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
const root = "docs/testing/phase7/screenshots";
test("release screen review captures actual fixture flows at desktop and mobile widths", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  mkdirSync(root, { recursive: true });
  const fixture = JSON.parse(
    readFileSync("datasets/fixtures/hardware.json", "utf8"),
  );
  const r = await request.post("/api/v1/builds", {
    data: {
      schemaVersion: "1.0.0",
      name: "Release review · Fixture " + crypto.randomUUID().slice(0, 8),
      components: fixture.scenarios.valid,
    },
  });
  expect(r.status()).toBe(201);
  const b = await r.json();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Build your PC. Before you buy it." }),
  ).toBeVisible();
  await page.screenshot({ path: `${root}/landing.png`, fullPage: true });
  await page.goto("/#builds");
  await page.getByRole("button", { name: b.build.name, exact: true }).click();
  await expect(page.getByTestId("row-CPU")).toContainText("Lab CPU A");
  await expect(page.getByTestId("COMP-01")).toContainText("Compatible");
  const reviewed: any[] = [];
  for (const [label, file] of [
    ["Builder", "studio"],
    ["Simulation", "simulation"],
    ["What-if · 비교", "what-if"],
    ["Optimize", "optimize"],
    ["Assembly", "assembly"],
  ]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    if (file === "assembly")
      await expect(
        page.getByRole("region", { name: "가상 조립 및 공간 분석" }),
      ).toContainText("현재 Fixture는 시각화용 개략도입니다.");
    if (file === "assembly") {
      await page
        .getByRole("button", { name: "시점 초기화", exact: true })
        .hover();
      const scan = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      writeFileSync(
        "docs/testing/phase7/assembly-accessibility.json",
        JSON.stringify(
          {
            violations: scan.violations,
            incomplete: scan.incomplete.length,
            hoveredCameraReset: true,
          },
          null,
          2,
        ),
      );
      expect(scan.violations).toEqual([]);
    }
    await page.screenshot({ path: `${root}/${file}.png`, fullPage: true });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    reviewed.push({
      screen: file,
      data: "Authored fixture; not real hardware",
      layoutWidths: [1440, 390],
    });
  }
  await page.getByRole("button", { name: "Builder", exact: true }).click();
  await page.getByRole("button", { name: "CPU 교체", exact: true }).click();
  await page.screenshot({ path: `${root}/part-selector.png`, fullPage: true });
  await page.keyboard.press("Escape");
  for (const [label, file] of [
    ["Explore", "explore"],
    ["My Builds", "my-builds"],
    ["Guide", "guide"],
  ]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.screenshot({ path: `${root}/${file}.png`, fullPage: true });
    const scan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    reviewed.push({
      screen: file,
      violations: scan.violations.map((v) => v.id),
      incomplete: scan.incomplete.length,
    });
    expect(scan.violations).toEqual([]);
  }
  writeFileSync(
    "docs/testing/phase7/screen-review.json",
    JSON.stringify(
      {
        environment:
          "Local Chromium, developer scenario review; no external participants",
        reviewed,
      },
      null,
      2,
    ),
  );
});
