import { test, expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const pointer = JSON.parse(readFileSync("datasets/real/current.json", "utf8"));
const catalog = JSON.parse(
  readFileSync("datasets/real/" + pointer.file, "utf8"),
);
const profiles = JSON.parse(
  readFileSync(
    "datasets/benchmarks/" +
      JSON.parse(readFileSync("datasets/benchmarks/current.json", "utf8")).file,
    "utf8",
  ),
);
const cpuProfiles = profiles.profiles.filter(
  (p: any) =>
    p.sampleCount >= 5 &&
    p.conditions.scriptVersion === "3.1.1" &&
    p.deviceName.startsWith("AMD"),
);
const cpu = catalog.components.find(
  (c: any) => c.id === cpuProfiles[0].componentVersionId,
);
const alternative = catalog.components.find(
  (c: any) => c.id === cpuProfiles[1].componentVersionId,
);
async function choose(page: Page, c: any) {
  await page
    .getByRole("button", {
      name: `${c.sku.category} ${
        (await page
          .getByTestId("row-" + c.sku.category)
          .getByText("미선택", { exact: true })
          .isVisible())
          ? "추가"
          : "교체"
      }`,
      exact: true,
    })
    .click();
  await page
    .getByRole("textbox", { name: "이름 검색" })
    .fill(c.sku.displayName);
  await page
    .getByRole("button", { name: c.sku.displayName + " 선택", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}
test("real catalog browser build, prices, measured summary, branch comparison, optimization and immutable original", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  await page.goto("/#studio");
  await page.getByLabel("카탈로그 선택").selectOption(pointer.version);
  await expect(page.locator(".dataset")).toContainText("REAL DATA");
  const parts = [
    cpu,
    ...["GPU", "Motherboard", "Memory", "Storage", "PSU", "Case"].map(
      (category) =>
        catalog.components.find(
          (c: any) =>
            c.sku.category === category &&
            (category !== "Case" ||
              c.specs.maxGpuLengthUm.value === "430000") &&
            (category !== "PSU" ||
              BigInt(c.specs.ratedDcPowerMw.value) >= 1000000n),
        ),
    ),
  ];
  for (const c of parts) {
    await choose(page, c);
    await page
      .getByLabel(c.sku.category + " 직접 가격", { exact: true })
      .fill("100000");
  }
  await page
    .getByText("쿨러 직접 등록 · 사용자 제공 사양", { exact: true })
    .click();
  await page
    .getByLabel("직접 등록 쿨러 제품명")
    .fill("My Noctua NH-D15 · user assertion");
  await page.getByLabel("직접 등록 쿨러 높이").fill("165");
  await page
    .getByRole("button", { name: "쿨러 등록 후 선택", exact: true })
    .click();
  await page.getByLabel("Cooler 직접 가격", { exact: true }).fill("100000");
  await page.getByLabel("Storage 이미 보유", { exact: true }).check();
  await expect(page.getByTestId("total")).toHaveText("800,000원");
  await expect(page.getByTestId("additional-cost")).toContainText("700,000원");
  await page
    .getByLabel("견적 이름", { exact: true })
    .fill("Phase4 " + crypto.randomUUID());
  const saving = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/builds") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "견적 저장", exact: true }).click();
  const saved = await saving;
  expect(saved.status()).toBe(201);
  const build = await saved.json(),
    id = build.build.id,
    originalId = build.branches[0].headRevisionId;
  const original = await (
    await request.get(`/api/v1/builds/${id}/revisions/${originalId}`)
  ).json();
  expect(original.snapshot.installations).toHaveLength(8);
  expect(original.snapshot.dataClass).toBe("real");
  await page.getByRole("button", { name: "Simulation", exact: true }).click();
  await expect(page.getByLabel("실측 성능 분석")).toContainText("samples/min");
  await expect(page.getByLabel("실측 성능 분석")).toContainText("Aggregated");
  mkdirSync("docs/testing/phase7/regression/phase4", { recursive: true });
  await page.screenshot({
    path: "docs/testing/phase7/regression/phase4/simulation-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "What-if · 비교", exact: true })
    .click();
  await page
    .getByLabel("Branch 이름", { exact: true })
    .fill("real-render-experiment");
  await page.getByRole("button", { name: "Branch 생성", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Branch 생성");
  await page.getByRole("button", { name: "Builder", exact: true }).click();
  await choose(page, alternative);
  await page.getByLabel("CPU 직접 가격", { exact: true }).fill("150000");
  await page
    .getByRole("button", { name: "Revision 저장", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Revision 저장 완료");
  const data = await (await request.get(`/api/v1/builds/${id}`)).json();
  const branch = data.branches.find(
    (b: any) => b.name === "real-render-experiment",
  );
  const after = await (
    await request.get(`/api/v1/builds/${id}/revisions/${branch.headRevisionId}`)
  ).json();
  expect(after.evaluation.price.knownSubtotal).toBe("850000");
  expect(after.evaluation.additionalPurchase.knownSubtotal).toBe("750000");
  expect(
    await (
      await request.get(`/api/v1/builds/${id}/revisions/${originalId}`)
    ).json(),
  ).toEqual(original);
  await page
    .getByRole("button", { name: "What-if · 비교", exact: true })
    .click();
  await page
    .getByLabel("원본 Revision", { exact: true })
    .selectOption(originalId);
  await page
    .getByLabel("대안 Revision", { exact: true })
    .selectOption(branch.headRevisionId);
  await page
    .getByRole("button", { name: "변경 사항 비교", exact: true })
    .click();
  await expect(page.getByTestId("comparison")).toContainText("+50,000원");
  await expect(page.getByLabel("Blender 성능 비교")).toContainText(
    "samples/min",
  );
  await page.screenshot({
    path: "docs/testing/phase7/regression/phase4/comparison-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Optimize", exact: true }).click();
  await page
    .getByLabel("목적함수", { exact: true })
    .selectOption(["additionalCost", "workloadPerformance"]);
  const searchResponse = page.waitForResponse(
    (r) =>
      r.url().includes("/optimizations/") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "구성 탐색", exact: true }).click();
  const optimization = await (await searchResponse).json();
  expect(optimization.status).toBe("Optimal");
  expect(optimization.candidates).toHaveLength(2);
  expect(optimization.statistics.boundPruningCount).toBe(0);
  await expect(page.getByTestId("optimizer-results")).toContainText(
    "탐색 완료",
  );
  await page.screenshot({
    path: "docs/testing/phase7/regression/phase4/optimizer-desktop.png",
    fullPage: true,
  });
  for (const width of [900, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await page.screenshot({
      path: `docs/testing/phase7/regression/phase4/real-${width}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "후보 검사", exact: true })
    .first()
    .click();
  await expect(page.getByTestId("candidate-inspection")).toContainText(
    cpu.sku.displayName,
  );
  await page
    .getByRole("button", { name: "현재 구성과 비교", exact: true })
    .first()
    .click();
  await expect(page.getByTestId("candidate-comparison")).toContainText(
    "-50,000원",
  );
  await page
    .getByRole("button", { name: "실험 Branch로 저장", exact: true })
    .first()
    .click();
  await expect(page.getByRole("status")).toContainText(
    "최적화 후보를 새 Branch로 저장했습니다",
  );
  const optimizedBuild = await (
    await request.get(`/api/v1/builds/${id}`)
  ).json();
  expect(optimizedBuild.branches).toHaveLength(3);
  const optimizedBranch = optimizedBuild.branches.find(
    (b: any) => !data.branches.some((prior: any) => prior.id === b.id),
  );
  const optimizedRevision = await (
    await request.get(
      `/api/v1/builds/${id}/revisions/${optimizedBranch.headRevisionId}`,
    )
  ).json();
  expect(optimizedRevision.snapshot.dataClass).toBe("real");
  expect(optimizedRevision.snapshot.benchmarkDatasetVersion).toBe(
    profiles.datasetVersion,
  );
  expect(optimizedRevision.evaluation.price.knownSubtotal).toBe("800000");
  expect(optimizedRevision.evaluation.additionalPurchase.knownSubtotal).toBe(
    "700000",
  );
  expect(
    await (
      await request.get(`/api/v1/builds/${id}/revisions/${originalId}`)
    ).json(),
  ).toEqual(original);
  writeFileSync(
    "docs/testing/phase7/regression/phase4/browser-evidence.json",
    JSON.stringify(
      {
        buildId: id,
        originalRevisionId: originalId,
        alternativeRevisionId: branch.headRevisionId,
        catalogVersion: pointer.version,
        benchmarkVersion: profiles.datasetVersion,
        parts: 8,
        totalBefore: original.evaluation.price,
        totalAfter: after.evaluation.price,
        performanceBefore: original.evaluation.performance,
        performanceAfter: after.evaluation.performance,
        originalPreserved: true,
        optimization,
        optimizedBranchId: optimizedBranch.id,
        optimizedRevisionId: optimizedBranch.headRevisionId,
        optimizedRevision,
      },
      null,
      2,
    ) + "\n",
  );
});
test("real data API rejects mixed catalogs, unknown prices, false capability and unsupported FPS", async ({
  request,
}) => {
  const selection = { slotKey: "CPU", componentVersionId: cpu.id, quantity: 1 };
  const e = await (
    await request.post("/api/v1/evaluations", {
      data: { schemaVersion: "1.0.0", components: [selection] },
    })
  ).json();
  expect(e.price.isComplete).toBe(false);
  expect(e.performance[1].evidenceType).toBe("Unsupported");
  const bad = await request.post("/api/v1/evaluations", {
    data: {
      schemaVersion: "1.0.0",
      components: [
        selection,
        { slotKey: "GPU", componentVersionId: "gpu-short@1", quantity: 1 },
      ],
    },
  });
  expect(bad.status()).toBe(422);
  const result = await (
    await request.post("/api/v1/optimizations/" + crypto.randomUUID(), {
      data: {
        catalogVersion: pointer.version,
        priceSelections: [selection],
        requirements: { existing: [selection] },
        options: { objectives: ["cost"], unknownPolicy: "exploratory" },
      },
    })
  ).json();
  expect(["InsufficientData", "Infeasible"]).toContain(result.status);
});
