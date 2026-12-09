import { test, expect } from "@playwright/test";
import http from "node:http";
import fs from "node:fs";
const evidence = process.env.SIMBLY_EVIDENCE_DIR || "docs/testing/phase7";
test("bounded mixed local load with real database and chunked body rejection", async ({
  page,
}) => {
  await page.goto("/#studio");
  await page.getByLabel("계정과 공유", { exact: true }).click();
  await page.getByRole("link", { name: "계정으로 로그인" }).click();
  await page.getByLabel("Test account").selectOption("alice");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/32761\/.*#studio/);
  const rows = await page.evaluate(async () => {
    const session = await (await fetch("/api/v1/auth/session")).json();
    const csrf = session.csrfToken;
    const raw = async (path: string, body?: unknown, method?: string) => {
      const at = performance.now();
      const r = await fetch("/api/v1" + path, {
        method: method || (body === undefined ? "GET" : "POST"),
        headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": csrf },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return {
        status: r.status,
        data: await r.json(),
        durationMs: performance.now() - at,
      };
    };
    const meta = (await raw("/data/metadata")).data,
      version = meta.catalog.version;
    const catalog = (await raw("/catalog?version=" + version + "&limit=100"))
      .data.items;
    const cooler = (
      await raw("/data/user-coolers", {
        name: "Load asserted cooler",
        socket: "AM5",
        heightMm: "160",
      })
    ).data;
    const parts = [
      "CPU",
      "Motherboard",
      "GPU",
      "Memory",
      "Storage",
      "PSU",
      "Case",
    ].map((cat) => catalog.find((c: any) => c.sku.category === cat));
    parts.push(cooler);
    const components = parts.map((c: any) => ({
      componentVersionId: c.id,
      slotKey: c.sku.category,
      quantity: 1,
      userPrice: { amountMinor: "100000", observedAt: "2026-11-26T00:00:00Z" },
    }));
    const results: any[] = [];
    const batch = async (
      name: string,
      n: number,
      concurrency: number,
      work: (i: number) => Promise<any>,
    ) => {
      let index = 0;
      await Promise.all(
        Array.from({ length: concurrency }, async () => {
          for (;;) {
            const i = index++;
            if (i >= n) return;
            const r = await work(i);
            results.push({
              scenario: name,
              concurrency,
              status: r.status,
              durationMs: r.durationMs,
              engineStatus: r.data?.status ?? null,
            });
          }
        }),
      );
    };
    const builds: any[] = [];
    await batch("build-create-eight-parts", 8, 4, async (i) => {
      const r = await raw("/builds", {
        schemaVersion: "1.0.0",
        name: "Mixed load " + i,
        components,
      });
      builds[i] = r.data;
      return r;
    });
    await batch("revision-save-eight-parts", 8, 4, async (i) => {
      const b = builds[i],
        branch = b.branches[0];
      return raw(`/builds/${b.build.id}/revisions`, {
        schemaVersion: "1.0.0",
        branchId: branch.id,
        expectedHead: branch.headRevisionId,
        message: "Mixed load revision",
        components,
      });
    });
    await batch("compatibility", 12, 4, () =>
      raw("/constraint-evaluations", { components }),
    );
    await batch("cpu-performance", 8, 4, () =>
      raw("/data/performance", { components, workload: "Blender CPU" }),
    );
    const b = builds[0],
      rid = b.branches[0].headRevisionId;
    const shared = await raw(`/builds/${b.build.id}/shares`, {
      revisionId: rid,
    });
    await batch("shared-revision-read", 24, 8, () =>
      raw("/shared/" + shared.data.token),
    );
    const opts = {
      catalogVersion: version,
      priceSelections: components,
      requirements: { budget: "2000000", existing: components },
      options: {
        objectives: ["cost"],
        unknownPolicy: "exploratory",
        maxTimeMs: 500,
        maxNodes: 10000,
        maxResults: 3,
      },
    };
    await batch("optimization", 4, 4, () =>
      raw("/optimizations/" + crypto.randomUUID(), opts),
    );
    return results;
  });
  const chunked = await new Promise<number>((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: 19762,
        path: "/api/v1/builds",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Transfer-Encoding": "chunked",
        },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode!);
      },
    );
    req.on("error", reject);
    req.end("x".repeat(262145));
  });
  fs.writeFileSync(
    `${evidence}/load.json`,
    JSON.stringify(
      {
        environment:
          "Local loopback signed OIDC + production Next standalone + Spring + real PostgreSQL; test HTTP quota1000/min; not deployed capacity test",
        requests: rows,
        chunkedBodyStatus: chunked,
        maximumScheduledConcurrency: 8,
      },
      null,
      2,
    ),
  );
  expect(chunked).toBe(413);
  expect(rows.filter((r) => r.status >= 400)).toEqual([]);
});
