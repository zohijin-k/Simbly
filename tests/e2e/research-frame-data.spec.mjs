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
