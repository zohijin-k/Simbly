// GPU '단계로 찾기': 한 번에 장면 하나를 겪고 괜찮음/불편함으로 답해, 마지막 괜찮음 단계를 기준으로 저장한다.
// 단계 목록은 화면과 같은 엔진 함수(gpuSteps)와 같은 설정 파일에서 계산한다.
import { display } from "./display.mjs";
import { test, expect } from "@playwright/test";
import { gpuSteps } from "../../engine/experience.mjs";
import { config, collectErrors, open, waitRoute, stored, horizontalOverflow, STORE_KEY } from "./support.mjs";

const AXES = [
  ["fps", "부드러움"],
  ["latency", "반응 속도"],
  ["pacing", "끊김"],
];
const panel = (page) => page.locator('[data-steps="gpu"]');
const ok = (page) => panel(page).locator('[data-answer="ok"]');
const bad = (page) => panel(page).locator('[data-answer="bad"]');
const axisRadio = (page, name) => page.getByRole("radio", { name, exact: true });
const gpuChoices = async (page) => (await stored(page))?.service.choices.gpu;
// 화면이 조건을 부르는 말(항목이 바꾸는 설정이 제목, 고정한 설정이 설명).
const pace = (lane) => (lane.pacing === "irregular" ? "간격 불규칙" : "간격 일정");
const delay = (lane) => (lane.latencyMs ? `${lane.latencyMs / 1000}초 추가 지연` : "추가 지연 없음");
const WORDS = {
  fps: (lane) => ({ title: `초당 ${lane.fps}장`, detail: `${pace(lane)} · ${delay(lane)}` }),
  latency: (lane) => ({ title: delay(lane), detail: `초당 ${lane.fps}장 · ${pace(lane)}` }),
  pacing: (lane) => ({
    title: lane.pacing === "irregular" ? "불규칙한 간격" : "일정한 간격",
    detail: `초당 ${lane.fps}장 · ${delay(lane)}`,
  }),
};
const title = (lane, axis) => WORDS[axis](lane).title;

/** 이 단계의 장면을 '움직임 보기'로 겪은 뒤 답한다. */
async function answer(page, good) {
  await page.locator('[data-action="demo"]').click();
  await expect(ok(page)).toBeEnabled();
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
    test.beforeEach(async ({ page }) => display(page, 60));
    test.use({ viewport: { width, height }, colorScheme });

    for (const [axis, name] of AXES) {
      const steps = gpuSteps(config, axis);

      test(`${name} · 모두 괜찮음이면 마지막 단계를 기준으로 저장한다`, async ({ page }) => {
        const errors = collectErrors(page);
        await open(page, "#/studio/gpu");
        await axisRadio(page, name).click();
        await expect(page.locator('[data-stage="gpu"] canvas.scene')).toHaveCount(1);
        for (const [i] of steps.entries()) {
          await expect(panel(page).locator("[data-step-count]")).toHaveText(`${i + 1}단계 / 전체 ${steps.length}단계`);
          expect(await gpuChoices(page)).toBeUndefined();
          await answer(page, true);
        }
        await expect(panel(page)).toHaveAttribute("data-phase", "done");
        const last = steps.at(-1);
        await expect(panel(page).locator("[data-step-result]")).toHaveText(`내 기준: ${title(last, axis)}`);
        await expect(panel(page).locator('[data-step-history] [role="listitem"]')).toHaveText(
          steps.map((lane, i) => `${i + 1}단계 · ${title(lane, axis)} · 괜찮음`),
        );
        expect(await gpuChoices(page)).toEqual({ [axis]: { lane: last, compared: steps } });
        await expect(panel(page).locator(".journey-step")).toContainText("저장됨");
        await expect(page.locator('[data-stage="gpu"] .lane')).toHaveAttribute("data-chosen", "true");
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      });

      test(`${name} · 중간에서 불편함이면 그 앞 단계를 기준으로 저장하고 끝난다`, async ({ page }) => {
        await open(page, "#/studio/gpu");
        await axisRadio(page, name).click();
        await answer(page, true);
        expect(await gpuChoices(page)).toBeUndefined();
        await answer(page, false);
        await expect(panel(page)).toHaveAttribute("data-phase", "done");
        await expect(panel(page).locator("[data-step-result]")).toHaveText(`내 기준: ${title(steps[0], axis)}`);
        await expect(panel(page).locator('[data-step-history] [role="listitem"]')).toHaveText([
          `1단계 · ${title(steps[0], axis)} · 괜찮음`,
          `2단계 · ${title(steps[1], axis)} · 불편함`,
        ]);
        expect(await gpuChoices(page)).toEqual({ [axis]: { lane: steps[0], compared: steps } });
      });

      test(`${name} · 첫 단계부터 불편함이면 저장하지 않고 알려 준다`, async ({ page }) => {
        await open(page, "#/studio/gpu");
        await axisRadio(page, name).click();
        await answer(page, false);
        await expect(panel(page)).toHaveAttribute("data-phase", "done");
        await expect(panel(page).locator("[data-step-result]")).toHaveText(
          "이 체험의 가장 좋은 조건도 불편했습니다. 기준을 저장하지 않았습니다.",
        );
        await expect(panel(page).locator("[data-step-live]")).toHaveText(
          "이 체험의 가장 좋은 조건도 불편했습니다. 기준을 저장하지 않았습니다.",
        );
        await expect(panel(page).locator(".journey-step")).toHaveAttribute("data-saved", "false");
        expect(await gpuChoices(page)).toBeUndefined();
        await expect(page.locator('[data-stage="gpu"] .lane')).toHaveAttribute("data-chosen", "false");
      });
    }

    test("답하기 전에는 그 단계의 숫자를 숨기고, 답한 뒤에 지나온 단계의 숫자와 답을 보여 준다", async ({ page }) => {
      await open(page, "#/studio/gpu");
      const card = page.locator(".gpu-workbench");
      const stage = page.locator('[data-stage="gpu"]');
      const scene = stage.locator("canvas.scene");
      const evidence = page.locator("#gpu-evidence");
      for (const [axis, name] of AXES) {
        const steps = gpuSteps(config, axis);
        await axisRadio(page, name).click();
        for (const [i, lane] of steps.entries()) {
          // 열린 단계: 장면 설명 · 접근성 이름 · 근거 표 어디에도 이 단계의 조건이 없다.
          await expect(card.locator(".gpu-lane-description")).toHaveText(`${i + 1}단계조건은 답한 뒤에 보여 줍니다`);
          await expect(stage).not.toContainText(/초당|fps|ms|추가 지연|간격/);
          await expect(panel(page).locator("[data-step-count]")).toHaveText(`${i + 1}단계 / 전체 ${steps.length}단계`);
          await expect(scene).toHaveAttribute("aria-label", `장면: ${i + 1}단계. 드래그 또는 W A S D와 방향키로 움직이기`);
          await expect(evidence.locator('[data-table="gpu"] tbody tr')).toHaveCount(i);
          await expect(evidence.locator(".gpu-live-diagnostics")).toBeEmpty();
          await expect(page.locator('[data-action="how-it-works"]')).toBeHidden();
          if (i === 0) await expect(evidence.locator('[data-table-empty="gpu"]')).toHaveCount(1);
          await answer(page, true);
          await expect(panel(page).locator('[data-step-history] [role="listitem"]').nth(i)).toHaveText(
            `${i + 1}단계 · ${title(lane, axis)} · 괜찮음`,
          );
        }
        // 끝난 뒤: 기준 장면의 조건과 지나온 단계의 수치를 보여 준다.
        const d = WORDS[axis](steps.at(-1));
        await expect(card.locator(".gpu-lane-description")).toHaveText(`${d.title}${d.detail}`);
        await expect(evidence.locator('[data-table="gpu"] tbody tr')).toHaveCount(steps.length);
      }
    });

    test("장면을 움직이거나 '움직임 보기'를 실행하기 전에는 답할 수 없다", async ({ page }) => {
      await open(page, "#/studio/gpu");
      await expect(ok(page)).toBeDisabled();
      await expect(bad(page)).toBeDisabled();
      await expect(panel(page).locator("[data-step-hint]")).toBeVisible();
      await ok(page).click({ force: true });
      await bad(page).click({ force: true });
      await expect(panel(page).locator("[data-step-count]")).toHaveText("1단계 / 전체 3단계");
      expect(await gpuChoices(page)).toBeUndefined();

      // 직접 드래그해 움직이면 답할 수 있다.
      const scene = page.locator('[data-stage="gpu"] canvas.scene');
      await scene.scrollIntoViewIfNeeded();
      const box = await scene.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 });
      await page.mouse.up();
      await expect(ok(page)).toBeEnabled();
      await expect(panel(page).locator("[data-step-hint]")).toBeHidden();
      await ok(page).click();

      // 다음 단계는 다시 겪어야 답할 수 있고, 단계가 바뀐 것은 polite 영역으로 한 번 알린다.
      await expect(panel(page).locator("[data-step-count]")).toHaveText("2단계 / 전체 3단계");
      const live = panel(page).locator("[data-step-live]");
      await expect(live).toHaveAttribute("aria-live", "polite");
      await expect(live).toHaveText("2단계입니다. 전체 3단계.");
      await expect(ok(page)).toBeDisabled();
      await page.locator('[data-action="demo"]').click();
      await expect(bad(page)).toBeEnabled();
    });

    test("답 버튼은 키보드로 쓸 수 있고, 끝나면 초점이 다음 행동으로 옮겨진다", async ({ page }) => {
      // Safari는 기본 설정에서 Tab으로 버튼을 건너뛰므로, 초점은 직접 옮기고 키 입력과 초점 유지를 확인한다.
      await open(page, "#/studio/gpu");
      await axisRadio(page, "끊김").click();
      const demo = page.locator('[data-action="demo"]');
      await demo.focus();
      await page.keyboard.press("Enter");
      await expect(ok(page)).toBeEnabled();
      await ok(page).focus();
      await page.keyboard.press("Enter");
      await expect(panel(page).locator("[data-step-count]")).toHaveText("2단계 / 전체 2단계");
      // 초점은 방금 누른 답 버튼에 그대로 있고, 이 단계를 겪기 전에는 키로도 답할 수 없다.
      await expect(ok(page)).toBeFocused();
      await expect(ok(page)).toBeDisabled();
      await page.keyboard.press("Enter");
      await expect(panel(page).locator("[data-step-count]")).toHaveText("2단계 / 전체 2단계");
      await demo.focus();
      await page.keyboard.press("Enter");
      await bad(page).focus();
      await page.keyboard.press("Space");
      await expect(panel(page)).toHaveAttribute("data-phase", "done");
      await expect(panel(page).locator('[data-action="to-next"]')).toBeFocused();
      const steps = gpuSteps(config, "pacing");
      expect(await gpuChoices(page)).toEqual({ pacing: { lane: steps[0], compared: steps } });
    });

    test("직접 비교에서는 나란히 비교와 설정을 쓸 수 있고 기준을 저장하지 않는다", async ({ page }) => {
      const errors = collectErrors(page);
      await open(page, "#/studio/gpu");
      const settings = page.getByRole("button", { name: "프레임·지연 설정" });
      await expect(settings).toBeHidden();
      await axisRadio(page, "직접 비교").click();
      await expect(page.locator('[data-stage="gpu"] canvas.scene')).toHaveCount(2);
      await expect(panel(page)).toHaveCount(0);
      await expect(page.locator('input[name="enough-gpu"]')).toHaveCount(0);
      await expect(page.locator("[data-direct-note]")).toHaveText(
        "직접 비교에서는 기준을 저장하지 않습니다. 기준은 ‘단계로 찾기’에서 정합니다.",
      );
      await expect(page.locator(".gpu-lane-description strong")).toHaveText(["초당 60장", "초당 30장"]);
      await page.locator('[data-action="demo"]').click();
      await axisRadio(page, "반응 속도").click();
      await axisRadio(page, "하나씩").click();
      await expect(page.locator('[data-stage="gpu"] canvas.scene')).toHaveCount(1);
      await page.locator('[data-seq="1"]').click();
      await axisRadio(page, "나란히").click();
      await expect(settings).toBeVisible();
      await settings.click();
      await page.locator('[data-lane-editor="1"] [name="fps-1"][data-value="45"]').click();
      await page.keyboard.press("Escape");
      await expect(page.locator('[data-stage="gpu"] .lane[data-chosen="true"]')).toHaveCount(0);
      expect(await gpuChoices(page)).toBeUndefined();
      expect((await stored(page)).service.gpu.pair).toBe("custom");

      // 단계로 돌아오면 다시 한 장면씩 묻는다.
      await axisRadio(page, "단계로 찾기").click();
      await expect(page.locator('[data-stage="gpu"] canvas.scene')).toHaveCount(1);
      await expect(panel(page).locator("[data-step-count]")).toBeVisible();
      await expect(settings).toBeHidden();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test("예전 기록(두 조건·직접 설정·항목 미상)을 읽고, 다시 시작해도 새 결과 전까지 저장된 기준을 지우지 않는다", async ({ page }) => {
      const pair = config.gpu.pairs.fps.lanes;
      const custom = [{ fps: 60, latencyMs: 0, pacing: "steady" }, { fps: 30, latencyMs: 150, pacing: "steady" }];
      const old = {
        fps: { lane: pair[1], compared: pair },
        custom: { lane: custom[1], compared: custom },
        unknown: { lane: config.gpu.pairs.pacing.lanes[1] },
      };
      await seed(page, { choices: { gpu: old } });
      await open(page, "#/studio/gpu");
      // 저장된 기준과 그 장면을 먼저 보여 준다.
      await expect(panel(page)).toHaveAttribute("data-phase", "done");
      await expect(panel(page).locator("[data-step-result]")).toHaveText(`저장된 기준: ${title(pair[1], "fps")}`);
      await expect(panel(page).locator(".journey-step")).toContainText("저장됨");
      await expect(page.locator(".gpu-lane-description strong")).toHaveText(title(pair[1], "fps"));
      expect(await gpuChoices(page)).toEqual(old);

      // 다시 시작 → 첫 단계 불편함: 새 기준이 없으므로 예전 기준이 그대로 남는다.
      await page.locator('.gpu-choice-row [data-action="reset"]').click();
      await expect(panel(page).locator("[data-step-count]")).toHaveText("1단계 / 전체 3단계");
      expect(await gpuChoices(page)).toEqual(old);
      await answer(page, false);
      await expect(panel(page).locator("[data-step-result]")).toHaveText(
        "이 체험의 가장 좋은 조건도 불편했습니다. 기준을 저장하지 않았습니다. 이전에 저장한 기준은 그대로 있습니다.",
      );
      expect(await gpuChoices(page)).toEqual(old);

      // 다시 시작 → 새 결과가 나오면 그 항목만 바뀌고 다른 항목의 예전 기록은 남는다.
      await page.locator('.gpu-choice-row [data-action="reset"]').click();
      await answer(page, true);
      expect(await gpuChoices(page)).toEqual(old);
      await answer(page, false);
      const steps = gpuSteps(config, "fps");
      expect(await gpuChoices(page)).toEqual({ ...old, fps: { lane: steps[0], compared: steps } });

      // 작업과 기준은 예전 기록과 새 기록을 함께 보여 주고, 새 기록으로 돌아가면 같은 항목이 열린다.
      await open(page, "#/my-specs");
      const card = page.locator('li[data-summary="gpu"]');
      await expect(card.locator("[data-gpu-criterion]")).toHaveCount(3);
      await expect(card.locator('[data-gpu-criterion="custom"]')).toContainText("직접 설정");
      await expect(card.locator('[data-gpu-criterion="unknown"]')).toContainText("항목 미상");
      await card.locator('[data-gpu-criterion="fps"]').getByRole("link", { name: "체험으로 돌아가기" }).click();
      await waitRoute(page, "#/studio/gpu");
      await expect(axisRadio(page, "단계로 찾기")).toHaveAttribute("aria-checked", "true");
      await expect(axisRadio(page, "부드러움")).toHaveAttribute("aria-checked", "true");
      await expect(panel(page).locator("[data-step-result]")).toHaveText(`저장된 기준: ${title(steps[0], "fps")}`);
    });
  });
}

test("화면 갱신 빈도보다 높은 fps 단계는 건너뛰고 알린다", async ({ page }) => {
  // 초당 30번만 새로 그리는 화면.
  await display(page, 30);
  await open(page, "#/studio/gpu");
  const steps = gpuSteps(config, "fps");
  expect(steps.map((l) => l.fps)).toEqual([60, 45, 30]);
  await page.locator('[data-action="demo"]').click();
  await expect(panel(page).locator("[data-step-count]")).toHaveText("3단계 / 전체 3단계", { timeout: 15_000 });
  await expect(panel(page).locator("[data-step-live]")).toHaveText(
    "이 화면은 초당 약 30번만 새로 그려 1단계·2단계를 표시할 수 없어 건너뛰었습니다. 3단계입니다. 전체 3단계.",
  );
  await expect(panel(page).locator('[data-step-history] [role="listitem"]')).toHaveText([
    "1단계 · 초당 60장 · 이 화면에서 볼 수 없어 건너뜀",
    "2단계 · 초당 45장 · 이 화면에서 볼 수 없어 건너뜀",
  ]);
  // 건너뛴 뒤의 단계는 다시 겪어야 답할 수 있다.
  await expect(ok(page)).toBeDisabled();
  await answer(page, true);
  await expect(panel(page).locator("[data-step-result]")).toHaveText("내 기준: 초당 30장");
  expect(await gpuChoices(page)).toEqual({ fps: { lane: steps[2], compared: steps } });

  // 반응 속도는 fps를 바꾸지 않으므로 건너뛰지 않는다.
  await axisRadio(page, "반응 속도").click();
  await answer(page, true);
  await expect(panel(page).locator("[data-step-count]")).toHaveText("2단계 / 전체 3단계");
});

test("바쁜 동안 낮게 읽힌 추정으로 건너뛴 단계는, 답하기 전에 추정이 올라오면 되돌린다", async ({ page }) => {
  // 처음 60프레임은 초당 30번, 그 뒤로는 초당 60번 새로 그린다.
  await display(page, 30, 60, 60);
  await open(page, "#/studio/gpu");
  const steps = gpuSteps(config, "fps");
  const count = panel(page).locator("[data-step-count]");
  const live = panel(page).locator("[data-step-live]");
  // 장면을 그린 직후의 첫 추정만으로는 건너뛰지 않고, 다음 추정에서도 볼 수 없을 때 건너뛴다.
  await page.locator('[data-action="demo"]').click();
  await expect(count).toHaveText("3단계 / 전체 3단계", { timeout: 15_000 });
  await expect(live).toHaveText(/^이 화면은 초당 약 30번만 새로 그려 1단계·2단계를 표시할 수 없어 건너뛰었습니다\./);
  expect(await gpuChoices(page)).toBeUndefined();

  // 아직 답하지 않았으므로, 더 높은 추정이 나오면 1단계로 돌아가고 건너뛴 기록을 지운다.
  await page.locator('[data-action="demo"]').click();
  await expect(count).toHaveText("1단계 / 전체 3단계", { timeout: 15_000 });
  await expect(live).toHaveText("1단계입니다. 전체 3단계.");
  await expect(panel(page).locator('[data-step-history] [role="listitem"]')).toHaveCount(0);
  await expect(ok(page)).toBeDisabled();

  // 회복된 60Hz를 다음 단계에서도 확인한 뒤 답한다.
  await answer(page, true);
  await expect(count).toHaveText("2단계 / 전체 3단계");
  await answer(page, false);
  await expect(panel(page).locator("[data-step-result]")).toHaveText("내 기준: 초당 60장");
  expect(await gpuChoices(page)).toEqual({ fps: { lane: steps[0], compared: steps } });
});

test("30Hz에서 첫 측정 전 빠른 응답은 저장하지 않는다", async ({ page }) => {
  await display(page, 30);
  await open(page, "#/studio/gpu");
  await page.locator('[data-action="demo"]').click();
  await expect(panel(page).locator("[data-step-hint]")).toContainText("확인하고 있습니다");
  await expect(ok(page)).toBeDisabled();
  await ok(page).evaluate((button) => button.click());
  await expect(panel(page).locator("[data-step-count]")).toHaveText("1단계 / 전체 3단계");
  expect(await gpuChoices(page)).toBeUndefined();
  await expect(panel(page).locator("[data-step-count]")).toHaveText("3단계 / 전체 3단계");
});

test("60Hz 응답 후 30Hz로 내려가면 이전 60fps 응답을 저장하지 않는다", async ({ page }) => {
  await display(page, 60, 65, 30);
  await open(page, "#/studio/gpu");
  await answer(page, true);
  await expect(panel(page).locator("[data-step-count]")).toHaveText("3단계 / 전체 3단계", { timeout: 12000 });
  await answer(page, true);
  expect((await gpuChoices(page)).fps.lane.fps).toBe(30);
});

test("120Hz 탭 복귀 시 정지 화면에서도 갱신을 다시 확인한다", async ({ page }) => {
  await display(page, 120);
  await open(page, "#/studio/gpu");
  await page.locator('[data-action="demo"]').click();
  await expect(ok(page)).toBeEnabled();
  await page.evaluate(() => {
    for (const hidden of [true, false]) {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });
  await expect(ok(page)).toBeDisabled();
  await expect(panel(page).locator("[data-step-hint]")).toContainText("장면을 움직여");
  await answer(page, true);
  await answer(page, false);
  expect((await gpuChoices(page)).fps.lane.fps).toBe(60);
});

test("실제 브라우저 시계에서 모션 줄이기 상태로도 측정이 끝난다", async ({ page }) => {
  await open(page, "#/studio/gpu");
  const hint = panel(page).locator("[data-step-hint]");
  await expect(hint).not.toContainText("화면 갱신 빈도", { timeout: 7500 });
  await expect(ok(page)).toBeDisabled();
  expect(await gpuChoices(page)).toBeUndefined();
});

test("측정 시간 초과 시 기존 기준을 보존하고 다시 시작할 수 있다", async ({ page }) => {
  const pair = config.gpu.pairs.fps.lanes;
  const old = { fps: { lane: pair[1], compared: pair } };
  await seed(page, { choices: { gpu: old } });
  await open(page, "#/studio/gpu");
  const reset = page.locator('.gpu-choice-row [data-action="reset"]');
  await page.evaluate(() => {
    window.realRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    document.querySelector('.gpu-choice-row [data-action="reset"]').click();
  });
  await expect(panel(page).locator("[data-step-hint]")).toContainText("다시 시작", { timeout: 9000 });
  await expect(ok(page)).toBeDisabled();
  expect(await gpuChoices(page)).toEqual(old);
  await page.evaluate(() => { window.requestAnimationFrame = window.realRaf; });
  await reset.click();
  await expect(panel(page).locator("[data-step-hint]")).toContainText("장면을 움직여");
  expect(await gpuChoices(page)).toEqual(old);
});
