// 화면의 실제 캔버스 픽셀에서 정지 장면의 내용과 비율을 검증한다.
import { test, expect } from "@playwright/test";
import { collectErrors, open } from "./support.mjs";

const COLORS = {
  light: { runner: "#e7834a", tree: "#5d8c70", coin: "#f2b632", drone: "#3d4a57", sun: "#fbe3a6" },
  dark: { runner: "#d9784a", tree: "#233a33", coin: "#e9b949", drone: "#c9d3dd", sun: "#e8e3c4" },
};

for (const [width, height, colorScheme] of [[1494, 948, "light"], [1280, 720, "light"], [390, 844, "dark"]]) {
  test.describe(`${width} ${colorScheme}`, () => {
    test.use({ viewport: { width, height }, colorScheme, reducedMotion: "reduce" });
    test("GPU 모션 줄이기 · 캐릭터·나무·동전·드론이 있는 정지 장면과 원형 해", async ({ page }, testInfo) => {
      const errors = collectErrors(page);
      await open(page, "#/studio/gpu");
      const stage = page.locator('[data-stage="gpu"]');
      await expect(stage).toHaveAttribute("data-activity", "paused");
      const scenes = stage.locator("canvas.scene");
      await expect(scenes).toHaveCount(2);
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
      await page.waitForTimeout(200);
      await testInfo.attach("GPU 모션 줄이기 화면", { body: await page.screenshot(), contentType: "image/png" });
      const first = await snapshot();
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
