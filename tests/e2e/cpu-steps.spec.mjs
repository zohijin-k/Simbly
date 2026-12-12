// CPU '단계로 찾기': 한 번에 한 조건만 내보내고, 끝까지 본 뒤 괜찮음/불편함으로 답해 마지막 괜찮음 단계를 기준으로 저장한다.
// 단계(빠른 조건부터)와 완료 시간은 화면과 같은 설정 파일 · 같은 엔진 함수(cpuSteps, cpuComparison)로 계산한다.
import { test, expect } from "@playwright/test";
import { cpuComparison, cpuSteps } from "../../engine/experience.mjs";
import { config, collectErrors, open, waitRoute, stored, horizontalOverflow, STORE_KEY } from "./support.mjs";

// 실행 시간이 가장 짧은 보정 수준(기본)으로 흐름을 확인한다.
const COMPLEXITY = "simple";
const STEPS = cpuSteps(config);
const secondsOf = (complexity) =>
  Object.fromEntries(
    cpuComparison(config, { complexity, multipliers: config.cpu.multipliers }).rows.map((r) => [r.multiplier, r.seconds.toFixed(2)]),
  );
const SECONDS = secondsOf(COMPLEXITY);
const laneTitle = (m) => (m === 1 ? "기준 속도" : `${m}배 빠른 처리`);
const words = (m, seconds = SECONDS) => `${seconds[m]}초 (${laneTitle(m)})`;

const panel = (page) => page.locator('[data-steps="cpu"]');
const ok = (page) => panel(page).locator('[data-answer="ok"]');
const bad = (page) => panel(page).locator('[data-answer="bad"]');
const run = (page) => page.locator('[data-action="run"]');
const cpuChoice = async (page) => (await stored(page))?.service.choices.cpu;

async function openSimple(page) {
  await open(page, "#/studio/cpu");
  await page.locator(`[name="complexity"][data-value="${COMPLEXITY}"]`).click();
}
/** 이 단계의 내보내기를 끝까지 본 뒤 답한다. */
async function answer(page, good) {
  await run(page).click();
  await expect(ok(page)).toBeEnabled({ timeout: 30_000 });
  await (good ? ok(page) : bad(page)).click();
}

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

for (const [width, height, colorScheme] of [[1280, 720, "light"], [390, 844, "dark"]]) {
  test.describe(`${width}×${height} ${colorScheme}`, () => {
    test.use({ viewport: { width, height }, colorScheme });

    test("모두 괜찮음이면 가장 느린 마지막 단계를 기준으로 저장한다", async ({ page }) => {
      test.setTimeout(60_000);
      const errors = collectErrors(page);
      await openSimple(page);
      await expect(page.locator('[data-stage="cpu"] .rlane')).toHaveCount(1);
      for (const [i] of STEPS.entries()) {
        await expect(panel(page).locator("[data-step-count]")).toHaveText(`${i + 1}단계 / 전체 ${STEPS.length}단계`);
        expect(await cpuChoice(page)).toBeUndefined();
        await answer(page, true);
      }
      await expect(panel(page)).toHaveAttribute("data-phase", "done");
      const last = STEPS.at(-1);
      await expect(panel(page).locator("[data-step-result]")).toHaveText(`내 기준: ${words(last)}`);
      await expect(panel(page).locator('[data-step-history] [role="listitem"]')).toHaveText(
        STEPS.map((m, i) => `${i + 1}단계 · ${words(m)} · 괜찮음`),
      );
      expect(await cpuChoice(page)).toEqual({ complexity: COMPLEXITY, multiplier: last, compared: config.cpu.multipliers });
      await expect(panel(page).locator(".journey-step")).toContainText("저장됨");
      await expect(page.locator('[data-stage="cpu"] .rl-head h2')).toHaveText(laneTitle(last));
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test("중간에서 불편함이면 그 앞 단계를 기준으로 저장하고 끝난다", async ({ page }) => {
      await openSimple(page);
      await answer(page, true);
      expect(await cpuChoice(page)).toBeUndefined();
      await answer(page, false);
      await expect(panel(page)).toHaveAttribute("data-phase", "done");
      await expect(panel(page).locator("[data-step-result]")).toHaveText(`내 기준: ${words(STEPS[0])}`);
      await expect(panel(page).locator('[data-step-history] [role="listitem"]')).toHaveText([
        `1단계 · ${words(STEPS[0])} · 괜찮음`,
        `2단계 · ${words(STEPS[1])} · 불편함`,
      ]);
      expect(await cpuChoice(page)).toEqual({ complexity: COMPLEXITY, multiplier: STEPS[0], compared: config.cpu.multipliers });
    });

    test("첫 단계부터 불편함이면 저장하지 않고 알려 준다", async ({ page }) => {
      await openSimple(page);
      await answer(page, false);
      await expect(panel(page)).toHaveAttribute("data-phase", "done");
      const message = "이 체험의 가장 빠른 조건도 불편했습니다. 기준을 저장하지 않았습니다.";
      await expect(panel(page).locator("[data-step-result]")).toHaveText(message);
      await expect(panel(page).locator("[data-step-live]")).toHaveText(message);
      await expect(panel(page).locator(".journey-step")).toHaveAttribute("data-saved", "false");
      expect(await cpuChoice(page)).toBeUndefined();
    });

    test("실행 전에는 그 단계의 예상 시간과 배율을 숨기고, 실행이 끝난 뒤에만 답할 수 있다", async ({ page }) => {
      test.setTimeout(60_000);
      await openSimple(page);
      const stage = page.locator('[data-stage="cpu"]');
      const evidence = page.locator("#cpu-evidence");
      const completion = page.locator("[data-cpu-completion]");
      await expect(completion).toHaveAttribute("aria-live", "polite");
      for (const [i, m] of STEPS.entries()) {
        // 실행 전: 단계 번호만 보이고, 배율 · 예상 시간 · 완료 시간 표의 이 단계 행이 없다.
        await expect(stage.locator(".rl-head h2")).toHaveText(`${i + 1}단계`);
        await expect(stage).not.toContainText(/배|\d초/);
        await expect(stage.locator("canvas.tiles")).toHaveAttribute("aria-label", `${i + 1}단계 사진 32장 보정·내보내기 과정`);
        await expect(evidence.locator('[data-table="cpu"] tbody tr')).toHaveCount(i);
        await expect(page.locator('[data-action="how-it-works"]')).toBeHidden();
        await expect(page.getByRole("button", { name: "비교 조건 변경" })).toBeHidden();
        await expect(ok(page)).toBeDisabled();
        await expect(bad(page)).toBeDisabled();
        await expect(completion).toBeEmpty();
        await ok(page).click({ force: true });
        await expect(panel(page).locator("[data-step-count]")).toHaveText(`${i + 1}단계 / 전체 ${STEPS.length}단계`);

        // 실행 중: 지금처럼 진행 시간을 보여 주고, 아직 답할 수 없다.
        await run(page).click();
        await expect(stage.locator('.rlane[data-phase="running"]')).toBeVisible();
        await expect(stage.locator(".rl-time")).toHaveText(/^\d+\.\d\d초$/);
        await expect(ok(page)).toBeDisabled();
        await expect(completion).toBeEmpty();

        // 끝난 뒤: 이 단계의 완료 시간을 한 번 알리고, 답할 수 있다.
        await expect(completion).toHaveText(`${i + 1}단계 사진 내보내기 완료. ${SECONDS[m]}초`, { timeout: 30_000 });
        await expect(stage.locator(".rl-time")).toHaveText(`${SECONDS[m]}초`);
        await expect(ok(page)).toBeEnabled();
        await expect(evidence.locator(`[data-table="cpu"] tr[data-mult="${m}"] td[data-seconds]`)).toHaveAttribute("data-seconds", SECONDS[m]);
        await ok(page).click();
        await expect(panel(page).locator('[data-step-history] [role="listitem"]').nth(i)).toHaveText(
          `${i + 1}단계 · ${words(m)} · 괜찮음`,
        );
        // 단계가 바뀌면 polite 영역으로 한 번 알린다.
        const live = panel(page).locator("[data-step-live]");
        await expect(live).toHaveAttribute("aria-live", "polite");
        if (i + 1 < STEPS.length) await expect(live).toHaveText(`${i + 2}단계입니다. 전체 ${STEPS.length}단계.`);
        else await expect(live).toHaveText(`내 기준: ${words(m)}`);
      }
    });

    test("답 버튼은 키보드로 쓸 수 있고, 끝나면 초점이 다음 행동으로 옮겨진다", async ({ page }) => {
      await openSimple(page);
      await run(page).focus();
      await page.keyboard.press("Enter");
      await expect(ok(page)).toBeEnabled({ timeout: 30_000 });
      await ok(page).focus();
      await page.keyboard.press("Enter");
      await expect(panel(page).locator("[data-step-count]")).toHaveText(`2단계 / 전체 ${STEPS.length}단계`);
      // 초점은 방금 누른 답 버튼에 그대로 있고, 이 단계를 끝까지 보기 전에는 키로도 답할 수 없다.
      await expect(ok(page)).toBeFocused();
      await expect(ok(page)).toBeDisabled();
      await page.keyboard.press("Enter");
      await expect(panel(page).locator("[data-step-count]")).toHaveText(`2단계 / 전체 ${STEPS.length}단계`);
      await run(page).focus();
      await page.keyboard.press("Enter");
      await expect(bad(page)).toBeEnabled({ timeout: 30_000 });
      await bad(page).focus();
      await page.keyboard.press("Space");
      await expect(panel(page)).toHaveAttribute("data-phase", "done");
      await expect(panel(page).locator('[data-action="to-next"]')).toBeFocused();
      expect(await cpuChoice(page)).toEqual({ complexity: COMPLEXITY, multiplier: STEPS[0], compared: config.cpu.multipliers });
    });

    test("직접 비교에서는 세 조건을 함께 실행하고 기준을 저장하지 않는다", async ({ page }) => {
      const errors = collectErrors(page);
      await openSimple(page);
      const settings = page.getByRole("button", { name: "비교 조건 변경" });
      await expect(settings).toBeHidden();
      await page.getByRole("radio", { name: "직접 비교", exact: true }).click();
      await expect(page.locator('[data-stage="cpu"] .rlane')).toHaveCount(config.cpu.multipliers.length);
      await expect(page.locator('[data-stage="cpu"] .rl-head h2')).toHaveText(config.cpu.multipliers.map(laneTitle));
      await expect(panel(page)).toHaveCount(0);
      await expect(page.locator('input[name="enough-cpu"]')).toHaveCount(0);
      await expect(page.locator("[data-direct-note]")).toHaveText(
        "직접 비교에서는 기준을 저장하지 않습니다. 기준은 ‘단계로 찾기’에서 정합니다.",
      );
      await expect(settings).toBeVisible();
      await expect(page.locator('[data-action="how-it-works"]')).toBeVisible();
      await run(page).click();
      const times = config.cpu.multipliers.map((m) => `${laneTitle(m)} ${SECONDS[m]}초`);
      await expect(page.locator("[data-cpu-completion]")).toHaveText(`사진 내보내기 완료. ${times.join(", ")}`, { timeout: 30_000 });
      for (const m of config.cpu.multipliers)
        await expect(page.locator(`[data-table="cpu"] tr[data-mult="${m}"] td[data-seconds]`)).toHaveAttribute("data-seconds", SECONDS[m]);
      expect(await cpuChoice(page)).toBeUndefined();

      // 단계로 돌아오면 다시 한 조건씩 묻는다.
      await page.getByRole("radio", { name: "단계로 찾기", exact: true }).click();
      await expect(page.locator('[data-stage="cpu"] .rlane')).toHaveCount(1);
      await expect(panel(page).locator("[data-step-count]")).toBeVisible();
      await expect(settings).toBeHidden();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test("예전 기록을 읽고, 다시 시작해도 새 결과 전까지 저장된 기준을 지우지 않는다", async ({ page }) => {
      test.setTimeout(60_000);
      // 두 조건만 비교하던 때의 기록(기본 보정).
      const old = { complexity: COMPLEXITY, multiplier: 1, compared: [1, 2] };
      await seed(page, { cpu: { complexity: COMPLEXITY, multipliers: [1, 2], runs: 1 }, choices: { cpu: old } });
      await open(page, "#/studio/cpu");
      // 저장된 기준과 그 조건을 먼저 보여 준다.
      await expect(panel(page)).toHaveAttribute("data-phase", "done");
      await expect(panel(page).locator("[data-step-result]")).toHaveText(`저장된 기준: ${words(1)}`);
      await expect(panel(page).locator(".journey-step")).toContainText("저장됨");
      await expect(page.locator('[data-stage="cpu"] .rl-head h2')).toHaveText(laneTitle(1));
      expect(await cpuChoice(page)).toEqual(old);

      // 다른 보정 수준에는 저장된 기준이 없으므로 1단계부터 묻고, 예전 기준은 그대로 둔다.
      await page.locator('[name="complexity"][data-value="normal"]').click();
      await expect(panel(page).locator("[data-step-count]")).toHaveText(`1단계 / 전체 ${STEPS.length}단계`);
      expect(await cpuChoice(page)).toEqual(old);
      await page.locator(`[name="complexity"][data-value="${COMPLEXITY}"]`).click();
      await expect(panel(page).locator("[data-step-result]")).toHaveText(`저장된 기준: ${words(1)}`);

      // 다시 시작 → 첫 단계 불편함: 새 기준이 없으므로 예전 기준이 그대로 남는다.
      await page.locator('.work-card-footer [data-action="reset"]').click();
      await expect(panel(page).locator("[data-step-count]")).toHaveText(`1단계 / 전체 ${STEPS.length}단계`);
      expect(await cpuChoice(page)).toEqual(old);
      await answer(page, false);
      await expect(panel(page).locator("[data-step-result]")).toHaveText(
        "이 체험의 가장 빠른 조건도 불편했습니다. 기준을 저장하지 않았습니다. 이전에 저장한 기준은 그대로 있습니다.",
      );
      expect(await cpuChoice(page)).toEqual(old);

      // 다시 시작 → 새 결과가 나오면 그때 바뀐다.
      await page.locator('.work-card-footer [data-action="reset"]').click();
      await answer(page, true);
      expect(await cpuChoice(page)).toEqual(old);
      await answer(page, false);
      const next = { complexity: COMPLEXITY, multiplier: STEPS[0], compared: config.cpu.multipliers };
      expect(await cpuChoice(page)).toEqual(next);

      // 작업과 기준에서 돌아오면 저장된 기준을 다시 보여 준다.
      await open(page, "#/my-specs");
      const card = page.locator('li[data-summary="cpu"]');
      await expect(card).toContainText(`${SECONDS[STEPS[0]]}초`);
      await card.getByRole("link", { name: "체험으로 돌아가기" }).click();
      await waitRoute(page, "#/studio/cpu");
      await expect(page.getByRole("radio", { name: "단계로 찾기", exact: true })).toHaveAttribute("aria-checked", "true");
      await expect(panel(page).locator("[data-step-result]")).toHaveText(`저장된 기준: ${words(STEPS[0])}`);
      expect(await cpuChoice(page)).toEqual(next);
    });
  });
}
