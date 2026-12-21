import { display } from "./display.mjs";
// 예전 형식 · 깨진 저장 기록을 넣고 열었을 때, 읽을 수 있는 기록은 그대로 열고 원본은 복구용 사본으로 남기는지 확인한다.
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { validateMacCatalog, makeMacModel, normalizeMacPicks } from "../../engine/configuration/catalog.mjs";
import { loadMacOptions, cpuComparison, gpuSteps } from "../../engine/experience.mjs";
import { makeConfigurationRecord } from "../../engine/configuration/records.mjs";
import { config, collectErrors, open, waitRoute, STORE_KEY } from "./support.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const catalog = validateMacCatalog(read("data/service/macbook-catalog.json"));
const template = loadMacOptions(read("data/service/macbook-options.json"));

test.use({ viewport: { width: 1494, height: 948 } });

const seed = (page, raw) =>
  page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("seeded", "1");
      }
    },
    [STORE_KEY, raw],
  );
const recoveryCopies = (page) =>
  page.evaluate((key) => {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(`${key}.recovery.`)) out.push(localStorage.getItem(k));
    }
    return out;
  }, STORE_KEY);

/** MacBook 구성 기능이 있던 때의 기록: selectionProfile · visited · 모델별 옵션 필드가 없고, 구성 기록이 있다. */
function legacyRecord() {
  const mac = makeMacModel(template, catalog.models.find((m) => m.id === "air13-m5"));
  const picks = normalizeMacPicks(mac, {});
  const service = {
    cpu: { complexity: "detailed", multipliers: [1, 2], runs: 3 },
    gpu: { lanes: [{ fps: 60, latencyMs: 0, pacing: "steady" }, { fps: 30, latencyMs: 0, pacing: "steady" }], pair: "fps", view: "side" },
    memory: { workspace: { open: ["browser", "docs"], data: [], overrides: {} }, focusCap: null },
    storage: { lib: ["apps", "photos"], copy: "video", capacityGb: 512, extraCap: null },
    choices: {
      cpu: { complexity: "detailed", multiplier: 2, compared: [1, 2] },
      memory: { capacityGb: 16, workspace: { open: ["browser", "docs"], data: [], overrides: {} } },
      storage: { capacityGb: 512, lib: ["apps", "photos"], copy: { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] } },
    },
    mac: { modelId: "air13-m5", picks },
  };
  service.configuration = {
    records: [makeConfigurationRecord(service, { id: "legacy-a", createdAt: "2026-11-30T10:00:00.000Z" })],
    archive: [],
  };
  return { simulation: null, specs: [], experienced: ["cpu"], goals: {}, service };
}

test("예전 형식 기록: 경고 없이 열고 기준과 보관 데이터를 그대로 유지한다", async ({ page }) => {
  const errors = collectErrors(page);
  const legacy = legacyRecord();
  await seed(page, JSON.stringify(legacy));
  await open(page, "#/my-specs");
  await expect(page.locator(".storage-notice")).toBeHidden();
  const seconds = cpuComparison(config, { complexity: "detailed", multipliers: [1, 2] }).rows.find((r) => r.multiplier === 2).seconds;
  await expect(page.locator('li[data-summary="cpu"]')).toContainText(`${seconds.toFixed(2)}초`);
  await expect(page.locator('li[data-summary="memory"]')).toContainText("16GB");
  await expect(page.locator('li[data-summary="storage"]')).toContainText("512GB · 1500 MB/s");
  // 화면을 옮겨 저장이 일어난 뒤에도 MacBook 선택과 구성 기록은 지워지지 않는다.
  await page.locator('li[data-summary="cpu"] a[href="#/studio/cpu"]').click();
  await expect(page.locator('[data-steps="cpu"] [data-step-result]')).toHaveText(
    `저장된 기준: ${seconds.toFixed(2)}초 (2배 빠른 처리)`,
  );
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE_KEY);
  expect(saved.service.mac.modelId).toBe("air13-m5");
  expect(saved.service.mac.picks).toEqual(legacy.service.mac.picks);
  expect(saved.service.configuration.records.map((r) => r.id)).toEqual(["legacy-a"]);
  expect(saved.service.choices).toEqual(legacy.service.choices);
  expect(await recoveryCopies(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("비교 항목을 알 수 없는 예전 GPU 기준은 표시하고 새 선택 이후에도 원본을 보존한다", async ({ page }) => {
  await display(page, 60);
  const legacy = legacyRecord();
  const oldGpu = { lane: config.gpu.pairs.pacing.lanes[1] };
  legacy.service.choices.gpu = oldGpu;
  await seed(page, JSON.stringify(legacy));
  await open(page, "#/my-specs");
  const item = page.locator('[data-gpu-criterion="unknown"]');
  await expect(item).toContainText("항목 미상");
  await expect(item).toContainText("45 fps · 불규칙");
  await item.getByRole("link", { name: "체험으로 돌아가기" }).click();
  // 단계로 찾기에서 새 기준(부드러움 1단계)을 남겨도 항목 미상 기록은 그대로다.
  for (const answer of ["ok", "bad"]) {
    await page.locator('[data-action="demo"]').click();
    const button = page.locator(`[data-steps="gpu"] [data-answer="${answer}"]`);
    await expect(button).toBeEnabled();
    await button.click();
  }
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE_KEY);
  const fps = gpuSteps(config, "fps");
  expect(saved.service.choices.gpu).toEqual({ fps: { lane: fps[0], compared: fps }, unknown: oldGpu });
  expect(await recoveryCopies(page)).toEqual([]);
});

test("깨진 기록: 안전한 상태로 열고 원본 바이트를 복구용 사본과 내려받기로 남긴다", async ({ page }) => {
  const raw = '{"service": {"choices": {"cpu": ';
  await seed(page, raw);
  await open(page, "#/");
  const notice = page.locator(".storage-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("원본 기록은 복구용 사본으로 보존합니다");
  expect(await recoveryCopies(page)).toEqual([raw]);
  const download = page.waitForEvent("download");
  await notice.getByRole("button", { name: "복구용 원본 내려받기" }).click();
  const file = await (await download).path();
  expect(readFileSync(file, "utf8")).toBe(raw);
});

test("일부만 잘못된 기록: 읽을 수 있는 기준은 남기고, 원본은 사본으로 보존한다", async ({ page }) => {
  const legacy = legacyRecord();
  legacy.service.gpu = "60fps"; // 형식이 다른 설정
  legacy.service.choices.memory.workspace.open = ["browser", "없는-앱"]; // 지금 데이터에 없는 앱
  const raw = JSON.stringify(legacy);
  await seed(page, raw);
  await open(page, "#/my-specs");
  await expect(page.locator(".storage-notice")).toBeVisible();
  await expect(page.locator('li[data-summary="cpu"]')).not.toHaveAttribute("data-pending", "true");
  await expect(page.locator('li[data-summary="memory"]')).toHaveAttribute("data-pending", "true");
  expect(await recoveryCopies(page)).toContain(raw);
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE_KEY);
  expect(saved.service.choices.cpu).toEqual(legacy.service.choices.cpu);
  expect(saved.service.configuration.records.map((r) => r.id)).toEqual(["legacy-a"]);
});

test("비정상 숫자가 저장된 기록: 네 체험과 작업과 기준을 오류 없이 열고, 원본은 사본으로 남긴다", async ({ page }) => {
  const errors = collectErrors(page);
  const legacy = legacyRecord();
  legacy.service.storage.capacityGb = "__INF__"; // JSON의 1e309는 Infinity로 읽힌다
  legacy.service.storage.extraCap = -1;
  legacy.service.memory.focusCap = 0;
  legacy.service.choices.memory.capacityGb = "16";
  legacy.service.choices.storage.copy.sizeGb = "__INF__";
  const raw = JSON.stringify(legacy).replaceAll('"__INF__"', "1e309");
  await seed(page, raw);
  await open(page, "#/my-specs");
  await expect(page.locator(".storage-notice")).toBeVisible();
  await expect(page.locator('li[data-summary="cpu"]')).not.toHaveAttribute("data-pending", "true");
  for (const hash of ["#/studio/memory", "#/studio/storage", "#/studio/cpu", "#/studio/gpu", "#/my-specs"]) {
    await page.evaluate((h) => (location.hash = h), hash);
    await waitRoute(page, hash);
  }
  expect(await recoveryCopies(page)).toContain(raw);
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE_KEY);
  expect(saved.service.storage.capacityGb).toBe(512);
  expect(saved.service.choices.cpu).toEqual(legacy.service.choices.cpu);
  expect(errors).toEqual([]);
});
