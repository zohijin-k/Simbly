// 화면 테스트 공용: 화면과 같은 엔진 함수 · 같은 데이터로 기대값을 계산한다.
import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { loadServiceConfig } from "../../engine/experience.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
export const config = loadServiceConfig(read("data/service/demo1.json"));
export const STORE_KEY = "simbly.v3.state.2";

/** 콘솔 오류와 처리되지 않은 예외를 모은다. */
export function collectErrors(page) {
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

/** 앱이 첫 화면을 다 그릴 때까지 기다린다(app.js가 html[data-ready]를 붙인다). */
export async function open(page, hash, query = "") {
  await page.goto(`${query}${hash}`);
  await expect(page.locator("html")).toHaveAttribute("data-ready", "true");
}

/** 지금 주소의 화면이 바뀐 뒤 그려지기를 기다린다. */
export async function waitRoute(page, hash) {
  await page.waitForURL((u) => u.hash === hash);
  await expect(page.locator("main#app > *").first()).toBeVisible();
}

export const stored = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), STORE_KEY);

/** 문서와 body 모두 가로로 넘치지 않아야 한다. */
export async function horizontalOverflow(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw;
  });
}

/** 사용자가 누르는 라벨을 눌러 라디오를 고르고, 고른 상태가 됐는지 확인한다. */
export async function pick(page, inputSelector, nth = null) {
  const inputs = page.locator(inputSelector);
  const input = nth === null ? inputs : inputs.nth(nth);
  const id = await input.getAttribute("id");
  const label = id ? page.locator(`label[for="${id}"]`) : page.locator("label").filter({ has: input });
  await label.click();
  await expect(input).toBeChecked();
}
