import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { readFileSync } from "node:fs";
import { validateContract } from "../../scripts/schema.mjs";
async function select(page: Page, category: string, name: string) {
  await page
    .getByRole("button", { name: new RegExp(`^${category} (추가|교체)$`) })
    .click();
  await page
    .getByRole("button", { name: `${name} · Fixture 선택`, exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}
async function validBuild(page: Page) {
  for (const [c, n] of [
    ["CPU", "Lab CPU A"],
    ["GPU", "Lab G1 Short"],
    ["Motherboard", "Lab Board A"],
    ["Memory", "Lab DDR5 Kit 32 GiB"],
    ["Storage", "Lab SSD 1 TB"],
    ["PSU", "Lab PSU 650 W"],
    ["Case", "Lab Case Standard"],
    ["Cooler", "Lab Cooler Standard"],
  ])
    await select(page, c, n);
  await expect(page.getByTestId("compatibility-status")).toContainText(
    "검사 범위 내 통과",
  );
}
async function save(page: Page) {
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/builds") && r.request().method() === "POST",
  );
  await page
    .getByLabel("견적 이름", { exact: true })
    .fill("Acceptance " + crypto.randomUUID());
  await page.getByRole("button", { name: "견적 저장", exact: true }).click();
  const r = await response;
  expect(r.status()).toBe(201);
  const b = await r.json();
  validateContract("Build", b.build);
  validateContract("BuildBranch", b.branches[0]);
  await expect(page.getByRole("status")).toContainText("견적 저장 완료");
  return b;
}
test("A — browser selection → evaluation → DB save → fresh context reload", async ({
  page,
  browser,
  request,
}) => {
  await page.goto("/#studio");
  await validBuild(page);
  await expect(page.getByTestId("total")).toHaveText("1,065,000원");
  const b = await save(page);
  await page.reload();
  await expect(page.getByTestId("row-CPU")).toContainText("Lab CPU A");
  await expect(page.getByTestId("compatibility-status")).toContainText(
    "검사 범위 내 통과",
  );
  const previousPid = readFileSync(".runtime/e2e-api.pid", "utf8");
  process.kill(
    Number(readFileSync(".runtime/e2e-supervisor.pid", "utf8")),
    "SIGUSR2",
  );
  await expect
    .poll(() => readFileSync(".runtime/e2e-api.pid", "utf8"), {
      timeout: 15000,
    })
    .not.toBe(previousPid);
  await expect
    .poll(
      async () => {
        try {
          return (await request.get("/api/v1/health")).status();
        } catch {
          return 0;
        }
      },
      { timeout: 15000 },
    )
    .toBe(200);
  const context = await browser.newContext();
  const fresh = await context.newPage();
  await fresh.goto("http://127.0.0.1:31761");
  await fresh.getByRole("button", { name: "My Builds", exact: true }).click();
  await fresh
    .getByRole("button", { name: b.build.name, exact: true })
    .last()
    .click();
  await expect(fresh.getByTestId("row-GPU")).toContainText("Lab G1 Short");
  await expect(fresh.getByTestId("total")).toHaveText("1,065,000원");
  await context.close();
});
test("B/C — incompatibility, resolution, Unknown and removal are visible", async ({
  page,
}) => {
  await page.goto("/#studio");
  await validBuild(page);
  await select(page, "Motherboard", "Lab Board B");
  await expect(page.getByTestId("COMP-01")).toContainText("Incompatible");
  await expect(page.getByTestId("COMP-01")).toContainText("LAB-A");
  await expect(page.getByTestId("COMP-01")).toContainText("LAB-B");
  await select(page, "Motherboard", "Lab Board A");
  await expect(page.getByTestId("COMP-01")).toContainText("Compatible");
  await select(page, "GPU", "Lab G1 Undocumented");
  await expect(page.getByTestId("compatibility-status")).toContainText(
    "미확인",
  );
  await expect(page.getByTestId("COMP-08")).toContainText("Unknown");
  await page.getByRole("button", { name: "GPU 제거", exact: true }).click();
  await expect(page.getByTestId("row-GPU")).toContainText("미선택");
  await expect(page.getByTestId("total")).toHaveText("735,000원");
  await expect(page.getByTestId("compatibility-status")).toContainText(
    "불완전한 구성",
  );
});
test("D — real branch revision → GPU replacement → historical cost/compatibility diff", async ({
  page,
  request,
}) => {
  await page.goto("/#studio");
  await validBuild(page);
  const b = await save(page);
  const buildId = b.build.id,
    base = b.branches[0].headRevisionId;
  const before = await (
    await request.get(`/api/v1/builds/${buildId}/revisions/${base}`)
  ).json();
  validateContract("BuildRevision", before);
  await page
    .getByRole("button", { name: "What-if · 비교", exact: true })
    .click();
  await page.getByLabel("Branch 이름", { exact: true }).fill("GPU experiment");
  await page.getByRole("button", { name: "Branch 생성", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Branch 생성 완료");
  await select(page, "GPU", "Lab G1 Long OC");
  await page
    .getByRole("button", { name: "Revision 저장", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Revision 저장 완료");
  const after = await (await request.get(`/api/v1/builds/${buildId}`)).json();
  const branch = after.branches.find((x: any) => x.name === "GPU experiment");
  expect(branch.baseRevisionId).toBe(base);
  await page
    .getByRole("button", { name: "What-if · 비교", exact: true })
    .click();
  await page.getByLabel("원본 Revision", { exact: true }).selectOption(base);
  await page
    .getByLabel("대안 Revision", { exact: true })
    .selectOption(branch.headRevisionId);
  await page
    .getByRole("button", { name: "변경 사항 비교", exact: true })
    .click();
  await expect(page.getByTestId("comparison")).toContainText("100,000원");
  await expect(page.getByTestId("comparison")).toContainText("Lab G1 Long OC");
  await expect(page.getByTestId("comparison")).toContainText("호환 오류");
  const unchanged = await (
    await request.get(`/api/v1/builds/${buildId}/revisions/${base}`)
  ).json();
  expect(unchanged).toEqual(before);
});
test("E — actual DB failure rolls back, preserves UI draft, rejects invalid refs, retries", async ({
  page,
  request,
}) => {
  await page.goto("/#studio");
  await validBuild(page);
  const b = await save(page);
  const id = b.build.id,
    head = b.branches[0].headRevisionId;
  const db = new pg.Client({
    host: "127.0.0.1",
    port: 55432,
    user: "postgres",
    password: "postgres",
    database: "simbly_e2e",
  });
  await db.connect();
  const fn = "e2e_fail_" + id.replaceAll("-", "");
  await db.query(
    `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.build_id='${id}'::uuid THEN RAISE EXCEPTION 'E2E injected save failure'; END IF; RETURN NEW; END $$`,
  );
  await db.query(
    `CREATE TRIGGER ${fn} BEFORE INSERT ON build_revisions FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
  );
  try {
    await select(page, "GPU", "Lab G1 Long OC");
    await page
      .getByRole("button", { name: "Revision 저장", exact: true })
      .click();
    await expect(
      page.getByRole("alert").filter({ hasText: "DATABASE_FAILURE" }),
    ).toContainText("DATABASE_FAILURE");
    await expect(page.getByTestId("row-GPU")).toContainText("Lab G1 Long OC");
    const current = await (await request.get(`/api/v1/builds/${id}`)).json();
    expect(current.revisions).toHaveLength(1);
    expect(current.branches[0].headRevisionId).toBe(head);
  } finally {
    await db.query(`DROP TRIGGER ${fn} ON build_revisions`);
    await db.query(`DROP FUNCTION ${fn}()`);
    await db.end();
  }
  const invalid = await request.post(`/api/v1/builds/${id}/revisions`, {
    data: {
      schemaVersion: "1.0.0",
      branchId: b.branches[0].id,
      expectedHead: head,
      message: "invalid ref",
      components: [
        { slotKey: "CPU", componentVersionId: "missing", quantity: 1 },
      ],
    },
  });
  expect(invalid.status()).toBe(422);
  validateContract("ErrorResponse", await invalid.json());
  await page
    .getByRole("button", { name: "Revision 저장", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Revision 저장 완료");
  const after = await (await request.get(`/api/v1/builds/${id}`)).json();
  expect(after.revisions).toHaveLength(2);
});
test("stale evaluation cannot overwrite latest input; catalog empty/error states", async ({
  page,
}) => {
  await page.goto("/#studio");
  await select(page, "CPU", "Lab CPU A");
  let release: () => void = () => {};
  const delayed = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/v1/evaluations", async (route) => {
    const payload = route.request().postDataJSON();
    let response;
    try {
      response = await route.fetch();
    } catch {
      return; /* Selector previews may be cancelled when closed. */
    }
    if (
      payload.components.some((x: any) => x.componentVersionId === "gpu-long@1")
    )
      await delayed;
    try {
      await route.fulfill({ response });
    } catch {
      /* Aborted stale request is expected. */
    }
  });
  await select(page, "GPU", "Lab G1 Long OC");
  await page.waitForTimeout(200);
  await select(page, "GPU", "Lab G1 Short");
  await expect(page.getByTestId("total")).toHaveText("540,000원");
  release();
  await page.waitForTimeout(200);
  await expect(page.getByTestId("total")).toHaveText("540,000원");
  await page.getByRole("button", { name: "CPU 교체", exact: true }).click();
  await page.getByLabel("이름 검색").fill("not-a-product");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(
    page.getByText("검색 결과가 없습니다.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "닫기", exact: true }).click();
});
