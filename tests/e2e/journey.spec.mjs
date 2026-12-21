import { display } from "./display.mjs";
// 네 체험을 끝까지 진행하고 기준을 고른 뒤, 작업과 기준에서 다시 열어 같은 조건으로 돌아오는지 확인한다.
// 화면에 보이는 핵심 숫자는 화면이 쓰는 엔진 함수로 다시 계산해 비교한다.
import { test, expect } from "@playwright/test";
import {
  cpuComparison,
  gpuComparison,
  gpuSteps,
  memoryComparison,
  storageUsage,
  copyComparison,
  experienceSummary,
} from "../../engine/experience.mjs";
import { config, collectErrors, open, waitRoute, stored, pick } from "./support.mjs";

const MEMORY_OPEN = ["browser", "messenger", "photo"];
const CPU = { complexity: "normal", multipliers: [1, 1.5, 2] };
const GPU_LANES = [
  { fps: 60, latencyMs: 0, pacing: "steady" },
  { fps: 30, latencyMs: 0, pacing: "steady" },
];
const FPS_STEPS = gpuSteps(config, "fps");
const gpuPanel = (page) => page.locator('[data-steps="gpu"]');
/** GPU 단계 하나를 '움직임 보기'로 겪은 뒤 괜찮음/불편함으로 답한다. */
async function answerGpuStep(page, good) {
  await page.locator('[data-action="demo"]').click();
  const button = gpuPanel(page).locator(`[data-answer="${good ? "ok" : "bad"}"]`);
  await expect(button).toBeEnabled();
  await button.click();
}
const STORAGE = { lib: ["apps", "photos"], capacityGb: 512, copyGb: 45 };

test.use({ viewport: { width: 1494, height: 948 }, colorScheme: "light" });

test("네 체험 → 기준 선택 → 작업과 기준 → 같은 조건으로 다시 열기", async ({ page }) => {
  await display(page, 60);
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await open(page, "#/studio/memory");

  // 메모리: 사진 편집을 더 열고 24GB를 기준으로 고른다.
  await page.locator('.memory-app[data-program="photo"]').click();
  await expect(page.locator('.memory-app[data-program="photo"]')).toHaveAttribute("aria-pressed", "true");
  const memory = memoryComparison(config, { open: MEMORY_OPEN, data: [], overrides: {} });
  await expect(page.locator(".memory-number[data-total]")).toHaveText(`${memory.totalGb} GB`);
  await pick(page, 'input[name="memory-capacity"][data-capacity="24"]');
  const memoryStep = page.locator(".journey-step[data-saved='true']");
  await expect(memoryStep).toContainText("저장됨");
  await expect(memoryStep.locator("[data-action='to-next']")).toHaveText("다음: CPU 체험 →");
  expect((await stored(page)).service.choices.memory).toEqual({
    capacityGb: 24,
    workspace: expect.objectContaining({ open: MEMORY_OPEN, data: [] }),
  });
  await memoryStep.locator("[data-action='to-next']").click();
  await waitRoute(page, "#/studio/cpu");

  // CPU: 단계로 찾기 — 빠른 조건부터 한 번에 하나씩 끝까지 내보내고 답한다(2배 괜찮음, 1.5배 괜찮음, 1배 불편함).
  // 지나온 단계의 완료 시간을 엔진 계산과 비교하고, 마지막 괜찮음 단계(1.5배)가 기준으로 남는다.
  const cpu = cpuComparison(config, CPU);
  const cpuPanel = page.locator('[data-steps="cpu"]');
  const cpuSteps = [...cpu.rows].sort((a, b) => b.multiplier - a.multiplier);
  for (const [i, row] of cpuSteps.entries()) {
    const answer = cpuPanel.locator(`[data-answer="${i < 2 ? "ok" : "bad"}"]`);
    await expect(answer).toBeDisabled();
    await page.locator("[data-action='run']").click();
    await expect(answer).toBeEnabled({ timeout: 30_000 });
    await expect(
      page.locator(`[data-table="cpu"] tr[data-mult="${row.multiplier}"] td[data-seconds]`),
    ).toHaveAttribute("data-seconds", row.seconds.toFixed(2));
    await answer.click();
    await expect(cpuPanel.locator('[data-step-history] [role="listitem"]').nth(i)).toContainText(
      `${row.seconds.toFixed(2)}초`,
    );
  }
  await expect(cpuPanel.locator("[data-step-result]")).toHaveText(
    `내 기준: ${cpuSteps[1].seconds.toFixed(2)}초 (1.5배 빠른 처리)`,
  );
  expect((await stored(page)).service.choices.cpu).toEqual({
    complexity: "normal",
    multiplier: 1.5,
    compared: [1, 1.5, 2],
  });
  await cpuPanel.locator("[data-action='to-next']").click();
  await waitRoute(page, "#/studio/gpu");

  // GPU: 단계로 찾기 — 1단계 괜찮음, 2단계 불편함으로 답해 1단계를 기준으로 남긴다.
  // 지나온 두 단계의 평균 프레임 간격과 입력→프레임 시간을 엔진 계산과 비교한다.
  await answerGpuStep(page, true);
  await answerGpuStep(page, false);
  const gpu = gpuComparison(config, FPS_STEPS.slice(0, 2));
  for (const [i, row] of gpu.rows.entries()) {
    const tr = page.locator(`[data-table="gpu"] tr[data-lane="${i}"]`);
    await expect(tr).toHaveAttribute("data-interval", row.intervalMeanMs.value.toFixed(1));
    await expect(tr.locator("td[data-input-ms]")).toHaveAttribute(
      "data-input-ms",
      row.inputToFrameMedianMs.value.toFixed(0),
    );
  }
  expect((await stored(page)).service.choices.gpu.fps).toEqual({ lane: FPS_STEPS[0], compared: FPS_STEPS });
  await gpuPanel(page).locator("[data-action='to-next']").click();
  await waitRoute(page, "#/studio/storage");

  // 저장 공간: 담은 파일의 사용량, 복사 시간을 엔진 계산과 비교하고 1TB · 1,500 MB/s를 고른다.
  const usage = storageUsage(config, STORAGE.lib, STORAGE.capacityGb);
  await expect(page.locator("[data-stage='storage-fill']").locator("xpath=..").locator(".memory-number").first())
    .toHaveText(`${usage.usedGb.value} GB`);
  await pick(page, 'input[name="enough-storage-cap"][data-value="1000"]');
  await page.getByRole("tab", { name: "파일 옮기기" }).click();
  await page.locator("[data-action='copy-run']").click();
  await page.waitForFunction(
    () => [...document.querySelectorAll(".copy-lane")].every((lane) => lane.dataset.state === "done"),
    null,
    { timeout: 60_000 },
  );
  const copy = copyComparison(config, { sizeGb: STORAGE.copyGb, capacityGb: 1000, lib: STORAGE.lib });
  for (const row of copy.rows) {
    await expect(
      page.locator(`[data-table="storage"] tr[data-speed="${row.speedMBps}"] td[data-seconds]`),
    ).toHaveAttribute("data-seconds", row.seconds.toFixed(1));
    await expect(page.locator(`.copy-lane[data-speed="${row.speedMBps}"] .copy-result`)).toHaveText(
      `완료 ${row.seconds.toFixed(1)}초`,
    );
  }
  await pick(page, 'input[name="enough-storage-speed"][data-value="1500"]');
  const choices = (await stored(page)).service.choices;
  expect(choices.storage).toMatchObject({ capacityGb: 1000, lib: STORAGE.lib, copy: { sizeGb: 45, speedMBps: 1500 } });

  // 네 기준을 모두 고르면 작업과 기준으로 이어진다. 새로고침해도 기록이 남아 있어야 한다.
  const toRecords = page.locator("[data-action='to-next']").filter({ visible: true });
  await expect(toRecords).toHaveText("작업과 기준 보기 →");
  await toRecords.click();
  await waitRoute(page, "#/my-specs");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");

  const summary = experienceSummary(config, choices);
  for (const item of summary.items) {
    const entry = page.locator(`li[data-summary="${item.id}"]`);
    await expect(entry).toBeVisible();
    await expect(entry).toContainText(item.text);
    await expect(entry.locator("[data-spec-hint]")).toHaveCount(1);
  }
  // 메모리 문장은 필요한 양과 남는 양을 화면과 같은 엔진 계산으로 말한다.
  const memoryRow = memoryComparison(config, choices.memory.workspace, [24]).rows[0];
  await expect(page.locator('li[data-summary="memory"]')).toContainText(
    `고른 앱을 함께 열면 약 ${memory.totalGb}GB 필요 · 24GB면 ${memoryRow.remainingGb.value}GB 남음`,
  );
  await expect(page.locator('li[data-summary="cpu"]')).toContainText(
    `${cpu.rows.find((r) => r.multiplier === 1.5).seconds.toFixed(2)}초`,
  );

  // 다시 열기: 각 체험이 저장한 조건과 선택을 그대로 보여 준다.
  const reopen = async (id) => {
    await page.locator(`li[data-summary="${id}"] a[href="#/studio/${id}"]`).click();
    await waitRoute(page, `#/studio/${id}`);
  };
  const backToRecords = async () => {
    await page.locator('a[data-nav="my-specs"]').click();
    await waitRoute(page, "#/my-specs");
  };

  // 네 체험 모두 저장된 조건으로 되돌린다: 다시 열기 전에 각 체험의 지금 조건을 저장된 것과 다르게 바꿔 둔다.
  // 메모리는 앱 하나를 더 열고, CPU는 보정 수준을 기본(simple)으로 바꾸고 1.5배를 비교에서 빼고,
  // GPU는 입력 지연 비교로 바꾸고, 저장 공간은 담은 파일 · 용량 · 옮길 파일을 바꾼다.
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.service.memory.workspace.open.push("music");
    s.service.memory.focusCap = 32;
    s.service.cpu.complexity = "simple";
    s.service.cpu.multipliers = [1, 2];
    s.service.gpu.pair = "latency";
    s.service.gpu.lanes = [
      { fps: 60, latencyMs: 0, pacing: "steady" },
      { fps: 60, latencyMs: 150, pacing: "steady" },
    ];
    s.service.storage.lib = ["apps", "photos", "game"];
    s.service.storage.capacityGb = 512;
    s.service.storage.copy = "photos";
    localStorage.setItem(key, JSON.stringify(s));
  }, "simbly.v3.state.2");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  await reopen("memory");
  for (const id of MEMORY_OPEN)
    await expect(page.locator(`.memory-app[data-program="${id}"]`)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('.memory-app[data-program="music"]')).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator('input[name="memory-capacity"][data-capacity="24"]')).toBeChecked();
  await expect(page.locator(".journey-step[data-saved='true']")).toContainText("저장됨");

  await backToRecords();
  await reopen("cpu");
  await expect(page.locator('[name="complexity"][data-value="normal"]')).toHaveClass(/\bon\b/);
  for (const m of CPU.multipliers) await expect(page.locator(`input[data-mult="${m}"]`)).toBeChecked();
  await expect(page.locator('[data-steps="cpu"] [data-step-result]')).toHaveText(
    `저장된 기준: ${cpuComparison(config, CPU).rows.find((r) => r.multiplier === 1.5).seconds.toFixed(2)}초 (1.5배 빠른 처리)`,
  );
  expect(await page.locator('[name="complexity"][aria-checked="true"]').getAttribute("data-value")).toBe(CPU.complexity);
  expect(await page.locator("input[data-mult]:checked").evaluateAll(inputs=>inputs.map(i=>Number(i.dataset.mult)))).toEqual(CPU.multipliers);

  await backToRecords();
  await reopen("gpu");
  await expect(page.getByRole("radio", { name: "부드러움", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(gpuPanel(page).locator("[data-step-result]")).toHaveText("저장된 기준: 초당 60장");
  expect((await stored(page)).service.gpu.lanes).toEqual(FPS_STEPS);

  await backToRecords();
  await reopen("storage");
  await expect(page.locator('input[name="enough-storage-cap"][data-value="1000"]')).toBeChecked();
  await expect(page.locator('input[name="enough-storage-speed"][data-value="1500"]')).toBeChecked();
  const reopened = (await stored(page)).service;
  expect(reopened.storage).toMatchObject({ lib: STORAGE.lib, capacityGb: 1000, copy: "video" });
  // 다시 열기는 저장된 기준을 바꾸지 않는다.
  expect(reopened.choices).toEqual(choices);

  expect(errors).toEqual([]);
});

test("GPU 체험에서 항목별로 기준을 저장하고 각각 다시 연다. 상세 비교는 기준을 바꾸지 않는다", async ({ page }) => {
  await display(page, 60);
  const errors = collectErrors(page);
  const pacingSteps = gpuSteps(config, "pacing");
  const axis = (name) => page.getByRole("radio", { name, exact: true });
  const result = gpuPanel(page).locator("[data-step-result]");
  await open(page, "#/studio/gpu");
  await axis("끊김").click();
  await answerGpuStep(page, true);
  await answerGpuStep(page, false);
  await axis("부드러움").click();
  await answerGpuStep(page, true);
  await answerGpuStep(page, true);
  await answerGpuStep(page, false);
  const choices = {
    fps: { lane: FPS_STEPS[1], compared: FPS_STEPS },
    pacing: { lane: pacingSteps[0], compared: pacingSteps },
  };
  expect((await stored(page)).service.choices.gpu).toEqual(choices);

  // 상세 비교는 수치만 비교한다: 고르는 칸이 없고, 열어도 기준이 바뀌지 않는다.
  await open(page, "#/compare/gpu");
  await expect(page.locator('input[name="enough-cmp-gpu"]')).toHaveCount(0);
  await expect(page.locator('p[data-criterion-note="gpu"]')).toHaveText("기준은 체험 화면에서 단계로 정합니다.");
  await expect(page.locator(`[data-table="gpu"] tr[data-lane]`)).toHaveCount(GPU_LANES.length);
  expect((await stored(page)).service.choices.gpu).toEqual(choices);

  for (const [key, name, saved] of [["pacing", "끊김", "일정한 간격"], ["fps", "부드러움", "초당 45장"]]) {
    await open(page, "#/my-specs");
    const gpu = page.locator('li[data-summary="gpu"]');
    await expect(gpu.locator("[data-gpu-criterion]")).toHaveCount(2);
    const item = gpu.locator(`[data-gpu-criterion="${key}"]`);
    await expect(item).toContainText(name);
    await item.getByRole("link", { name: "체험으로 돌아가기" }).click();
    await waitRoute(page, "#/studio/gpu");
    await expect(axis(name)).toHaveAttribute("aria-checked", "true");
    await expect(result).toHaveText(`저장된 기준: ${saved}`);
  }
  // 아직 답하지 않은 항목은 1단계부터 묻고, 다른 항목의 기준은 그대로 둔다.
  await axis("반응 속도").click();
  await expect(gpuPanel(page).locator("[data-step-count]")).toHaveText("1단계 / 전체 3단계");
  expect((await stored(page)).service.choices.gpu).toEqual(choices);
  expect(errors).toEqual([]);
});

test("첫 용량 화면은 장면의 기본값만 보여 주고, 메모리 기준은 직접 선택하면 저장한다", async ({ page }) => {
  const memory = 'input[name="memory-capacity"]';
  const storage = 'input[name="enough-storage-cap"]';
  await open(page, "#/studio/memory");
  await expect(page.locator(".memory-verdict")).toContainText("16GB 기준");
  await expect(page.locator(`${memory}:checked`)).toHaveCount(0);
  expect((await stored(page)).service.choices.memory).toBeUndefined();
  await page.locator('.memory-app[data-program="photo"]').click();
  await expect(page.locator(`${memory}:checked`)).toHaveCount(0);
  expect((await stored(page)).service.choices.memory).toBeUndefined();
  await open(page, "#/compare/memory");
  await expect(page.locator('input[name="enough-cmp-memory"]:checked')).toHaveCount(0);
  await open(page, "#/studio/memory");
  await pick(page, `${memory}[data-capacity="16"]`);
  expect((await stored(page)).service.choices.memory.capacityGb).toBe(16);

  await open(page, "#/compare/memory");
  await expect(page.locator('input[name="enough-cmp-memory"][data-value="16"]')).toBeChecked();
  await pick(page, 'input[name="enough-cmp-memory"][data-value="24"]');
  await open(page, "#/studio/memory");
  await expect(page.locator(`${memory}[data-capacity="24"]`)).toBeChecked();
  await expect(page.locator(".memory-verdict")).toContainText("24GB 기준");

  await open(page, "#/studio/storage");
  await expect(page.locator('[data-stage="storage-fill"] .workspace-caption')).toContainText("512GB 기준");
  await expect(page.locator(`${storage}:checked`)).toHaveCount(0);
  expect((await stored(page)).service.choices.storage).toBeUndefined();
  await pick(page, `${storage}[data-value="512"]`);
  expect((await stored(page)).service.choices.storage).toEqual({ capacityGb: 512, lib: STORAGE.lib });
});

test("열린 앱이 없으면 메모리 체험에서 보는 용량만 바뀐다", async ({ page }) => {
  await open(page, "#/studio/memory");
  await page.getByRole("button", { name: "선택 해제" }).click();
  expect((await stored(page)).service.memory.workspace.open).toEqual([]);

  // 빈 작업에서는 숨겨지는 용량 선택의 클릭 경로를 직접 확인한다.
  await page.locator('input[name="memory-capacity"][data-capacity="24"]').dispatchEvent("click");
  await expect(page.locator(".memory-verdict")).toContainText("24GB 기준");
  expect((await stored(page)).service.choices.memory).toBeUndefined();
});

test("열린 앱이 없으면 상세 비교에서 메모리 용량을 눌러도 기준이 저장되지 않는다", async ({ page }) => {
  await open(page, "#/studio/memory");
  await page.getByRole("button", { name: "선택 해제" }).click();
  await page.getByRole("link", { name: "상세 비교표" }).click();
  await waitRoute(page, "#/compare/memory");

  await page.locator('[data-enough="cmp-memory"]').getByText("32GB", { exact: true }).click();
  expect((await stored(page)).service.choices.memory).toBeUndefined();
});

test("복사 속도만 고른 기록은 용량 없이 저장되며 작업과 기준에서 파일 옮기기로 돌아간다", async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, "#/studio/storage");
  await page.getByRole("tab", { name: "파일 옮기기" }).click();
  await pick(page, 'input[name="enough-storage-speed"][data-value="1500"]');
  const choice = { lib: STORAGE.lib, copy: { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] } };
  expect((await stored(page)).service.choices.storage).toEqual(choice);
  await open(page, "#/compare/storage");
  await expect(page.locator('input[name="enough-cmp-storage"][data-value="1500"]')).toBeChecked();
  await pick(page, 'input[name="enough-cmp-storage"][data-value="3000"]');
  choice.copy.speedMBps = 3000;
  expect((await stored(page)).service.choices.storage).toEqual(choice);

  await open(page, "#/my-specs");
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key));
    state.service.storage.capacityGb = 2000;
    state.service.storage.copy = "game";
    localStorage.setItem(key, JSON.stringify(state));
  }, "simbly.v3.state.2");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
  const card = page.locator('li[data-summary="storage"]');
  await expect(card).toContainText("3000 MB/s");
  await expect(card).toContainText("45GB 옮기기에 15.0초면 충분");
  await expect(card).not.toContainText(/GB 남음|용량 부족|512GB|2TB/);
  await card.getByRole("link", { name: "체험으로 돌아가기" }).click();
  await waitRoute(page, "#/studio/storage/copy");
  await expect(page.getByRole("tab", { name: "파일 옮기기" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('input[name="enough-storage-speed"][data-value="3000"]')).toBeChecked();
  await expect(page.locator('input[name="enough-storage-cap"]:checked')).toHaveCount(0);
  const state = (await stored(page)).service;
  expect(state.storage).toMatchObject({ capacityGb: 2000, copy: "video" });
  expect(state.choices.storage).toEqual(choice);
  expect(errors).toEqual([]);
});

test("큰 용량으로 바꿔 보는 동작과 상세 비교의 복사 선택은 용량 기준을 만들지 않는다", async ({ page }) => {
  await open(page, "#/studio/storage");
  for (let i = 0; i < 6; i++) {
    await page.locator('[data-file="game"] [data-action="add-file"]').click();
  }
  await page.getByRole("button", { name: "1TB로 바꿔 보기" }).click();
  await expect(page.locator('[data-stage="storage-fill"] .workspace-caption')).toContainText("1TB 기준");
  await expect(page.locator('input[name="enough-storage-cap"]:checked')).toHaveCount(0);
  expect((await stored(page)).service.choices.storage).toBeUndefined();

  await open(page, "#/compare/storage");
  await expect(page.locator('input[name="enough-cmp-storage"]:checked')).toHaveCount(0);
  await pick(page, 'input[name="enough-cmp-storage"][data-value="1500"]');
  const { storage } = (await stored(page)).service.choices;
  expect(storage.copy.speedMBps).toBe(1500);
  expect(storage).not.toHaveProperty("capacityGb");
});
