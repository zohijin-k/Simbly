// 화면의 실제 캔버스 픽셀에서 정지 장면의 내용과 비율을 검증한다.
import { test, expect } from "@playwright/test";
import { collectErrors, open } from "./support.mjs";

const COLORS = {
  light: { runner: "#e7834a", tree: "#5d8c70", coin: "#f2b632", drone: "#3d4a57", sun: "#fbe3a6" },
  dark: { runner: "#d9784a", tree: "#233a33", coin: "#e9b949", drone: "#c9d3dd", sun: "#e8e3c4" },
};

// 기본 '단계로 찾기'는 장면 하나, '직접 비교'는 나란히 두 장면을 정지 상태로 보여 준다.
const MODES = [["단계로 찾기", 1], ["직접 비교", 2]];

for (const [width, height, colorScheme] of [[1494, 948, "light"], [1280, 720, "light"], [390, 844, "dark"]]) {
 for (const [mode, sceneCount] of MODES) {
  test.describe(`${width} ${colorScheme} ${mode}`, () => {
    test.use({ viewport: { width, height }, colorScheme, reducedMotion: "reduce" });
    test("GPU 모션 줄이기 · 캐릭터·나무·동전·드론이 있는 정지 장면과 원형 해", async ({ page }, testInfo) => {
      const errors = collectErrors(page);
      await open(page, "#/studio/gpu");
      await expect(page.getByRole("radio", { name: "단계로 찾기", exact: true })).toHaveAttribute("aria-checked", "true");
      if (mode === "직접 비교") await page.getByRole("radio", { name: mode, exact: true }).click();
      const stage = page.locator('[data-stage="gpu"]');
      await expect(stage).toHaveAttribute("data-activity", "paused");
      const scenes = stage.locator("canvas.scene");
      await expect(scenes).toHaveCount(sceneCount);
      const snapshot = () => scenes.evaluateAll((canvases, colors) => canvases.map(canvas => {
        const { width, height } = canvas;
        const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
        const rgb = Object.fromEntries(Object.entries(colors).map(([k, hex]) => [
          k, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)),
        ]));
        const counts = Object.fromEntries(Object.keys(rgb).map(k => [k, 0]));
        let left = width, top = height, right = -1, bottom = -1;
        for (let i = 0; i < data.length; i += 4) {
          for (const [k, c] of Object.entries(rgb)) {
            if (data[i] !== c[0] || data[i + 1] !== c[1] || data[i + 2] !== c[2] || data[i + 3] !== 255) continue;
            counts[k]++;
            if (k === "sun") {
              const x = (i / 4) % width, y = Math.floor(i / 4 / width);
              left = Math.min(x, left); right = Math.max(x, right);
              top = Math.min(y, top); bottom = Math.max(y, bottom);
            }
          }
        }
        return {
          counts,
          correctSize: width === Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2))
            && height === Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 2)),
          sunRatio: (right - left + 1) / (bottom - top + 1),
          image: canvas.toDataURL(),
        };
      }), COLORS[colorScheme]);
      // ResizeObserver delivery can wait for the first rendered layout in
      // WebKit. Wait for the actual backing-store invariant, not wall time.
      await expect.poll(() => scenes.evaluateAll(canvases => canvases.map(canvas =>
        canvas.clientWidth > 0 && canvas.clientHeight > 0 &&
        canvas.width === Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)) &&
        canvas.height === Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 2))
      )), {timeout: 5000}).toEqual(Array(sceneCount).fill(true));
      const first = await snapshot();
      // WebKit에서 Playwright page.screenshot() 자체가 CSP에 막힌 임시 스타일을 삽입한다.
      // 실제 검증 대상인 캔버스 PNG를 그대로 첨부해 페이지 CSP 검사는 유지한다.
      for (const [index, frame] of first.entries())
        await testInfo.attach(`GPU 모션 줄이기 장면 ${index + 1}`, {
          body: Buffer.from(frame.image.split(",")[1], "base64"), contentType: "image/png",
        });
      for (const frame of first) {
        expect(frame.correctSize).toBe(true);
        for (const [object, count] of Object.entries(frame.counts))
          expect(count, object).toBeGreaterThan(5);
        expect(frame.sunRatio).toBeGreaterThan(0.85);
        expect(frame.sunRatio).toBeLessThan(1.15);
      }
      await page.waitForTimeout(400);
      expect((await snapshot()).map(s => s.image)).toEqual(first.map(s => s.image));
      expect(errors).toEqual([]);
    });
  });
 }
}
