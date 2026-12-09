import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const fixture = JSON.parse(
  readFileSync("datasets/fixtures/hardware.json", "utf8"),
);
test("real optimizer: partial build, GPU lock, requirements, inspect, compare, atomic branch and immutable origin", async ({
  page,
  request,
}) => {
  const created = await request.post("/api/v1/builds", {
    data: {
      schemaVersion: "1.0.0",
      name: `Phase3 ${crypto.randomUUID()}`,
      components: fixture.scenarios.valid.filter((x: any) =>
        ["CPU", "GPU"].includes(x.slotKey),
      ),
    },
  });
  expect(created.status()).toBe(201);
  const build = await created.json(),
    buildId = build.build.id,
    head = build.branches[0].headRevisionId;
  const original = await (
    await request.get(`/api/v1/builds/${buildId}/revisions/${head}`)
  ).json();
  await page.goto("/#builds");
  await page
    .getByRole("button", { name: build.build.name, exact: true })
    .click();
  await page.getByRole("button", { name: "GPU 잠금", exact: true }).click();
  await page.getByRole("button", { name: "Optimize", exact: true }).click();
  await expect(page.getByTestId("optimizer-locks")).toContainText("GPU");
  await page.getByLabel("최대 예산", { exact: true }).fill("1200000");
  await page.getByLabel("최소 메모리", { exact: true }).selectOption("16");
  await page.getByRole("button", { name: "구성 탐색", exact: true }).click();
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "탐색 완료",
  );
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "잠정 후보",
  );
  await page
    .getByRole("button", { name: "후보 검사", exact: true })
    .first()
    .click();
  await expect(page.getByTestId("candidate-inspection")).toContainText(
    "Lab G1 Short",
  );
  await expect(page.getByTestId("candidate-inspection")).toContainText(
    "V1-BIOS",
  );
  await page
    .getByRole("button", { name: "현재 구성과 비교", exact: true })
    .first()
    .click();
  await expect(page.getByTestId("candidate-comparison")).toContainText("추가:");
  await page.getByText("탐색 상세 · 통계와 제외 근거", { exact: true }).click();
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "exploredNodes",
  );
  await page
    .getByRole("button", { name: "실험 Branch로 저장", exact: true })
    .first()
    .click();
  await expect(page.getByRole("status")).toContainText(
    "최적화 후보를 새 Branch로 저장했습니다",
  );
  await expect(page.getByTestId("row-GPU")).toContainText("Lab G1 Short");
  await expect(page.getByTestId("extended-compatibility")).toContainText(
    "확장 규칙 전체 검증이 완료되지 않았습니다.",
  );
  const after = await (await request.get(`/api/v1/builds/${buildId}`)).json();
  expect(after.branches).toHaveLength(2);
  expect(
    await (
      await request.get(`/api/v1/builds/${buildId}/revisions/${head}`)
    ).json(),
  ).toEqual(original);
  const branch = after.branches.find((x: any) => x.id !== build.branches[0].id),
    revision = await (
      await request.get(
        `/api/v1/builds/${buildId}/revisions/${branch.headRevisionId}`,
      )
    ).json();
  expect(revision.snapshot.installations).toHaveLength(8);
  expect(Number(revision.evaluation.price.knownSubtotal)).toBeLessThanOrEqual(
    1200000,
  );
});
test("strict missing data, infeasible budget, actual deadline and new build action", async ({
  page,
  request,
}) => {
  await page.goto("/#studio");
  await page.getByRole("button", { name: "Optimize", exact: true }).click();
  await page.getByLabel("미확인 데이터 정책").selectOption("strict");
  await page.getByRole("button", { name: "구성 탐색", exact: true }).click();
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "검증에 필요한 데이터 부족",
  );
  await page.getByLabel("최대 예산", { exact: true }).fill("1");
  await page.getByRole("button", { name: "구성 탐색", exact: true }).click();
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "조건을 만족하는 구성 없음",
  );
  const timeout = await request.post(
    `/api/v1/optimizations/${crypto.randomUUID()}`,
    { data: { requirements: {}, options: { maxTimeMs: 0 } } },
  );
  expect((await timeout.json()).status).toBe("Timeout");
  await page.getByLabel("최대 예산", { exact: true }).fill("1200000");
  await page.getByLabel("미확인 데이터 정책").selectOption("exploratory");
  await page.getByRole("button", { name: "구성 탐색", exact: true }).click();
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "잠정 후보",
  );
  await page
    .getByRole("button", { name: "새 견적으로 저장", exact: true })
    .first()
    .click();
  await expect(page.getByRole("status")).toContainText(
    "최적화 후보를 새 견적으로 저장했습니다",
  );
  await expect(page.getByTestId("row-CPU")).not.toContainText("미선택");
});
test("optimizer responsive layouts and dark mode retain actual results", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.getByRole("button", { name: "Optimize", exact: true }).click();
  await page.getByRole("button", { name: "구성 탐색", exact: true }).click();
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "잠정 후보",
  );
  mkdirSync("docs/testing/phase7/regression/phase3", { recursive: true });
  const metrics = [];
  for (const [name, width] of [
    ["desktop", 1440],
    ["tablet", 900],
    ["mobile", 390],
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    await page.screenshot({
      path: `docs/testing/phase7/regression/phase3/optimizer-${name}.png`,
      fullPage: true,
      animations: "disabled",
    });
    const measured = await page.evaluate(() => ({
      viewport: innerWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(measured.document).toBeLessThanOrEqual(width);
    metrics.push({ name, ...measured });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "다크 모드", exact: true }).click();
  await page.screenshot({
    path: "docs/testing/phase7/regression/phase3/optimizer-dark.png",
    fullPage: true,
    animations: "disabled",
  });
  writeFileSync(
    "docs/testing/phase7/regression/phase3/browser-metrics.json",
    JSON.stringify(metrics, null, 2),
  );
});
