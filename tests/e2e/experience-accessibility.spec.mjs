import { test, expect } from "@playwright/test";
import { cpuComparison } from "../../engine/experience.mjs";
import { config, open } from "./support.mjs";

for (const [width, height, colorScheme] of [[1494, 948, "light"], [1280, 720, "light"], [390, 844, "dark"]]) {
 // 기본 '단계로 찾기'(장면 하나)와 '직접 비교'(나란히 두 장면) 모두 같은 키 안내를 쓴다.
 for (const mode of ["단계로 찾기", "직접 비교"]) {
  test.describe(`GPU ${width} ${colorScheme} ${mode}`, () => {
    test.use({ viewport: { width, height }, colorScheme });
    test("키보드로 포커스하면 안내가 나타나고, 장면을 움직이거나 마우스로 누르면 숨겨진다", async ({ page }) => {
      await open(page, "#/studio/gpu");
      if (mode === "직접 비교") await page.getByRole("radio", { name: mode, exact: true }).click();
      const landscape = page.getByRole("radio", { name: "풍경", exact: true });
      await landscape.click();
      const stage = page.locator('[data-stage="gpu"]');
      const scenes = stage.locator("canvas.scene");
      const scene = scenes.first();
      const hint = stage.locator(".scene-key-hint").first();
      await expect(hint).toBeHidden();
      // 장면 바로 뒤의 초점 위치에서 Shift+Tab으로 첫 장면에 키보드 초점을 준다.
      if (mode === "직접 비교") await scenes.nth(1).focus();
      else await landscape.focus();
      await page.keyboard.press("Shift+Tab");
      await expect(scene).toBeFocused();
      await expect(hint).toBeVisible();
      await expect(hint).toHaveText("W A S D · 방향키로 이동");
      await expect(stage).toHaveAttribute("data-activity", "paused");
      await expect(stage).toHaveAttribute("data-interacted", "false");

      // The landscape's ground moves with the camera. Sample below the animated birds.
      const ground = () => scene.evaluate((canvas) => {
        const { width, height } = canvas;
        const pixels = canvas.getContext("2d").getImageData(0, Math.floor(height * 0.75), width, 1).data;
        return pixels[3] ? pixels.join(",") : null;
      });
      await expect.poll(ground).not.toBeNull();
      const before = await ground();
      await page.keyboard.down("ArrowRight");
      try {
        await expect(stage).toHaveAttribute("data-interacted", "true");
        await expect.poll(ground).not.toBe(before);
      } finally {
        await page.keyboard.up("ArrowRight");
      }
      await expect(scene).toBeFocused();
      await expect(hint).toBeHidden();

      await page.locator('.gpu-choice-row [data-action="reset"]').click();
      await scene.click();
      await expect(scene).toBeFocused();
      await expect(stage).toHaveAttribute("data-interacted", "false");
      await expect(hint).toBeHidden();
    });
  });
 }
}

test("CPU 내보내기는 완료 시에만 시간을 라이브 영역에 넣는다: 단계마다 그 단계의 시간, 직접 비교는 조건별 시간", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, "#/studio/cpu");
  const completion = page.locator("[data-cpu-completion]");
  const running = page.locator('[data-stage="cpu"] [data-phase="running"]').first();
  await expect(completion).toHaveAttribute("aria-live", "polite");
  await expect(completion).toBeEmpty();
  const { rows } = cpuComparison(config, { complexity: "normal", multipliers: config.cpu.multipliers });

  // 단계로 찾기: 가장 빠른 조건부터 한 단계씩, 끝났을 때 그 단계의 완료 시간만 한 번 넣는다.
  const fastest = [...rows].sort((a, b) => b.multiplier - a.multiplier)[0];
  await page.locator('[data-action="run"]').click();
  await expect(running).toBeVisible();
  await expect(completion).toBeEmpty();
  await expect(completion).toHaveText(`1단계 사진 내보내기 완료. ${fastest.seconds.toFixed(2)}초`, { timeout: 30_000 });
  await page.locator('[data-steps="cpu"] [data-answer="ok"]').click();
  await expect(completion).toBeEmpty();

  // 직접 비교: 지금처럼 조건별 시간을 한 문장으로 넣는다.
  await page.getByRole("radio", { name: "직접 비교", exact: true }).click();
  await page.locator('[data-action="run"]').click();
  await expect(running).toBeVisible();
  await expect(completion).toBeEmpty();
  const times = rows.map(({ multiplier, seconds }) => {
    const label = multiplier === 1 ? "기준 속도" : `${multiplier}배 빠른 처리`;
    return `${label} ${seconds.toFixed(2)}초`;
  });
  await expect(completion).toHaveText(`사진 내보내기 완료. ${times.join(", ")}`, { timeout: 30_000 });
  await page.locator('[data-action="reset"]').click();
  await expect(completion).toBeEmpty();
});
