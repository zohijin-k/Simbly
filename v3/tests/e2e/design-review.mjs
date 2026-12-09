// Real Chromium visual matrix; no workload measurements or performance models are run.
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  existsSync,
  cpSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { startServer } from "../../server.mjs";
import { ROOT } from "../helpers.mjs";

const phase = process.argv[2] ?? "after";
if (!["before", "after"].includes(phase)) throw Error("Use before or after");
if (existsSync(join(ROOT, "v3/results/.measuring")))
  throw Error("Registered measurement active");
const dir = join(ROOT, "v3/results/design", phase);
mkdirSync(dir, { recursive: true });
const hashTree = (path, out = {}) => {
  for (const e of readdirSync(join(ROOT, path), { withFileTypes: true })) {
    const p = `${path}/${e.name}`;
    if (e.isDirectory()) hashTree(p, out);
    else
      out[p] = createHash("sha256")
        .update(readFileSync(join(ROOT, p)))
        .digest("hex");
  }
  return out;
};
const protectedFiles = {};
for (const p of ["v3/engine", "v3/data", "v3/validation", "lab/v2/sim"])
  hashTree(p, protectedFiles);
if (phase === "before") {
  if (existsSync(join(ROOT, "v3/results/design/before-manifest.json")))
    throw Error("Baseline already exists; refusing overwrite");
  cpSync(join(ROOT, "v3/web"), join(ROOT, "v3/results/design/before-source"), {
    recursive: true,
  });
  writeFileSync(
    join(ROOT, "v3/results/design/before-manifest.json"),
    JSON.stringify(protectedFiles, null, 2),
  );
}
const baseline = JSON.parse(
  readFileSync(join(ROOT, "v3/results/design/before-manifest.json")),
);
const preservation = {
  unchanged: JSON.stringify(baseline) === JSON.stringify(protectedFiles),
  files: Object.keys(baseline).length,
};
const routes = {
  starter: "",
  explore: "#/explore",
  cpu: "#/studio/cpu",
  gpu: "#/studio/gpu",
  memory: "#/studio/memory",
  storage: "#/studio/storage",
  compare: "#/compare/cpu",
  mac: "#/mac",
  "my-specs": "#/my-specs",
};
if (phase === "after")
  Object.assign(routes, {
    "compare-gpu": "#/compare/gpu",
    "compare-memory": "#/compare/memory",
    "compare-storage": "#/compare/storage",
  });
const sizes = [
  [1920, 1080],
  [1440, 900],
  [1280, 800],
  [768, 1024],
  [390, 844],
];
const server = await startServer(4321);
const browser = await chromium.launch();
const report = {
  phase,
  run: new Date().toISOString(),
  chromium: browser.version(),
  preservation,
  screens: [],
  errors: [],
};
try {
  for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ colorScheme: theme });
    const page = await context.newPage();
    page.on("pageerror", (e) => report.errors.push(e.message));
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const [name, route] of Object.entries(routes)) {
        await page.goto(`http://127.0.0.1:4321/v3/web/${route}`);
        await page.waitForSelector("html[data-ready=true]");
        await page.waitForTimeout(
          ["starter", "gpu"].includes(name) ? 650 : 180,
        );
        const prefix = `${name}-${theme}-${width}`;
        await page.screenshot({
          path: join(dir, `${prefix}.png`),
          fullPage: true,
        });
        if (name === "starter")
          await page.screenshot({ path: join(dir, `${prefix}-viewport.png`) });
        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          clipped: [
            ...document.querySelectorAll("main button, main .btn, header a"),
          ]
            .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
            .map((e) => e.textContent.trim().slice(0, 80)),
          h1: document.querySelectorAll("main h1").length,
          collapsed: [
            ...document.querySelectorAll(
              ".svc-tabbar > .svc-tabs, .studio-control-deck .controls",
            ),
          ]
            .filter((e) => e.getBoundingClientRect().width < 200)
            .map((e) => e.className),
          stage: (() => {
            const b = document
              .querySelector(".pv-stage, [data-stage], .ex-preview")
              ?.getBoundingClientRect();
            return b
              ? { x: b.x, y: b.y, width: b.width, height: b.height }
              : null;
          })(),
          bodyFont: getComputedStyle(document.body).fontSize,
        }));
        let axe;
        if (phase === "after" && [1440, 390].includes(width)) {
          const a = await new AxeBuilder({ page }).analyze();
          axe = a.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.map((n) => ({
              target: n.target,
              summary: n.failureSummary,
            })),
          }));
        }
        report.screens.push({
          name,
          theme,
          width,
          height,
          file: `${prefix}.png`,
          ...layout,
          axe,
        });
      }
      console.log(
        `${phase}: ${theme} ${width} · ${Object.keys(routes).length} screens captured`,
      );
    }
    await context.close();
  }
  if (phase === "after") {
    const sheetDir = join(ROOT, "v3/results/design/sheets");
    mkdirSync(sheetDir, { recursive: true });
    const sheet = await browser.newPage();
    for (const theme of ["light", "dark"])
      for (const [width, height] of sizes) {
        const mobile = width === 390;
        await sheet.setViewportSize({
          width: mobile ? 1640 : 2400,
          height: 1800,
        });
        const label = `${theme}-${width}`;
        const file = join(sheetDir, `${label}.html`);
        const cards = Object.keys(routes)
          .map(
            (name) =>
              `<figure><figcaption>${name} · ${width} × ${height}</figcaption><div class="crop"><img src="../after/${name}-${theme}-${width}.png" alt="${name}"></div></figure>`,
          )
          .join("");
        writeFileSync(
          file,
          `<!doctype html><html lang="ko"><meta charset="utf-8"><title>Simbly ${label}</title><style>*{box-sizing:border-box}body{margin:0;padding:24px;background:${theme === "dark" ? "#121419" : "#fafbfc"};color:${theme === "dark" ? "#f1f3f8" : "#20242e"};font:16px sans-serif}h1{font-size:24px}main{display:grid;grid-template-columns:repeat(${mobile ? 4 : 3},minmax(0,1fr));gap:20px}figure{margin:0;min-width:0}figcaption{padding:8px 0}.crop{aspect-ratio:${width}/${height};overflow:hidden;border:1px solid #69758b}img{display:block;width:100%}</style><h1>Simbly · ${label} · first viewport overview</h1><main>${cards}</main></html>`,
        );
        await sheet.goto(pathToFileURL(file).href);
        await sheet.waitForFunction(() =>
          [...document.images].every((i) => i.complete && i.naturalWidth > 0),
        );
        await sheet.screenshot({
          path: join(sheetDir, `${label}.png`),
          fullPage: true,
        });
      }
    await sheet.close();
  }
} finally {
  writeFileSync(join(dir, "review.json"), JSON.stringify(report, null, 2));
  await browser.close();
  await new Promise((r) => server.close(r));
}
const bad = report.screens.filter(
  (s) =>
    s.overflow > 1 ||
    s.clipped.length ||
    s.collapsed.length ||
    s.h1 !== 1 ||
    (s.axe?.length ?? 0),
);
console.log(
  JSON.stringify(
    {
      screens: report.screens.length,
      issues: bad.map((s) => ({
        screen: `${s.name}-${s.theme}-${s.width}`,
        overflow: s.overflow,
        clipped: s.clipped,
        collapsed: s.collapsed,
        axe: s.axe?.map((a) => a.id),
      })),
      preservation,
      errors: report.errors,
    },
    null,
    2,
  ),
);
if (
  phase === "after" &&
  (bad.length || !preservation.unchanged || report.errors.length)
)
  process.exitCode = 1;
