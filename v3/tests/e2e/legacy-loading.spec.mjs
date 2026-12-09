// 예전 MacBook 구성 기록 호환 코드는 예전 기록이 있을 때나 그 값이 필요할 때만 불러온다.
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { validateMacCatalog, makeMacModel, normalizeMacPicks } from "../../engine/configuration/catalog.mjs";
import { loadMacOptions, macSelections } from "../../engine/experience.mjs";
import { open, STORE_KEY } from "./support.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const LEGACY = /macbook-(catalog|options)\.json|\/solver\.mjs|configuration\/experience\.mjs|mac-models\.js|configuration-history\.js/;

test.use({ viewport: { width: 1494, height: 948 } });

const watch = (page) => {
  const urls = [];
  page.on("request", (r) => urls.push(r.url()));
  return urls;
};

test("예전 기록이 없으면 MacBook 데이터·구성 계산을 첫 화면과 네 체험에서 불러오지 않는다", async ({ page }) => {
  const urls = watch(page);
  for (const hash of ["#/", "#/studio/memory", "#/studio/cpu", "#/studio/gpu", "#/studio/storage", "#/my-specs", "#/compare/memory"]) {
    await open(page, hash);
  }
  expect(urls.filter((u) => LEGACY.test(u))).toEqual([]);
});

test("예전 MacBook 선택이 저장돼 있으면 시작할 때 불러와 검사한다", async ({ page }) => {
  await page.addInitScript(([key]) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem(key, JSON.stringify({ service: { mac: { modelId: "air13-m5", picks: {} } } }));
      sessionStorage.setItem("seeded", "1");
    }
  }, [STORE_KEY]);
  const urls = watch(page);
  await open(page, "#/");
  expect(urls.some((u) => /macbook-catalog\.json/.test(u))).toBe(true);
  expect(urls.some((u) => /\/solver\.mjs/.test(u))).toBe(false);
});

test("상세 비교의 기록 파일은 예전처럼 MacBook 기본 선택(macPicks)을 담는다", async ({ page }) => {
  const template = loadMacOptions(read("data/service/macbook-options.json"));
  const catalog = validateMacCatalog(read("data/service/macbook-catalog.json"));
  const model = makeMacModel(template, catalog.models.find((m) => m.id === "air13-m5"));
  const expected = macSelections(model, normalizeMacPicks(model, {}, loadMacOptions(read("data/service/macbook-options.json"))));
  // 기준을 하나 고른 기록(MacBook 선택은 없음)에서 내보낸다.
  await page.addInitScript(([key]) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem(key, JSON.stringify({ service: { choices: { cpu: { complexity: "normal", multiplier: 1.5, compared: [1, 1.5, 2] } } } }));
      sessionStorage.setItem("seeded", "1");
    }
  }, [STORE_KEY]);
  await open(page, "#/compare/cpu");
  await page.locator("details.comparison-saved > summary").click();
  const download = page.waitForEvent("download");
  await page.locator("[data-action='export-summary']").click();
  const file = JSON.parse(readFileSync(await (await download).path(), "utf8"));
  expect(file.macPicks).toEqual(expected);
  expect(file.macPicks.length).toBeGreaterThan(0);
});
