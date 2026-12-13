// 상세 비교의 저장 규칙: CPU · GPU는 수치만 비교하고 기준을 저장하지 않는다(기준은 체험 화면의 단계에서 정한다).
// 메모리 · 저장 공간은 지금처럼 직접 고르면 저장한다. '고른 기준 지우기'와 예전 기록 읽기도 함께 확인한다.
import { test, expect } from "@playwright/test";
import { cpuComparison, cpuSteps, gpuComparison, gpuSteps } from "../../engine/experience.mjs";
import { config, collectErrors, open, waitRoute, stored, pick, STORE_KEY } from "./support.mjs";

test.use({ viewport: { width: 1280, height: 720 } });

const FPS = gpuSteps(config, "fps");
const CPU_STEPS = cpuSteps(config);
const NOTE = "기준은 체험 화면에서 단계로 정합니다.";
const seconds = (complexity, multiplier) =>
  cpuComparison(config, { complexity, multipliers: config.cpu.multipliers }).rows.find((r) => r.multiplier === multiplier).seconds.toFixed(2);

// 단계로 정한 기록(지금 형식).
const STEP_CHOICES = {
  cpu: { complexity: "normal", multiplier: CPU_STEPS[1], compared: [...config.cpu.multipliers] },
  gpu: { fps: { lane: FPS[1], compared: FPS } },
};
// 예전 기록: 두 조건만 비교한 CPU, 두 조건 · 직접 설정 · 항목 미상 GPU.
const PAIR = config.gpu.pairs.latency.lanes;
const CUSTOM = [{ fps: 60, latencyMs: 0, pacing: "steady" }, { fps: 30, latencyMs: 150, pacing: "steady" }];
const OLD_CHOICES = {
  cpu: { complexity: "detailed", multiplier: 2, compared: [1, 2] },
  gpu: {
    latency: { lane: PAIR[0], compared: PAIR },
    custom: { lane: CUSTOM[1], compared: CUSTOM },
    unknown: { lane: config.gpu.pairs.pacing.lanes[1] },
  },
};

const seed = (page, service) =>
  page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("seeded", "1");
      }
    },
    [STORE_KEY, JSON.stringify({ service })],
  );
const choices = async (page) => (await stored(page)).service.choices;
const selection = (page) => page.locator(".compare-selection");

for (const [exp, name] of [["cpu", "CPU"], ["gpu", "GPU"]]) {
  test(`${name} 상세 비교는 수치만 보여 주고, 고르는 칸 대신 안내와 체험 링크를 둔다`, async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page, { choices: STEP_CHOICES });
    await open(page, `#/compare/${exp}`);
    // 기준을 고르는 칸이 없다.
    await expect(page.locator(`input[name="enough-cmp-${exp}"]`)).toHaveCount(0);
    await expect(page.locator(`[data-enough="cmp-${exp}"]`)).toHaveCount(0);
    await expect(selection(page).locator("input")).toHaveCount(0);
    // 그 자리에 안내와 해당 체험 링크가 있다.
    await expect(selection(page).locator(`p[data-criterion-note="${exp}"]`)).toHaveText(NOTE);
    const link = selection(page).getByRole("link", { name: `${name} 체험에서 기준 정하기` });
    await expect(link).toHaveAttribute("href", `#/studio/${exp}`);
    await expect(page.locator(".studio-head .lede")).toHaveText("조건별 결과를 수치로 비교합니다.");

    // 수치 비교는 그대로다(화면과 같은 엔진 계산).
    if (exp === "cpu") {
      const { rows } = cpuComparison(config, { complexity: "normal", multipliers: config.cpu.multipliers });
      for (const r of rows)
        await expect(page.locator(`[data-table="cpu"] tr[data-mult="${r.multiplier}"] td[data-seconds]`)).toHaveAttribute(
          "data-seconds",
          r.seconds.toFixed(2),
        );
      // 같은 작업을 다시 실행해도 기준은 그대로다.
      await page.locator("details.compare-replay > summary").click();
      await page.locator('[data-action="cmp-run"]').click();
      await expect(page.locator('.svc-cmp-body, .compare-details').locator('[data-phase="running"]').first()).toBeVisible();
    } else {
      const lanes = (await stored(page)).service.gpu.lanes;
      const { rows } = gpuComparison(config, lanes);
      for (const [i, r] of rows.entries())
        await expect(page.locator(`[data-table="gpu"] tr[data-lane="${i}"]`)).toHaveAttribute(
          "data-interval",
          r.intervalMeanMs.value.toFixed(1),
        );
    }
    expect(await choices(page)).toEqual(STEP_CHOICES);

    // 링크는 체험으로 가고, 거기서 단계로 정한 기준을 보여 준다.
    await link.click();
    await waitRoute(page, `#/studio/${exp}`);
    await expect(page.locator(`[data-steps="${exp}"] [data-step-result]`)).toHaveText(
      exp === "cpu" ? `저장된 기준: ${seconds("normal", CPU_STEPS[1])}초 (${CPU_STEPS[1]}배 빠른 처리)` : `저장된 기준: 초당 ${FPS[1].fps}장`,
    );
    expect(await choices(page)).toEqual(STEP_CHOICES);
    expect(errors).toEqual([]);
  });

  test(`${name} 상세 비교는 기준이 없을 때 열어도 기준을 만들지 않는다`, async ({ page }) => {
    await open(page, `#/compare/${exp}`);
    await expect(selection(page).locator(`p[data-criterion-note="${exp}"]`)).toHaveText(NOTE);
    await expect(selection(page).locator("input")).toHaveCount(0);
    expect(await choices(page)).toEqual({});
    await open(page, "#/my-specs");
    await expect(page.locator('[data-section="svc-summary"].summary-empty')).toBeVisible();
  });
}

test("메모리 · 저장 공간 상세 비교는 지금처럼 직접 고르면 저장한다", async ({ page }) => {
  await open(page, "#/studio/memory");
  await page.locator('.memory-app[data-program="photo"]').click();
  await open(page, "#/compare/memory");
  await expect(page.locator("[data-criterion-note]")).toHaveCount(0);
  await expect(page.locator(".studio-head .lede")).toHaveText("조건별 결과를 비교하고, 기억할 조건을 저장합니다.");
  await pick(page, 'input[name="enough-cmp-memory"][data-value="24"]');
  expect((await choices(page)).memory).toMatchObject({ capacityGb: 24 });

  await open(page, "#/compare/storage");
  await expect(page.locator("[data-criterion-note]")).toHaveCount(0);
  await pick(page, 'input[name="enough-cmp-storage"][data-value="1500"]');
  expect((await choices(page)).storage.copy).toMatchObject({ speedMBps: 1500 });
  expect((await choices(page)).cpu).toBeUndefined();
  expect((await choices(page)).gpu).toBeUndefined();
});

test("예전 기록(두 조건 · 직접 설정 · 항목 미상)은 상세 비교와 작업과 기준에서 그대로 읽고 바꾸지 않는다", async ({ page }) => {
  const errors = collectErrors(page);
  await seed(page, {
    cpu: { complexity: "detailed", multipliers: [1, 2], runs: 1 },
    gpu: { lanes: PAIR, pair: "latency", view: "side" },
    choices: OLD_CHOICES,
  });
  await open(page, "#/my-specs");
  await expect(page.locator(".storage-notice")).toBeHidden();
  await expect(page.locator('li[data-summary="cpu"]')).toContainText(`${seconds("detailed", 2)}초`);
  const gpu = page.locator('li[data-summary="gpu"]');
  await expect(gpu.locator("[data-gpu-criterion]")).toHaveCount(3);
  for (const key of ["latency", "custom", "unknown"]) await expect(gpu.locator(`[data-gpu-criterion="${key}"]`)).toBeVisible();

  for (const exp of ["cpu", "gpu"]) {
    await open(page, `#/compare/${exp}`);
    await expect(selection(page).locator(`p[data-criterion-note="${exp}"]`)).toHaveText(NOTE);
    await expect(selection(page).locator("input")).toHaveCount(0);
    // 저장한 기준 확인에는 예전 기록이 그대로 보인다.
    await page.locator("details.comparison-saved > summary").click();
    await expect(page.locator(`.comparison-saved li[data-summary="${exp}"]`)).toBeVisible();
    expect(await choices(page)).toEqual(OLD_CHOICES);
  }
  await expect(page.locator(".comparison-saved [data-gpu-criterion]")).toHaveCount(3);
  // 예전 CPU 기록(정밀 보정 · 두 조건 비교)의 수치도 그대로 비교한다.
  await open(page, "#/compare/cpu");
  await expect(page.locator('[data-table="cpu"] tr[data-mult]')).toHaveCount(2);
  await expect(page.locator('[data-table="cpu"] tr[data-mult="2"] td[data-seconds]')).toHaveAttribute("data-seconds", seconds("detailed", 2));
  expect(await choices(page)).toEqual(OLD_CHOICES);
  expect(errors).toEqual([]);
});

for (const [label, saved] of [["단계로 정한 기록", STEP_CHOICES], ["예전 기록", OLD_CHOICES]]) {
  test(`'고른 기준 지우기': ${label}을 보관함으로 옮기고 기준을 비운다`, async ({ page }) => {
    const errors = collectErrors(page);
    await seed(page, { choices: saved });
    await open(page, "#/my-specs");
    await expect(page.locator('li[data-summary="cpu"]')).not.toHaveAttribute("data-pending", "true");
    const clear = page.locator('[data-action="clear-choices"]');
    await expect(clear).toHaveText("고른 기준 지우기");

    // 취소하면 그대로 둔다.
    await clear.click();
    const dialog = page.locator("dialog.configuration-confirm");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "취소" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await choices(page)).toEqual(saved);

    // 보관함으로 옮기면 기준은 비고, 지운 기록은 보관함에 그대로 남는다.
    await clear.click();
    await dialog.getByRole("button", { name: "보관함으로 이동" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-section="svc-summary"].summary-empty')).toBeVisible();
    await expect(page.locator("li[data-summary]")).toHaveCount(0);
    const service = (await stored(page)).service;
    expect(service.choices).toEqual({});
    const archived = service.configuration.archive.filter((a) => a.kind === "service-choices");
    expect(archived).toHaveLength(1);
    expect(archived[0].snapshot).toEqual(saved);

    // 체험은 저장된 기준 없이 1단계부터 묻고, 상세 비교는 여전히 기준을 만들지 않는다.
    await open(page, "#/studio/cpu");
    await expect(page.locator('[data-steps="cpu"] [data-step-count]')).toHaveText(`1단계 / 전체 ${CPU_STEPS.length}단계`);
    await open(page, "#/studio/gpu");
    await expect(page.locator('[data-steps="gpu"] [data-step-count]')).toHaveText(`1단계 / 전체 ${FPS.length}단계`);
    await open(page, "#/compare/gpu");
    expect(await choices(page)).toEqual({});
    expect(errors).toEqual([]);
  });
}
