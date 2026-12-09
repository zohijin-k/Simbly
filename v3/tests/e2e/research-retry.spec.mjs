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
