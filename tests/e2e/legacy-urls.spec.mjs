// Old published addresses keep their exact client-side fragments across the move.
import { test, expect } from "@playwright/test";
import { collectErrors } from "./support.mjs";

const routes = [
  ["#/", false],
  ["#/studio/memory", false], ["#/studio/cpu", false],
  ["#/studio/gpu", false], ["#/studio/storage", false],
  ["#/my-specs", false], ["#/compare/memory", false],
  ["#/compare/cpu", false], ["#/compare/gpu", false],
  ["#/compare/storage", false],
  ["#/lab", true], ["#/simulations", true], ["#/packs", true],
  ["#/study", true], ["#/usability", true],
  ["#/studio/render-job", true], ["#/studio/frame-experience", true],
  ["#/studio/dev-build", true], ["#/studio/blender-render", true],
  ["#/compare/render-job", true],
];
for (const [hash, research] of routes) {
  test(`예전 공개 주소 ${hash} · 같은 화면으로 연결`, async ({page}) => {
    const errors = collectErrors(page);
    await page.goto("/v3/web/" + hash);
    const path = research ? "/research/index.html" : "/web/";
    // The original packs route without a simulation has always returned to
    // the research simulation list. Assert the settled destination, not its
    // transient hash during startup.
    const expectedHash = hash === "#/packs" ? "#/simulations" : hash;
    await page.waitForURL(u => u.pathname === path && u.hash === expectedHash);
    await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
    await expect(page.locator("main h1").first()).toBeVisible();
    if(hash==="#/packs") await expect(page.locator("main h1")).toHaveText("연구 시뮬레이션");
    await expect(page.getByRole("heading", {name: "데이터를 불러오지 못했습니다"})).toHaveCount(0);
    await expect(page.getByRole("heading", {name: "화면을 불러오지 못했습니다"})).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
test("예전 공개 주소의 미리보기 쿼리와 해시 보존", async ({page}) => {
  await page.goto("/v3/web/?preview=creator#/my-specs");
  await page.waitForURL(u => u.pathname === "/web/" && u.hash === "#/my-specs" && u.search === "?preview=creator");
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  await expect(page.locator(".preview-notice")).toBeVisible();
});
