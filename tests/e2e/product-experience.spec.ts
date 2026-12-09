import { test, expect, type Page } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const fixture = JSON.parse(
  readFileSync("datasets/fixtures/hardware.json", "utf8"),
);
async function select(page: Page, category: string, name: string) {
  await page
    .getByRole("button", {
      name: `${category} ${(await page.getByTestId(`row-${category}`).getByText("미선택", { exact: true }).count()) ? "추가" : "교체"}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: `${name} · Fixture 선택`, exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}
async function seed(page: Page, request: any, scenario = "valid") {
  const response = await request.post("/api/v1/builds", {
    data: {
      schemaVersion: "1.0.0",
      name: `Phase2 ${crypto.randomUUID()}`,
      components: fixture.scenarios[scenario],
    },
  });
  expect(response.status()).toBe(201);
  const build = await response.json();
  await page.goto("/#builds");
  await page
    .getByRole("button", { name: build.build.name, exact: true })
    .click();
  await expect(page.getByTestId("row-CPU")).toBeVisible();
  return build;
}
test("landing, navigation, command menu and draft recovery", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Build your PC. Before you buy it." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start Building", exact: true })
    .click();
  await select(page, "CPU", "Lab CPU A");
  await page.getByLabel("예산", { exact: true }).fill("1200000");
  await page.getByLabel("용도", { exact: true }).selectOption("Development");
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Explore Parts", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Studio", exact: true }).click();
  await expect(page.getByTestId("row-CPU")).toContainText("Lab CPU A");
  await page.reload();
  await expect(page.getByLabel("예산", { exact: true })).toHaveValue("1200000");
  await expect(page.getByTestId("row-CPU")).toContainText("Lab CPU A");
  await page.getByRole("button", { name: "명령 메뉴", exact: true }).click();
  await page.getByLabel("명령 검색").fill("Guide");
  await page.getByRole("button", { name: "Guide 열기", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "구성을 이해하는 가이드." }),
  ).toBeVisible();
});
test("search, domain filter, sort, product detail and normalized comparison", async ({
  page,
}) => {
  await page.goto("/#explore");
  await page.getByRole("button", { name: "Motherboard", exact: true }).click();
  await page.getByLabel("사양 항목", { exact: true }).selectOption("socket");
  await page.getByLabel("소켓", { exact: true }).selectOption("LAB-A");
  await expect(page.locator(".product-row")).toHaveCount(2);
  await page.getByLabel("정렬", { exact: true }).selectOption("price-asc");
  await expect(page.locator(".product-row").first()).toContainText(
    "Lab Board Compact",
  );
  await page.getByLabel("비교에 추가").nth(0).check();
  await page.getByLabel("비교에 추가").nth(1).check();
  await page
    .getByRole("button", { name: "부품 비교 보기", exact: true })
    .click();
  await expect(page.getByRole("table")).toContainText("128 GiB");
  await page
    .getByRole("button", { name: "Lab Board A · Fixture", exact: true })
    .click();
  await expect(page.getByRole("region", { name: "부품 상세" })).toContainText(
    "source-simbly-authored-v1",
  );
  await page.getByLabel("이름 검색").fill("not-a-product");
  await expect(
    page.getByText("검색 결과가 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "필터 초기화", exact: true }).click();
  await expect(page.locator(".product-row")).toHaveCount(3);
});
test("lock guards replace, remove and quantity; Inspector budget and reset", async ({
  page,
  request,
}) => {
  await seed(page, request);
  await page.getByLabel("예산", { exact: true }).fill("1000000");
  await expect(page.getByLabel("구성 Inspector")).toContainText(
    "65,000원 초과",
  );
  await page.getByRole("button", { name: "Memory 잠금", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Memory 교체", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Memory 제거", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Memory 수량", { exact: true })).toBeDisabled();
  await page
    .getByRole("button", { name: "Revision 저장", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Revision 저장 완료");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Memory 잠금 해제", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Memory 잠금 해제", exact: true })
    .click();
  await page.getByLabel("Memory 수량", { exact: true }).fill("3");
  await expect(page.getByTestId("COMP-05")).toContainText("Incompatible");
  await page.getByRole("button", { name: "Draft 초기화", exact: true }).click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByLabel("Memory 수량", { exact: true })).toHaveValue(
    "1",
  );
  await expect(
    page.getByRole("button", { name: "Memory 교체", exact: true }),
  ).toBeDisabled();
});
test("branch drafts, rename, history restore and archival preserve original", async ({
  page,
  request,
}) => {
  const b = await seed(page, request);
  const base = b.branches[0].headRevisionId;
  const original = await (
    await request.get(`/api/v1/builds/${b.build.id}/revisions/${base}`)
  ).json();
  await page
    .getByRole("button", { name: "What-if · 비교", exact: true })
    .click();
  await page.getByLabel("Branch 이름", { exact: true }).fill("Experiment");
  await page.getByRole("button", { name: "Branch 생성", exact: true }).click();
  await select(page, "GPU", "Lab G1 Long OC");
  await page.getByLabel("작업 Branch").selectOption(b.branches[0].id);
  await expect(page.getByTestId("row-GPU")).toContainText("Lab G1 Short");
  const data = await (await request.get(`/api/v1/builds/${b.build.id}`)).json();
  const branch = data.branches.find((x: any) => x.name === "Experiment");
  await page.getByLabel("작업 Branch").selectOption(branch.id);
  await expect(page.getByTestId("row-GPU")).toContainText("Lab G1 Long OC");
  await page
    .getByRole("button", { name: "Revision 저장", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Revision 저장 완료");
  await page
    .getByRole("button", { name: "What-if · 비교", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Experiment 이름 변경", exact: true })
    .click();
  await page.getByLabel("새 이름", { exact: true }).fill("GPU trial");
  await page
    .getByRole("button", { name: "이름 변경 저장", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Revision 이력", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Revision 보기", exact: true })
    .last()
    .click();
  await page
    .getByRole("button", { name: "새 Revision으로 복원", exact: true })
    .click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("복원 완료");
  const after = await (
    await request.get(`/api/v1/builds/${b.build.id}`)
  ).json();
  expect(after.revisions).toHaveLength(3);
  expect(
    await (
      await request.get(`/api/v1/builds/${b.build.id}/revisions/${base}`)
    ).json(),
  ).toEqual(original);
  await page.getByLabel("작업 Branch").selectOption(b.branches[0].id);
  await page
    .getByRole("button", { name: "What-if · 비교", exact: true })
    .click();
  await page
    .getByRole("button", { name: "GPU trial 삭제", exact: true })
    .click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Branch 보관 완료");
  expect(
    (await (await request.get(`/api/v1/builds/${b.build.id}`)).json()).branches,
  ).toHaveLength(1);
});
test("My Builds rename, duplicate, cross-build compare, export, safe delete", async ({
  page,
  request,
}) => {
  const b = await seed(page, request);
  await page.getByRole("button", { name: "My Builds", exact: true }).click();
  let card = page.locator(".build-card").filter({
    has: page.getByRole("button", { name: b.build.name, exact: true }),
  });
  await card.getByRole("button", { name: "이름 변경", exact: true }).click();
  const name = "Managed " + crypto.randomUUID();
  await page.getByLabel("새 이름").fill(name);
  await page
    .getByRole("button", { name: "이름 변경 저장", exact: true })
    .click();
  card = page
    .locator(".build-card")
    .filter({ has: page.getByRole("button", { name, exact: true }) });
  await card.getByRole("button", { name: "복제", exact: true }).click();
  await expect(
    page.getByRole("button", { name: name + " 사본", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("원본 견적", { exact: true })
    .selectOption(b.branches[0].headRevisionId);
  const copy = page.getByLabel("대안 견적", { exact: true });
  await copy.selectOption({ label: name + " 사본" });
  await page.getByRole("button", { name: "견적 비교", exact: true }).click();
  await expect(page.getByTestId("comparison")).toContainText("0원");
  const downloaded = page.waitForEvent("download");
  await card.getByRole("button", { name: "Export Build", exact: true }).click();
  expect((await downloaded).suggestedFilename()).toContain("simbly-");
  await card.getByRole("button", { name: "삭제", exact: true }).click();
  await page.getByRole("button", { name: "취소", exact: true }).click();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "삭제", exact: true }).click();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  expect(
    (
      await request.get(
        `/api/v1/builds/${b.build.id}/revisions/${b.branches[0].headRevisionId}`,
      )
    ).status(),
  ).toBe(200);
});
test("save conflict preserves draft and offers independent recovery", async ({
  page,
  request,
}) => {
  const b = await seed(page, request);
  await select(page, "GPU", "Lab G1 Long OC");
  const rival = await request.post(`/api/v1/builds/${b.build.id}/revisions`, {
    data: {
      schemaVersion: "1.0.0",
      branchId: b.branches[0].id,
      expectedHead: b.branches[0].headRevisionId,
      message: "Other writer",
      components: fixture.scenarios.valid,
    },
  });
  expect(rival.status()).toBe(201);
  await page
    .getByRole("button", { name: "Revision 저장", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "HEAD_CONFLICT" }),
  ).toContainText("HEAD_CONFLICT");
  await expect(page.getByTestId("row-GPU")).toContainText("Lab G1 Long OC");
  await page
    .getByRole("button", { name: "초안을 별도 견적으로 저장", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("견적 저장 완료");
  await expect(page.getByTestId("row-GPU")).toContainText("Lab G1 Long OC");
});
test("compatibility preview separates Unknown and incompatible candidates", async ({
  page,
  request,
}) => {
  await seed(page, request);
  await page.getByRole("button", { name: "GPU 교체", exact: true }).click();
  await page.getByLabel("현재 구성과의 호환성").selectOption("Unknown");
  await expect(page.locator(".product-row")).toHaveCount(1);
  await expect(page.locator(".product-row")).toContainText("Undocumented");
  await page.getByLabel("현재 구성과의 호환성").selectOption("Compatible");
  await expect(page.locator(".product-row")).toHaveCount(1);
  await expect(page.locator(".product-row")).toContainText("G1 Short");
  await page.getByLabel("현재 구성과의 호환성").selectOption("Incompatible");
  await expect(page.locator(".product-row")).toHaveCount(1);
  await expect(page.locator(".product-row")).toContainText("Long OC");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "GPU 교체", exact: true }),
  ).toBeFocused();
});
test("API timeout and offline errors preserve selections", async ({
  page,
  request,
}) => {
  await seed(page, request);
  await page.route("**/api/v1/catalog/search?**", async (route) => {
    await new Promise((r) => setTimeout(r, 12500));
    try {
      await route.continue();
    } catch {
      /* Timeout aborted. */
    }
  });
  await page.getByRole("button", { name: "CPU 교체", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "TIMEOUT" }),
  ).toContainText("TIMEOUT", {
    timeout: 16000,
  });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("row-CPU")).toContainText("Lab CPU A");
  await page.context().setOffline(true);
  await expect(
    page.getByRole("alert").filter({ hasText: "네트워크 연결" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Revision 저장", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "NETWORK" }),
  ).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByTestId("row-CPU")).toContainText("Lab CPU A");
});
test("desktop, tablet, mobile screenshots, focus, dark theme and response measurements", async ({
  page,
  request,
}) => {
  mkdirSync("test-results/phase2-screenshots", { recursive: true });
  const metrics: any = {
    environment: "local Next dev / Chromium / Fixture 19 SKU",
    screens: [],
    requests: 0,
  };
  page.on("request", (r) => {
    if (r.url().includes("/api/v1")) metrics.requests++;
  });
  const start = performance.now();
  await page.goto("/");
  await page
    .getByRole("button", { name: "Start Building", exact: true })
    .waitFor({ state: "visible" });
  metrics.initialPageMs = Math.round(performance.now() - start);
  await page.screenshot({
    path: "test-results/phase2-screenshots/landing-desktop.png",
    fullPage: true,
  });
  await seed(page, request);
  await page
    .getByLabel("견적 이름", { exact: true })
    .fill("Precision workstation");
  await expect(page.getByTestId("total")).toHaveText("1,065,000원");
  for (const [name, width, height] of [
    ["desktop", 1440, 1000],
    ["tablet", 834, 1112],
    ["mobile", 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByTestId("row-CPU")).toBeVisible();
    const size = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(size.scrollWidth).toBeLessThanOrEqual(size.width);
    await page.screenshot({
      path: `test-results/phase2-screenshots/studio-${name}.png`,
      fullPage: true,
    });
    if (width < 1180) {
      await page
        .getByRole("button", { name: "Inspector", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toContainText("1,065,000원");
      await page.keyboard.press("Escape");
    }
    metrics.screens.push({ name, height, ...size });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const replace = performance.now();
  await select(page, "GPU", "Lab G1 Long OC");
  await expect(page.getByTestId("total")).toHaveText("1,165,000원");
  metrics.replacementIncludingSelectorMs = Math.round(
    performance.now() - replace,
  );
  await page.getByRole("button", { name: "다크 모드", exact: true }).click();
  await page.screenshot({
    path: "test-results/phase2-screenshots/studio-dark.png",
    fullPage: true,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page
      .locator("body")
      .evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches),
  ).toBe(true);
  await page.getByRole("button", { name: "CPU 교체", exact: true }).click();
  await page.keyboard.press("Tab");
  const inside = await page.evaluate(
    () => !!document.querySelector("dialog")?.contains(document.activeElement),
  );
  expect(inside).toBe(true);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "CPU 교체", exact: true }),
  ).toBeFocused();
  writeFileSync(
    "test-results/phase2-metrics.json",
    JSON.stringify(metrics, null, 2),
  );
});
test("measured API search, repeated engine changes and comparison latency", async ({
  page,
  request,
}) => {
  const result: any = {
    environment:
      "local Next dev proxy / Spring / PostgreSQL / TS CLI; 19 Fixture SKU; warm sequential samples",
    samples: 5,
  };
  for (const [key, path, payload] of [
    [
      "searchMs",
      "/api/v1/catalog/search?category=GPU&page=1&pageSize=5",
      undefined,
    ],
    [
      "evaluationMs",
      "/api/v1/evaluations",
      { schemaVersion: "1.0.0", components: fixture.scenarios.valid },
    ],
  ] as const) {
    const times = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      const r = payload
        ? await request.post(path, { data: payload })
        : await request.get(path);
      expect(r.status()).toBe(200);
      await r.json();
      times.push(Math.round(performance.now() - start));
    }
    result[key] = times;
  }
  const b = await (
    await request.post("/api/v1/builds", {
      data: {
        schemaVersion: "1.0.0",
        name: "Metrics " + crypto.randomUUID(),
        components: fixture.scenarios.valid,
      },
    })
  ).json();
  const head = b.branches[0].headRevisionId;
  const changes = [];
  for (let i = 0; i < 10; i++) {
    const components = fixture.scenarios[i % 2 ? "valid" : "gpuLength"];
    const start = performance.now();
    const r = await request.post("/api/v1/evaluations", {
      data: { schemaVersion: "1.0.0", components },
    });
    expect(r.status()).toBe(200);
    const evaluated = await r.json();
    expect(evaluated.compatibility.aggregateStatus).toBe(
      i % 2 ? "Compatible" : "Incompatible",
    );
    changes.push(Math.round(performance.now() - start));
  }
  result.repeatedChangeMs = changes;
  const compare = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    const r = await request.get(
      `/api/v1/comparisons?baseBuild=${b.build.id}&base=${head}&alternativeBuild=${b.build.id}&alternative=${head}`,
    );
    expect(r.status()).toBe(200);
    expect((await r.json()).unchanged).toHaveLength(8);
    compare.push(Math.round(performance.now() - start));
  }
  result.comparisonMs = compare;
  await page.goto("/#studio");
  const contrast: any = {};
  for (const mode of ["light", "dark"]) {
    if (mode === "dark")
      await page
        .getByRole("button", { name: "다크 모드", exact: true })
        .click();
    contrast[mode] = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return Object.fromEntries(
        [
          "--bg",
          "--surface",
          "--text",
          "--muted",
          "--accent",
          "--green",
          "--red",
          "--amber",
          "--unknown",
        ].map((k) => [k, style.getPropertyValue(k).trim()]),
      );
    });
  }
  result.colorTokens = contrast;
  mkdirSync("test-results", { recursive: true });
  writeFileSync(
    "test-results/phase2-api-metrics.json",
    JSON.stringify(result, null, 2),
  );
});
