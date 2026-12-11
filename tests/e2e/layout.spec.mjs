// 주요 화면을 1494 라이트와 390 다크에서 열어 콘솔 오류와 가로 넘침이 없는지 확인한다.
import { test, expect } from "@playwright/test";
import { collectErrors, open, horizontalOverflow } from "./support.mjs";

const ROUTES = [
  "#/",
  "#/studio/memory",
  "#/studio/cpu",
  "#/studio/gpu",
  "#/studio/storage",
  "#/my-specs",
  "#/compare/memory",
  "#/compare/cpu",
  "#/compare/gpu",
  "#/compare/storage",
  "#/lab",
  "#/simulations",
  "#/study",
  "#/usability",
  "#/없는-주소",
];

for (const [width, height, colorScheme] of [
  [1494, 948, "light"],
  [390, 844, "dark"],
]) {
  test.describe(`${width} ${colorScheme}`, () => {
    test.use({ viewport: { width, height }, colorScheme });
    for (const route of ROUTES)
      test(`${route} · 콘솔 오류 0 · 가로 넘침 0`, async ({ page }) => {
        const errors = collectErrors(page);
        await open(page, route);
        await page.waitForTimeout(500); // 늦게 그리는 장면(Canvas · 지연 로딩)까지 기다린다
        if (width >= 900) {
          const footer = page.locator(".foot");
          await expect(footer).toBeInViewport({ ratio: 0.99 });
          if (route === "#/studio/memory") {
            const [footerBox, workbench] = await Promise.all([
              footer.boundingBox(),
              page.locator(".work-card").boundingBox(),
            ]);
            const gap = footerBox.y - workbench.y - workbench.height;
            expect(gap).toBeGreaterThanOrEqual(0);
            expect(gap).toBeLessThanOrEqual(8);
          }
        }
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      });

    test("메모리 설정 창 · 콘솔 오류 0 · 가로 넘침 0", async ({ page }) => {
      const errors = collectErrors(page);
      await open(page, "#/studio/memory");
      await page.locator(".memory-demand-shortcut").click();
      const dialog = page.locator("dialog[open]");
      await expect(dialog).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(page.locator(".memory-demand-shortcut")).toBeFocused();
      expect(errors).toEqual([]);
    });
  });
}
