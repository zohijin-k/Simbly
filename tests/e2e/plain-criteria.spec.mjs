// 작업과 기준의 기준 문장: 쉬운 말로 쓰고, 숫자는 엔진 값 그대로이며, 카드마다 '사양표에서 찾는 곳' 한 줄을 붙인다.
// 저장된 기록(choices)은 읽기만 한다.
import { test, expect } from "@playwright/test";
import { cpuComparison, gpuSteps, memoryComparison } from "../../engine/experience.mjs";
import { config, collectErrors, open, stored, horizontalOverflow, STORE_KEY } from "./support.mjs";

const FPS = gpuSteps(config, "fps");
const LATENCY = gpuSteps(config, "latency");
const PACING = gpuSteps(config, "pacing");
const CUSTOM = [{ fps: 60, latencyMs: 0, pacing: "steady" }, { fps: 30, latencyMs: 150, pacing: "steady" }];
const WORKSPACE = { open: ["browser", "messenger", "photo"], data: [], overrides: {} };
const CHOICES = {
  cpu: { complexity: "normal", multiplier: 1.5, compared: [1, 1.5, 2] },
  gpu: {
    fps: { lane: FPS[1], compared: FPS },
    latency: { lane: LATENCY[1], compared: LATENCY },
    pacing: { lane: PACING[1], compared: PACING },
    custom: { lane: CUSTOM[1], compared: CUSTOM },
    unknown: { lane: PACING[1] },
  },
  memory: { capacityGb: 16, workspace: WORKSPACE },
  storage: { capacityGb: 512, lib: ["apps", "photos"], copy: { sizeGb: 45, speedMBps: 1500, compared: [500, 1500, 3000] } },
};
const HINTS = {
  cpu: "이 체험의 시간은 가상입니다. 같은 작업의 시간을 비교한 리뷰에서 제품 간 차이를 보세요.",
  gpu: "쓰려는 게임이나 앱의 fps를 측정한 리뷰를 보세요. fps는 해상도와 설정에 따라서도 달라집니다.",
  memory: "사양표의 '메모리' 또는 'RAM' 항목(GB)입니다.",
  storage: "사양표의 '저장 장치' 또는 'SSD' 항목입니다. 전송 속도는 표기하지 않는 제품도 있습니다.",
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
const card = (page, id) => page.locator(`li[data-summary="${id}"]`);

for (const [width, height, colorScheme] of [[1280, 720, "light"], [390, 844, "dark"]]) {
  test.describe(`${width}×${height} ${colorScheme}`, () => {
    test.use({ viewport: { width, height }, colorScheme });

    test("네 카드가 쉬운 말 문장과 '사양표에서 찾는 곳'을 보여 주고, 숫자는 엔진 값 그대로다", async ({ page }) => {
      const errors = collectErrors(page);
      await seed(page, { choices: CHOICES });
      await open(page, "#/my-specs");

      // CPU: 기다린 시간이 문장이고, 배율은 작은 글씨다. 핵심 숫자(완료 시간)는 그대로 크게 보인다.
      const seconds = cpuComparison(config, { complexity: "normal" }).rows.find((r) => r.multiplier === 1.5).seconds.toFixed(2);
      expect(seconds).toBe("4.00");
      await expect(card(page, "cpu").locator(".svc-sum-text")).toContainText(`사진 32장 내보내기를 ${seconds}초까지 기다릴 수 있음`);
      await expect(card(page, "cpu").locator(".saved-condition-detail")).toHaveText("기준 속도보다 1.5배 빠른 가상 조건");
      await expect(card(page, "cpu").locator(".svc-sum-cond")).toContainText(`${seconds}초`);
      await expect(card(page, "cpu")).not.toContainText("안에 끝내는 정도면 충분");

      // GPU: 항목이 바꾼 설정 하나만 말한다. 프레임 간격 · 입력→프레임 ms는 문장에 없다.
      const gpu = (criterion) => card(page, "gpu").locator(`[data-gpu-criterion="${criterion}"] .svc-sum-text`);
      await expect(gpu("fps")).toContainText(`화면이 1초에 ${FPS[1].fps}번 바뀌어도 괜찮음`);
      await expect(gpu("latency")).toContainText(`조작하고 ${LATENCY[1].latencyMs / 1000}초 늦게 반응해도 괜찮음`);
      await expect(gpu("pacing")).toContainText("간격이 조금 불규칙해도 괜찮음");
      for (const criterion of ["fps", "latency", "pacing"]) await expect(gpu(criterion)).not.toContainText(/프레임 간격|입력→프레임/);
      // 예전 기록(직접 설정 · 항목 미상)은 지금 문장 그대로다.
      for (const criterion of ["custom", "unknown"])
        await expect(gpu(criterion)).toContainText(/프레임 간격 평균 \d+\.\d ms · 입력→프레임 \d+ ms 정도의 움직임이면 충분/);

      // 메모리 · 저장 공간.
      const memory = memoryComparison(config, WORKSPACE, [16]);
      await expect(card(page, "memory").locator(".svc-sum-text")).toContainText(
        `고른 앱을 함께 열면 약 ${memory.totalGb}GB 필요 · 16GB면 ${memory.rows[0].remainingGb.value}GB 남음`,
      );
      await expect(card(page, "memory").locator(".svc-sum-cond")).toContainText("16GB");
      await expect(card(page, "storage").locator(".svc-sum-text")).toContainText(
        "512GB에 내 파일을 넣고 457GB 남음 · 45GB 옮기기에 30.0초면 충분",
      );
      await expect(card(page, "storage").locator(".svc-sum-cond")).toContainText("512GB · 1500 MB/s");

      // 카드마다 '사양표에서 찾는 곳' 한 줄(GPU는 카드에 한 번).
      for (const [id, text] of Object.entries(HINTS)) {
        const hint = card(page, id).locator("[data-spec-hint]");
        await expect(hint).toHaveCount(1);
        await expect(hint).toHaveText(`사양표에서 찾는 곳 ${text}`);
        await expect(hint).toBeVisible();
      }
      // 구매 추천이 아니라는 안내는 그대로다.
      await expect(page.locator('[data-section="not-recommendation"]')).toHaveText(
        "가상 체험에서 고른 기준입니다. 실제 제품의 성능이나 구매 추천을 의미하지 않습니다.",
      );
      // 읽기만 한다.
      expect((await stored(page)).service.choices).toEqual(CHOICES);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test("기준이 가장 좋은 조건일 때와 모자랄 때의 문장, 그리고 아직 고르지 않은 카드", async ({ page }) => {
      const heavy = { open: ["browser", "photo", "video", "game"], data: [], overrides: {} };
      await seed(page, {
        choices: {
          cpu: { complexity: "normal", multiplier: 1, compared: [1, 1.5, 2] },
          gpu: {
            fps: { lane: FPS[0], compared: FPS },
            latency: { lane: LATENCY[0], compared: LATENCY },
            pacing: { lane: PACING[0], compared: PACING },
          },
          memory: { capacityGb: 16, workspace: heavy },
        },
      });
      await open(page, "#/my-specs");
      await expect(card(page, "cpu").locator(".svc-sum-text")).toContainText("사진 32장 내보내기를 6.00초까지 기다릴 수 있음");
      await expect(card(page, "cpu").locator(".saved-condition-detail")).toHaveText("기준 속도의 가상 조건");
      const gpu = (criterion) => card(page, "gpu").locator(`[data-gpu-criterion="${criterion}"] .svc-sum-text`);
      await expect(gpu("fps")).toContainText(`화면이 1초에 ${FPS[0].fps}번 바뀌어도 괜찮음`);
      await expect(gpu("latency")).toContainText("추가 지연 없이 바로 반응해야 편함");
      await expect(gpu("pacing")).toContainText("화면이 고른 간격으로 바뀌어야 편함");
      const over = memoryComparison(config, heavy, [16]);
      expect(over.rows[0].fits).toBe(false);
      await expect(card(page, "memory").locator(".svc-sum-text")).toContainText(
        `고른 앱을 함께 열면 약 ${over.totalGb}GB 필요 · 16GB면 ${over.rows[0].overGb.value}GB 모자람`,
      );
      // 아직 고르지 않은 카드는 문장도 '사양표에서 찾는 곳'도 없다.
      await expect(card(page, "storage")).toHaveAttribute("data-pending", "true");
      await expect(card(page, "storage").locator("[data-spec-hint]")).toHaveCount(0);
    });
  });
}
