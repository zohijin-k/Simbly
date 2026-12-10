// 연구 화면 파일을 받지 못하면 '다시 시도' 화면을 보여 주고, 다시 시도하면 정상으로 열린다.
import { test, expect } from "@playwright/test";
import { open } from "./support.mjs";

test.use({ viewport: { width: 1494, height: 948 } });

test("연구 화면 모듈을 막으면 다시 시도 화면이 뜨고, 풀면 다시 열린다", async ({ page }) => {
  const blocked = "**/views/simulations.js*";
  await page.route(blocked, (route) => route.abort());
  await open(page, "#/simulations");
  await expect(page.getByRole("heading", { level: 1, name: "화면을 불러오지 못했습니다" })).toBeVisible();
  const retry = page.getByRole("button", { name: "다시 시도" });
  await expect(retry).toBeVisible();

  await page.unroute(blocked);
  await retry.click();
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  await expect(page.getByRole("heading", { level: 1, name: "화면을 불러오지 못했습니다" })).toHaveCount(0);
  await expect(page.locator("main h1")).toBeVisible();
});

test("연구 화면 전용 스타일은 첫 화면에서 받지 않고, 연구 화면을 열 때 받는다", async ({ page }) => {
  const css = [];
  page.on("request", (r) => { if (r.url().includes(".css")) css.push(new URL(r.url()).pathname); });
  await open(page, "#/studio/memory");
  expect(css.some((p) => p.endsWith("/css/research.css"))).toBe(false);
  await page.evaluate(() => (location.hash = "#/simulations"));
  await expect(page.locator("main h1")).toHaveText("연구 시뮬레이션");
  expect(css.filter((p) => p.endsWith("/css/research.css"))).toHaveLength(1);
  await expect(page.locator('link[rel="stylesheet"][href*="css/research.css"]')).toHaveCount(1);
});

test("연구 화면 스타일을 받지 못해도 다시 시도 화면이 뜬다", async ({ page }) => {
  const blocked = "**/css/research.css*";
  await page.route(blocked, (route) => route.abort());
  await open(page, "#/lab");
  await expect(page.getByRole("heading", { level: 1, name: "화면을 불러오지 못했습니다" })).toBeVisible();
  await page.unroute(blocked);
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  await expect(page.getByRole("heading", { level: 1, name: "화면을 불러오지 못했습니다" })).toHaveCount(0);
});

test("연구 시뮬레이션의 근거 설명은 한국어로 표시하고 근거 분류는 유지한다", async ({ page }) => {
  await open(page, "#/simulations");
  const summaries = page.locator(".sim-row");
  await expect(summaries).toHaveCount(4);
  await expect(page.locator(".sim-table")).not.toContainText(/\((Illustrative|Measured|Modeled|Unknown)\)/);
  await expect(page.locator('[data-sim="frame-experience"]')).toContainText("조건은 예시");
  await expect(page.locator('[data-sim="render-job"]')).toContainText("기준 기기 실측, 검증된 모델, 예시 사양팩, 미확인");
  for (const cls of ["Illustrative", "Measured", "Modeled", "Unknown"])
    await expect(page.locator(`[aria-label="근거 표시"] [data-class="${cls}"]`)).toBeVisible();
  await open(page, "#/studio/render-job");
  await expect(page.locator("main")).not.toContainText(/\((Illustrative|Measured|Modeled|Unknown)\)/);
});
