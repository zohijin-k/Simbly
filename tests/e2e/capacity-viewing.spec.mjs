// 메모리 · 저장 공간의 용량 카드: 보고 있는 용량에는 '보는 중' 글자를, 기준으로 저장한 용량에는 선택 표시를 따로 보여 준다.
// 저장 규칙은 그대로다: 보는 용량만 바뀌는 동작은 기준을 만들지 않는다.
import { test, expect } from "@playwright/test";
import { open, stored, pick, horizontalOverflow, STORE_KEY } from "./support.mjs";

const WORKSPACE = { open: ["browser", "photo"], data: [], overrides: {} };
const LIB = ["apps", "photos"];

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

// 메모리: 카드(label) 안의 라디오가 용량을 나타낸다.
const memoryCard = (page, cap) => page.locator("label.memory-capacity-option").filter({ has: page.locator(`input[data-capacity="${cap}"]`) });
const memoryRadio = (page, cap) => page.locator(`input[name="memory-capacity"][data-capacity="${cap}"]`);
// 저장 공간: 저장 용량 카드.
const storageCard = (page, gb) => page.locator("label.svc-enough-opt").filter({ has: page.locator(`input[name="enough-storage-cap"][data-value="${gb}"]`) });
const storageRadio = (page, gb) => page.locator(`input[name="enough-storage-cap"][data-value="${gb}"]`);
const mark = (card) => card.locator(".viewing-mark");
/** 문서 기준의 카드 크기와 위치 [너비, 높이, 왼쪽, 위] (화면이 스크롤되어도 같다). */
const box = (card) =>
  card.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [r.width, r.height, r.left + scrollX, r.top + scrollY].map((n) => Math.round(n * 100) / 100);
  });
// 기준을 처음 저장하면 카드 아래에 '저장됨 · 다음' 줄이 생겨 묶음이 위로 올라간다(이 표시와 무관한 기존 동작).
// 그래서 처음 저장하는 흐름에서는 크기와 가로 위치만 비교한다.
const sizeOf = async (card) => (await box(card)).slice(0, 3);

/** 보는 중 표시는 정확히 한 카드에만 보인다. */
async function expectViewing(page, cards, shown) {
  for (const [key, card] of cards) {
    if (key === shown) await expect(mark(card)).toBeVisible();
    else await expect(mark(card)).toBeHidden();
  }
  await expect(mark(cards.get(shown))).toHaveText("보는 중");
}

for (const [width, height, colorScheme] of [[1280, 720, "light"], [390, 844, "dark"]]) {
  test.describe(`${width}×${height} ${colorScheme}`, () => {
    test.use({ viewport: { width, height }, colorScheme });

    test("메모리: 보는 용량에 '보는 중'을 표시하고, 직접 고르면 같은 카드에 선택 표시도 함께 보인다", async ({ page }) => {
      await open(page, "#/studio/memory");
      const cards = new Map([16, 24, 32].map((cap) => [cap, memoryCard(page, cap)]));
      // 처음에는 장면의 기본 용량을 보고 있을 뿐, 기준은 없다.
      await expect(page.locator(".memory-verdict")).toContainText("16GB 기준");
      await expectViewing(page, cards, 16);
      await expect(page.locator('input[name="memory-capacity"]:checked')).toHaveCount(0);
      await expect(cards.get(16)).toHaveAttribute("data-viewing", "true");
      await expect(cards.get(16)).not.toHaveClass(/\bon\b/);
      expect((await choices(page)).memory).toBeUndefined();
      const size = await sizeOf(cards.get(16));

      // 직접 고르면 그 용량을 보면서 기준으로 저장한다: 둘 다 같은 카드에 보인다.
      await pick(page, 'input[name="memory-capacity"][data-capacity="24"]');
      await expect(page.locator(".memory-verdict")).toContainText("24GB 기준");
      await expectViewing(page, cards, 24);
      await expect(memoryRadio(page, 24)).toBeChecked();
      await expect(cards.get(24)).toHaveClass(/\bon\b/);
      await expect(memoryRadio(page, 16)).not.toBeChecked();
      expect((await choices(page)).memory.capacityGb).toBe(24);
      // 표시가 옮겨 가도 카드 크기는 그대로다.
      expect(await sizeOf(cards.get(16))).toEqual(size);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("메모리: 보는 용량과 저장한 기준이 다르면 '보는 중'과 선택 표시를 서로 다른 카드에 따로 보여 준다", async ({ page }) => {
      const saved = { capacityGb: 24, workspace: WORKSPACE };
      await seed(page, { memory: { workspace: WORKSPACE, focusCap: 16 }, choices: { memory: saved } });
      await open(page, "#/studio/memory");
      const cards = new Map([16, 24, 32].map((cap) => [cap, memoryCard(page, cap)]));
      await expect(page.locator(".memory-verdict")).toContainText("16GB 기준");
      await expectViewing(page, cards, 16);
      await expect(memoryRadio(page, 24)).toBeChecked();
      await expect(memoryRadio(page, 16)).not.toBeChecked();
      await expect(cards.get(24)).toHaveClass(/\bon\b/);
      await expect(cards.get(16)).not.toHaveClass(/\bon\b/);
      await expect(cards.get(24)).toHaveAttribute("data-viewing", "false");

      // 화면 읽기 프로그램: 보는 카드의 설명에만 '보는 중'이 붙고, 선택 여부는 라디오의 checked로 따로 읽힌다.
      await expect(memoryRadio(page, 16)).toHaveAttribute("aria-describedby", "capacity-status-16 capacity-viewing-16");
      await expect(memoryRadio(page, 24)).toHaveAttribute("aria-describedby", "capacity-status-24");
      await expect(page.getByRole("radio", { name: "16GB", exact: true })).toHaveAccessibleDescription(/보는 중$/);
      await expect(page.getByRole("radio", { name: "24GB", exact: true })).not.toHaveAccessibleDescription(/보는 중/);
      expect((await choices(page)).memory).toEqual(saved);

      // 이미 기준이 있을 때 다른 용량을 고르면 표시만 옮겨 가고, 카드의 크기와 위치는 그대로다.
      const before = await Promise.all([16, 24, 32].map((cap) => box(cards.get(cap))));
      await pick(page, 'input[name="memory-capacity"][data-capacity="32"]');
      await expectViewing(page, cards, 32);
      await expect(memoryRadio(page, 32)).toBeChecked();
      expect(await Promise.all([16, 24, 32].map((cap) => box(cards.get(cap))))).toEqual(before);
    });

    test("메모리: 열린 앱이 없으면 보는 용량만 바뀌고 기준은 생기지 않는다", async ({ page }) => {
      await open(page, "#/studio/memory");
      await page.getByRole("button", { name: "선택 해제" }).click();
      // 빈 작업에서는 숨겨지는 용량 카드의 클릭 경로를 직접 확인한다.
      await memoryRadio(page, 32).dispatchEvent("click");
      await expect(page.locator(".memory-verdict")).toContainText("32GB 기준");
      await expect(memoryCard(page, 32)).toHaveAttribute("data-viewing", "true");
      await expect(memoryCard(page, 16)).toHaveAttribute("data-viewing", "false");
      await expect(page.locator('input[name="memory-capacity"]:checked')).toHaveCount(0);
      expect((await choices(page)).memory).toBeUndefined();
    });

    test("저장 공간: 보는 용량에 '보는 중'을 표시하고, 직접 고르면 같은 카드에 선택 표시도 함께 보인다", async ({ page }) => {
      await open(page, "#/studio/storage");
      const cards = new Map([512, 1000, 2000].map((gb) => [gb, storageCard(page, gb)]));
      await expect(page.locator('[data-stage="storage-fill"] .workspace-caption')).toContainText("512GB 기준");
      await expectViewing(page, cards, 512);
      await expect(page.locator('input[name="enough-storage-cap"]:checked')).toHaveCount(0);
      expect((await choices(page)).storage).toBeUndefined();
      // 화면 읽기 프로그램: 카드 이름에 '보는 중'이 함께 읽힌다.
      await expect(page.getByRole("radio", { name: /^512GB.*보는 중$/ })).toHaveCount(1);
      await expect(page.getByRole("radio", { name: /보는 중/ })).toHaveCount(1);
      const size = await sizeOf(cards.get(512));

      await pick(page, 'input[name="enough-storage-cap"][data-value="1000"]');
      await expect(page.locator('[data-stage="storage-fill"] .workspace-caption')).toContainText("1TB 기준");
      await expectViewing(page, cards, 1000);
      await expect(storageRadio(page, 1000)).toBeChecked();
      await expect(storageRadio(page, 512)).not.toBeChecked();
      expect((await choices(page)).storage).toEqual({ capacityGb: 1000, lib: LIB });
      await expect(page.getByRole("radio", { name: /^1TB.*보는 중$/, checked: true })).toHaveCount(1);
      expect(await sizeOf(cards.get(512))).toEqual(size);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("저장 공간: 큰 용량으로 바꿔 보면 '보는 중'만 옮겨 가고, 저장한 기준의 선택 표시는 그대로다", async ({ page }) => {
      const saved = { capacityGb: 512, lib: LIB };
      await seed(page, { storage: { lib: LIB, copy: "video", capacityGb: 512, extraCap: null }, choices: { storage: saved } });
      await open(page, "#/studio/storage");
      const cards = new Map([512, 1000, 2000].map((gb) => [gb, storageCard(page, gb)]));
      // 저장한 기준을 보고 있으면 둘 다 같은 카드에 보인다.
      await expectViewing(page, cards, 512);
      await expect(storageRadio(page, 512)).toBeChecked();

      // 파일이 넘쳐 '1TB로 바꿔 보기'를 누르면 보는 용량만 바뀐다(기준은 만들지도 바꾸지도 않는다).
      for (let i = 0; i < 6; i++) await page.locator('[data-file="game"] [data-action="add-file"]').click();
      await page.getByRole("button", { name: "1TB로 바꿔 보기" }).click();
      await expect(page.locator('[data-stage="storage-fill"] .workspace-caption')).toContainText("1TB 기준");
      await expectViewing(page, cards, 1000);
      await expect(storageRadio(page, 512)).toBeChecked();
      await expect(storageRadio(page, 1000)).not.toBeChecked();
      await expect(page.getByRole("radio", { name: /^1TB.*보는 중$/, checked: false })).toHaveCount(1);
      await expect(page.getByRole("radio", { name: /^512GB/, checked: true })).toHaveCount(1);
      expect((await choices(page)).storage).toEqual(saved);
    });
  });
}
