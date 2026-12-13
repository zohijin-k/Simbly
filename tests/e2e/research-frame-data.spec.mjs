import { test, expect } from "@playwright/test";
import { open } from "./support.mjs";

test("연구 프레임 검증은 실제 화면에 게시된 측정 데이터와 입력 지문을 읽는다",async({page})=>{
  await open(page,"#/studio/frame-experience");
  const stage=page.locator(".frame-stage");
  await expect.poll(async()=>{
    const value=await stage.getAttribute("data-frame-stats");
    return Boolean(value&&JSON.parse(value).display);
  },{timeout:15000}).toBe(true);
  const stats=JSON.parse(await stage.getAttribute("data-frame-stats"));
  expect(stats.lanes.length).toBeGreaterThanOrEqual(2);
  expect(stats.lanes.every(l=>l.condition.id&&l.stats)).toBe(true);
  const seq=JSON.parse(await stage.getAttribute("data-sequence"));
  expect(seq.view).toBe("side");
  expect(seq.appliedFingerprint).toBeTruthy();
});

test("장면이 오래 실행되어도 측정 데이터를 계속 게시한다", async ({ page }) => {
  // 화면 갱신을 초당 240번으로 정해, 보관 한도(600회)를 넘는 갱신을 몇 초 안에 지나간다.
  await page.addInitScript(() => {
    const interval = 1000 / 240;
    let next = 0;
    let last = -Infinity;
    window.requestAnimationFrame = (callback) => {
      const real = performance.now();
      if (real - last > 250) next = real + interval;
      const at = next;
      next += interval;
      return setTimeout(() => {
        last = performance.now();
        callback(at);
      }, Math.max(0, at - real));
    };
    window.cancelAnimationFrame = (id) => clearTimeout(id);
  });
  await open(page, "#/studio/frame-experience");
  const stage = page.locator(".frame-stage");
  const published = async () => JSON.parse((await stage.getAttribute("data-frame-stats")) ?? "{}");
  // 갱신 간격 기록은 최근 600회만 보관한다. 한도에 닿은 뒤에도 게시가 이어져야 한다.
  await expect.poll(async () => (await published()).rafSamples, { timeout: 30_000 }).toBe(600);
  const at = (await published()).t;
  await expect.poll(async () => (await published()).t, { timeout: 15_000 }).toBeGreaterThan(at);

  // 한도를 넘긴 뒤에 넣은 입력도 게시된 데이터에 나타난다.
  const before = (await published()).inputEvents;
  await stage.locator("canvas.scene").first().focus();
  await page.keyboard.down("KeyA");
  await page.keyboard.up("KeyA");
  await expect.poll(async () => (await published()).inputEvents, { timeout: 15_000 }).toBe(before + 2);
  await expect
    .poll(async () => (await published()).lanes.every((l) => l.stats.inputLatencySamples === before + 2), { timeout: 15_000 })
    .toBe(true);
});
