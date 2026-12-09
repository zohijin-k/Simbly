import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
const evidence = process.env.SIMBLY_EVIDENCE_DIR || "docs/testing/phase7";
async function call(
  page: Page,
  path: string,
  body?: unknown,
  method?: string,
  key?: string,
) {
  return page.evaluate(
    async ({ path, body, method, key }) => {
      const session = await (await fetch("/api/v1/auth/session")).json();
      const response = await fetch("/api/v1" + path, {
        method: method || (body === undefined ? "GET" : "POST"),
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": session.csrfToken,
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    },
    { path, body, method, key },
  );
}
test("real OIDC login, guest migration, ownership, share read/duplicate/revoke and immutable revision", async ({
  page,
  browser,
}) => {
  await page.goto("/#studio");
  await page.getByLabel("계정과 공유", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: "계정으로 로그인" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "닫기", exact: true }).click();
  const meta = await call(page, "/data/metadata");
  const version = meta.body.catalog.version;
  const catalog = (await call(page, `/catalog?version=${version}&limit=100`))
    .body.items;
  const selected = [
    "CPU",
    "Motherboard",
    "GPU",
    "Memory",
    "Storage",
    "PSU",
    "Case",
  ].map((category) => catalog.find((c: any) => c.sku.category === category));
  const cooler = await call(page, "/data/user-coolers", {
    name: "User asserted test cooler",
    socket: "AM5",
    heightMm: "160",
  });
  expect(cooler.status).toBe(200);
  selected.push(cooler.body);
  const components = selected.map((c: any, i: number) => ({
    slotKey: c.sku.category,
    componentVersionId: c.id,
    quantity: 1,
    userPrice: {
      amountMinor: String(100000 + i * 10000),
      observedAt: "2026-11-26T00:00:00Z",
    },
    owned: i === 4,
  }));
  const created = await call(
    page,
    "/builds",
    {
      schemaVersion: "1.0.0",
      name: "Phase6 OIDC guest",
      components,
      workspace: { budget: "2000000", useCase: "Creative", locked: ["GPU"] },
    },
    undefined,
    crypto.randomUUID(),
  );
  expect(created.status).toBe(201);
  const id = created.body.build.id,
    branch = created.body.branches[0],
    rid = branch.headRevisionId;
  const before = await call(page, `/builds/${id}/revisions/${rid}`);
  expect(before.status).toBe(200);
  const performance = await call(page, "/data/performance", {
    components,
    workload: "Blender CPU",
  });
  expect(performance.status).toBe(200);
  const geometry = await call(
    page,
    `/builds/${id}/revisions/${rid}/geometry`,
    {},
  );
  expect(geometry.status, JSON.stringify(geometry.body)).toBe(200);
  const optimization = await call(
    page,
    `/optimizations/${crypto.randomUUID()}`,
    {
      catalogVersion: version,
      priceSelections: components,
      requirements: {
        budget: "2000000",
        locks: [components.find((c) => c.slotKey === "GPU")],
        existing: components,
        requiredCategories: [
          "CPU",
          "GPU",
          "Motherboard",
          "Memory",
          "Storage",
          "PSU",
          "Case",
          "Cooler",
        ],
      },
      options: {
        objectives: ["cost"],
        unknownPolicy: "exploratory",
        maxTimeMs: 1000,
        maxNodes: 10000,
        maxResults: 3,
      },
    },
  );
  expect(optimization.status).toBe(200);
  const fork = await call(page, `/builds/${id}/branches`, {
    name: "Experiment",
    baseRevisionId: rid,
  });
  expect(fork.status).toBe(201);
  const saved = await call(page, `/builds/${id}/revisions`, {
    schemaVersion: "1.0.0",
    branchId: fork.body.id,
    expectedHead: rid,
    components,
    message: "Alternative",
    workspace: { budget: "2000000", useCase: "Creative", locked: ["GPU"] },
  });
  expect(saved.status).toBe(201);
  const diff = await call(
    page,
    `/builds/${id}/diff?base=${rid}&alternative=${saved.body.id}`,
  );
  expect(diff.status).toBe(200);
  await page.getByLabel("계정과 공유", { exact: true }).click();
  await page.getByRole("link", { name: "계정으로 로그인" }).click();
  await page.getByLabel("Test account").selectOption("alice");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/32761\/.*#studio/);
  expect((await call(page, "/auth/session")).body.authenticated).toBe(true);
  await page.getByLabel("계정과 공유", { exact: true }).click();
  await page
    .getByRole("button", { name: "비회원 견적을 계정으로 가져오기" })
    .click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "계정에 가져왔습니다",
  );
  expect((await call(page, `/builds/${id}`)).status).toBe(200);
  expect((await call(page, "/auth/migrate", {})).body.migrated).toBe(0);
  const shared = await call(page, `/builds/${id}/shares`, { revisionId: rid });
  expect(shared.status).toBe(200);
  await page.screenshot({ path: `${evidence}/account.png`, fullPage: true });
  const other = await browser.newContext();
  const reader = await other.newPage();
  await reader.goto(shared.body.path);
  await expect(
    reader.getByRole("heading", { name: "Phase6 OIDC guest" }),
  ).toBeVisible();
  await expect(reader.getByRole("table")).toBeVisible();
  await reader.screenshot({
    path: `${evidence}/shared-build.png`,
    fullPage: true,
  });
  expect((await call(reader, `/builds/${id}`)).status).toBe(404);
  const publicData = await call(reader, `/shared/${shared.body.token}`);
  expect(JSON.stringify(publicData.body)).not.toContain("amountMinor");
  expect(publicData.body.branches).toBeUndefined();
  const duplicated = await call(
    reader,
    `/shared/${shared.body.token}/duplicate`,
    {},
    undefined,
    crypto.randomUUID(),
  );
  expect(duplicated.status, JSON.stringify(duplicated.body)).toBe(200);
  expect(duplicated.body.build.id).not.toBe(id);
  await page.getByRole("button", { name: "로그아웃", exact: true }).click();
  expect((await call(page, `/builds/${id}`)).status).toBe(404);
  await page.getByRole("link", { name: "계정으로 로그인" }).click();
  await page.getByLabel("Test account").selectOption("bob");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/32761\/.*#studio/);
  expect((await call(page, `/builds/${id}`)).status).toBe(404);
  await page.getByLabel("계정과 공유", { exact: true }).click();
  await page.getByRole("button", { name: "로그아웃", exact: true }).click();
  await page.getByRole("link", { name: "계정으로 로그인" }).click();
  await page.getByLabel("Test account").selectOption("alice");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/32761\/.*#studio/);
  const shares = await call(page, `/builds/${id}/shares`);
  const shareId = shares.body.items.find((s: any) => s.revoked_at === null).id;
  expect(
    (await call(page, `/builds/${id}/shares/${shareId}`, undefined, "DELETE"))
      .status,
  ).toBe(200);
  expect((await call(reader, `/shared/${shared.body.token}`)).status).toBe(404);
  expect((await call(page, `/builds/${id}/revisions/${rid}`)).body).toEqual(
    before.body,
  );
  fs.mkdirSync(evidence, { recursive: true });
  fs.writeFileSync(
    `${evidence}/oidc-flow.json`,
    JSON.stringify(
      {
        environment:
          "Local production frontend + real Spring OIDC + real PostgreSQL + signed local test issuer; not remote HTTPS staging",
        version,
        revisionId: rid,
        performanceStatus: performance.status,
        geometryStatus: geometry.status,
        optimizationStatus: optimization.body.status,
        oidcRoundTrip: true,
        crossAccountDenied: true,
        revoked: true,
        originalPreserved: true,
      },
      null,
      2,
    ),
  );
  await other.close();
});

test("OIDC rejects invalid claims, signatures, expired tokens, state and redirect URI", async ({
  browser,
  request,
}) => {
  const rejected = [];
  for (const mode of [
    "bad-issuer",
    "bad-audience",
    "expired-token",
    "bad-nonce",
    "bad-state",
    "bad-signature",
  ]) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto("/");
      await page.getByLabel("계정과 공유", { exact: true }).click();
      await page.getByRole("link", { name: "계정으로 로그인" }).click();
      await page.getByLabel("Test account").selectOption(mode);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(/32761\/\?login=failed#studio/);
      expect((await call(page, "/auth/session")).body.authenticated).toBe(
        false,
      );
      rejected.push(mode);
    } finally {
      await context.close();
    }
  }
  const redirect = await request.get(
    "http://127.0.0.1:19761/authorize?redirect_uri=https://attacker.invalid",
  );
  expect(redirect.status()).toBe(400);
  fs.writeFileSync(
    `${evidence}/oidc-negative.json`,
    JSON.stringify(
      {
        environment:
          "Local signed test provider and real Spring OIDC filter chain; not external provider acceptance",
        rejected,
        invalidRedirectStatus: redirect.status(),
        pkce: "Confidential client_secret_basic registration; PKCE not explicitly enabled or claimed",
      },
      null,
      2,
    ),
  );
});
