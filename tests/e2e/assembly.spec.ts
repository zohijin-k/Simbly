import {
  test,
  expect,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const pointer = JSON.parse(readFileSync("datasets/real/current.json", "utf8"));
const catalog = JSON.parse(
  readFileSync("datasets/real/" + pointer.file, "utf8"),
);
const byId = (id: string) =>
  catalog.components.find((c: any) => c.sku.id === id);
const gpu = byId("real-gpu-nvidia-asus-prime-rtx5070-o12g"),
  housing = byId("real-case-nzxt-h5-flow-2024");
const components = [gpu, housing].map((c) => ({
  slotKey: c.sku.category,
  componentVersionId: c.id,
  quantity: 1,
}));
const prefs = { budget: "", useCase: "General", locked: [] };
async function setup(page: Page, request: APIRequestContext) {
  const coolerResponse = await request.post("/api/v1/data/user-coolers", {
    data: { name: "Phase5 user cooler", socket: "AM5", heightMm: "165" },
  });
  expect(coolerResponse.ok()).toBe(true);
  const cooler = await coolerResponse.json();
  const components = [
    gpu,
    housing,
    ...["CPU", "Motherboard", "Memory", "Storage", "PSU"].map((category) =>
      catalog.components.find((c: any) => c.sku.category === category),
    ),
  ].map((c) => ({
    slotKey: c.sku.category,
    componentVersionId: c.id,
    quantity: 1,
  }));
  components.push({
    slotKey: "Cooler",
    componentVersionId: cooler.id,
    quantity: 1,
  });
  const res = await request.post("/api/v1/builds", {
    data: {
      schemaVersion: "1.0.0",
      name: "Phase5 " + crypto.randomUUID(),
      components,
      workspace: prefs,
    },
  });
  expect(res.status()).toBe(201);
  const build = await res.json(),
    revision = build.branches[0].headRevisionId;
  const original = await (
    await request.get(`/api/v1/builds/${build.build.id}/revisions/${revision}`)
  ).json();
  await page.addInitScript(
    ({ build, revision, components, prefs }) => {
      (window as any).__assemblyResourceAudits = [];
      window.addEventListener("simbly:assembly-disposed", (e) =>
        (window as any).__assemblyResourceAudits.push(
          (e as CustomEvent).detail,
        ),
      );
      localStorage.setItem(
        "simbly-workspace-v2",
        JSON.stringify({
          version: 2,
          updatedAt: Date.now() + 10000,
          active: {
            localId: "phase5",
            name: build.build.name,
            buildId: build.build.id,
            branchId: build.branches[0].id,
            expectedHead: revision,
            components,
            baseline: components,
            preferences: prefs,
            savedPreferences: prefs,
            drafts: {},
          },
          shelves: {},
        }),
      );
    },
    { build, revision, components, prefs },
  );
  await page.goto("/#studio");
  await page.getByRole("button", { name: "Assembly", exact: true }).click();
  await expect(page.getByTestId("spatial-results")).toContainText("106 mm");
  return { build, revision, original };
}
test("saved real revision spatial analysis, interactions, responsiveness and immutable snapshot", async ({
  page,
  request,
}) => {
  const { build, revision, original } = await setup(page, request);
  const reports: any[] = [];
  page.on("response", async (r) => {
    if (r.url().endsWith("/geometry") && r.status() === 200)
      reports.push(await r.json());
  });
  const apiStart = performance.now();
  const result = await (
    await request.post(
      `/api/v1/builds/${build.build.id}/revisions/${revision}/geometry`,
      { data: {} },
    )
  ).json();
  const geometryApiMs = performance.now() - apiStart;
  expect(result.buildRevisionId).toBe(revision);
  expect(result.evaluatedComponents).toHaveLength(8);
  expect(result.inputHash).toMatch(/^[a-f0-9]{64}$/);
  expect(result.statistics.physicalBoxCount).toBe(0);
  await page.getByText("분석 버전 및 재현 정보", { exact: true }).click();
  await expect(page.getByTestId("spatial-revision")).toHaveText(revision);
  const hash = await page.getByTestId("spatial-hash").textContent();
  await page.getByLabel("분해도", { exact: true }).fill("120");
  await page.getByLabel("GPU 표시", { exact: true }).uncheck();
  await expect(page.getByTestId("spatial-hash")).toHaveText(hash!);
  expect(reports).toHaveLength(0);
  await page.getByLabel("GPU 표시", { exact: true }).check();
  await page.getByRole("button", { name: "2D 보기", exact: true }).click();
  await expect(page.getByRole("img", { name: "2D 조립 개략도" })).toBeVisible();
  await expect(page.getByRole("table")).toContainText("Verified");
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    mkdirSync("docs/testing/phase7/regression/phase5", { recursive: true });
    await page.screenshot({
      path: `docs/testing/phase7/regression/phase5/assembly-${width}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "3D 보기", exact: true }).click();
  const canvas = page.getByTestId("assembly-canvas");
  await expect(canvas).toHaveAttribute("data-ready", "true");
  const metrics = await canvas.evaluate((e) => ({
    ...(e as HTMLElement).dataset,
  }));
  const beforeFrames = Number(await canvas.getAttribute("data-frames")),
    bounds = (await canvas.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2 + 80,
    bounds.y + bounds.height / 2 + 35,
    { steps: 5 },
  );
  await page.mouse.up();
  await page.mouse.wheel(0, -100);
  await expect
    .poll(async () => Number(await canvas.getAttribute("data-frames")))
    .toBeGreaterThan(beforeFrames);
  await page.getByRole("button", { name: "시점 초기화", exact: true }).click();
  await page.screenshot({
    path: "docs/testing/phase7/regression/phase5/assembly-3d.png",
    fullPage: true,
  });
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "분석 JSON 저장", exact: true })
    .click();
  const downloaded = await download;
  const exported = JSON.parse(readFileSync((await downloaded.path())!, "utf8"));
  expect(exported.inputHash).toBe(hash);
  await page.getByText("전면 라디에이터 가정", { exact: true }).click();
  await page.getByLabel("전면 라디에이터 사용", { exact: true }).check();
  await expect(page.getByTestId("spatial-hash")).not.toHaveText(hash!);
  await expect(page.getByTestId("spatial-results")).toContainText("Unknown");
  expect(
    await (
      await request.get(
        `/api/v1/builds/${build.build.id}/revisions/${revision}`,
      )
    ).json(),
  ).toEqual(original);
  await page.getByRole("button", { name: "Builder", exact: true }).click();
  await page.getByRole("button", { name: "Assembly", exact: true }).click();
  await expect(page.getByTestId("assembly-canvas")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await expect(page.getByTestId("spatial-results")).toContainText("106 mm");
  await page.getByRole("button", { name: "다크 모드", exact: true }).click();
  await page.screenshot({
    path: "docs/testing/phase7/regression/phase5/assembly-dark.png",
    fullPage: true,
  });
  const resourceAudits = await page.evaluate(
    () => (window as any).__assemblyResourceAudits,
  );
  expect(resourceAudits.length).toBeGreaterThan(0);
  writeFileSync(
    "docs/testing/phase7/regression/phase5/resource-audits.json",
    JSON.stringify(resourceAudits, null, 2) + "\n",
  );
  for (const audit of resourceAudits) {
    expect(audit.remaining.geometries).toBe(0);
    expect(audit.remaining.textures).toBe(0);
  }
  writeFileSync(
    "docs/testing/phase7/regression/phase5/browser-evidence.json",
    JSON.stringify(
      {
        buildId: build.build.id,
        revisionId: revision,
        originalPreserved: true,
        result,
        canvasMetrics: metrics,
        geometryApiMs,
        resourceAudits,
        exportPreserved: true,
        displayChangesDidNotEvaluate: true,
      },
      null,
      2,
    ) + "\n",
  );
});
test("WebGL unavailable and context loss recover to accessible 2D specifications", async ({
  page,
  request,
}) => {
  await setup(page, request);
  const canvas = page.getByTestId("assembly-canvas");
  await expect(canvas).toHaveAttribute("data-ready", "true");
  await canvas
    .locator("canvas")
    .evaluate((e) =>
      e.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
    );
  await expect(
    page.getByText("2D 규격표 사용 중", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toContainText("GPU 최대 길이");
  await page.getByRole("button", { name: "3D 다시 시도", exact: true }).click();
  await expect(page.getByTestId("assembly-canvas")).toHaveAttribute(
    "data-ready",
    "true",
  );
  await page.getByRole("button", { name: "Builder", exact: true }).click();
  await page.evaluate(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: any,
      ...args: any[]
    ) {
      if (String(type).startsWith("webgl")) return null;
      return (getContext as any).call(this, type, ...args);
    } as any;
  });
  await page.getByRole("button", { name: "Assembly", exact: true }).click();
  await expect(
    page.getByText("2D 규격표 사용 중", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("spatial-results")).toContainText("106 mm");
  await expect(page.getByRole("table")).toContainText("GPU 최대 길이");
  await page.screenshot({
    path: "docs/testing/phase7/regression/phase5/assembly-fallback.png",
    fullPage: true,
  });
});
test("geometry API rejects malformed parameters and version mismatch; repeat is deterministic", async ({
  request,
}) => {
  const body = { components },
    a = await (
      await request.post("/api/v1/geometry-evaluations", { data: body })
    ).json(),
    b = await (
      await request.post("/api/v1/geometry-evaluations", { data: body })
    ).json();
  expect(a).toEqual(b);
  expect(a.buildRevisionId).toBeNull();
  expect(a.inputKind).toBe("UnsavedDraft");
  for (const parameters of [
    { safetyMarginUm: -1 },
    { safetyMarginUm: 0.5 },
    { exploded: 10 },
    { placements: [{ componentVersionId: "invented" }] },
  ])
    expect(
      (
        await request.post("/api/v1/geometry-evaluations", {
          data: { ...body, parameters },
        })
      ).status(),
    ).toBe(422);
  expect(
    (
      await request.post("/api/v1/geometry-evaluations", {
        data: { ...body, geometryVersion: "../../escape" },
      })
    ).status(),
  ).toBe(422);
  const marginal = await (
    await request.post("/api/v1/geometry-evaluations", {
      data: { ...body, parameters: { safetyMarginUm: 106001 } },
    })
  ).json();
  expect(
    marginal.results.find((r: any) => r.ruleId === "GEO-GPU-LENGTH").status,
  ).toBe("Incompatible");
});
