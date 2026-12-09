// Browser end-to-end run (real Chromium, real engine, real server, real tsc for the live dev run).
// Regression run: EVP-1 browser verdicts are judged only from v3/results/evp1-browser-run1.json and FX-1 verdicts only
// from v3/results/fx1-browser-run1.json. Headless Chromium = browser timing pipeline only.
//   node v3/tests/e2e/starter.e2e.mjs
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { startServer } from "../../server.mjs";
import { ROOT, loadAll } from "../helpers.mjs";
import { synchronizedRun, synchronizedDevRun, meanFrameMs, SIM_TICK_MS } from "../../engine/index.mjs";

const PORT = 4318;
const BASE = `http://127.0.0.1:${PORT}/v3/web/`;
// UI smoke mode (NOT evidence): SIMBLY_E2E_DEV_UI=<dir> substitutes the registry so the gated development UI can be exercised
// with non-conforming DEV-1 records treated as values. Results and screenshots go to <dir>, never to v3/results.
const DEV_UI = process.env.SIMBLY_E2E_DEV_UI ?? null;
const SHOTS = DEV_UI ?? join(ROOT, "v3/results/screenshots");
mkdirSync(SHOTS, { recursive: true });
let { registry, byId, regDoc, packDoc } = loadAll();
let smokeRegistryText = null,
  smokeValidationText = null;
if (DEV_UI) {
  const { createRegistry, loadPacks } = await import("../../engine/index.mjs");
  const { readJson } = await import("../helpers.mjs");
  const doc = structuredClone(regDoc);
  for (const r of doc.records) if (r.workload === "dev-tsc") Object.assign(r, { preference: 3, deviation: null });
  if (!doc.records.some((r) => r.id === "fact.r1.ecore-clamp"))
    doc.records.push({ id: "fact.r1.ecore-clamp", kind: "device-fact", class: "Measured", device: "R1", metric: "execution-profile", value: { profile: "ecore-clamp" }, source: { path: "UI-SMOKE" }, scope: "UI smoke only", rights: {} });
  if (!doc.workloads["dev-tsc"]) {
    const m = readJson("v3/workloads/dev-tsc/manifest.json");
    doc.workloads["dev-tsc"] = { id: "dev-tsc", fixtureSha256: m.fixtureSha256, fixture: { files: m.files.map((f) => ({ path: f.path, lines: f.lines })), totals: m.totals, origin: m.origin }, typescript: "5.9.3", command: "node node_modules/typescript/bin/tsc -p tsconfig.json --extendedDiagnostics --pretty false" };
  }
  registry = createRegistry(doc);
  byId = new Map(loadPacks(packDoc, registry).map((p) => [p.id, p]));
  smokeRegistryText = JSON.stringify(doc);
  const v = readJson("v3/data/validation-status.json");
  v.elements["dev.outputDeterminism"] = { status: "pass" };
  smokeValidationText = JSON.stringify(v);
}
const results = [];
const metrics = { environment: { loadAverage: os.loadavg(), platform: `${os.platform()} ${os.release()}`, headless: true } };
const errors = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push({ name, status: "PASS" });
    console.log("PASS", name);
  } catch (e) {
    results.push({ name, status: "FAIL", error: String(e.message ?? e).slice(0, 500) });
    console.log("FAIL", name, "-", String(e.message ?? e).slice(0, 400));
  }
};
const assert = (c, msg) => {
  if (!c) throw Error(msg);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await startServer(PORT);
const browser = await chromium.launch();
metrics.environment.chromium = browser.version();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
if (DEV_UI) {
  await ctx.route("**/data/evidence/registry.json", (r) => r.fulfill({ contentType: "application/json", body: smokeRegistryText }));
  await ctx.route("**/data/validation-status.json", (r) => r.fulfill({ contentType: "application/json", body: smokeValidationText }));
}
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
// Service Phase 1 moved the research Starter from #/ to #/lab (#/ is now the Demo 1 Starter); "" keeps meaning that Starter.
const go = async (hash = "") => {
  if (!hash) await page.goto("about:blank"); // keep the original full page load for the Starter (a hash-only change would keep focus)
  await page.goto(BASE + (hash || "#/lab"));
  await page.waitForSelector("html[data-ready=true]");
};
const finishedAll = (sel, n, timeout = 20000) => page.waitForFunction(([s, k]) => document.querySelectorAll(s).length === k, [sel, n], { timeout });
const renderExpected = (cond, ids) => Object.fromEntries(synchronizedRun({ packs: ids.map((id) => byId.get(id)), condition: cond, registry }).rows.map((r) => [r.packId, r.completion.value === null ? null : `완료 ${r.completion.value.toFixed(2)} s`]));
const devExpected = (cond, ids) => Object.fromEntries(synchronizedDevRun({ packs: ids.map((id) => byId.get(id)), condition: cond, registry }).rows.map((r) => [r.packId, r.completion.value === null ? "미확인" : `완료 ${r.completion.value.toFixed(2)} s`]));
const hasDev = Boolean(byId.get("efficiency-4"));

try {
  await check("Starter: operable preview without sign-up or part names; planned categories are one muted line", async () => {
    await go();
    // Phase 5: verified real program first; every task labeled real program / self-made job / virtual experience
    const tabs = await page.$$eval(".preview-bar .seg button", (bs) => bs.map((b) => b.dataset.value));
    metrics.starterTabs = tabs;
    if (hasDev) assert(tabs[0] === "development", "real program (tsc) first: " + tabs.join(","));
    assert(tabs.indexOf("gaming") === tabs.length - 1, "virtual experience last");
    assert((await page.locator(".preview-facts [data-kind]").count()) === 1, "kind chip in facts");
    await page.click('.preview-bar .seg button[data-value="gaming"]');
    assert((await page.locator('.preview-facts [data-kind="virtual"]').textContent()) === "가상 체험", "gaming labeled virtual");
    await page.waitForTimeout(1200);
    assert((await page.locator(".preview .scene").count()) === 2, "two preview canvases");
    const nonBlank = await page.$$eval(".preview .scene", (cs) =>
      cs.map((c) => {
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        const set = new Set();
        for (let i = 0; i < d.length; i += 4 * 97) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
        return set.size;
      }),
    );
    assert(nonBlank.every((n) => n > 5), "canvases drawn: " + nonBlank);
    assert((await page.locator("input[type=text], input[type=email], input[type=password]").count()) === 0, "no forced text input");
    assert((await page.locator(".facts dd").count()) === 4, "program / experience / difference / status+evidence");
    const planned = await page.locator(".planned").textContent();
    assert(planned.includes("영상 편집") && planned.includes("일상 사용"), "planned listed");
    assert((await page.locator(".planned button, .planned a").count()) === 0, "planned items are not actionable");
    assert(!(await page.locator(".page.starter").textContent()).includes("시승"), "no '시승' wording");
    await page.screenshot({ path: join(SHOTS, "starter.png"), fullPage: true });
  });

  await check("Starter: keyboard + drag input; equal-mean pacing pair shown", async () => {
    const box = await page.locator(".preview .scene").first().boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 20, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.down("KeyW");
    await wait(300);
    await page.keyboard.up("KeyW");
    await page.click('.preview-sub .seg button[data-value="pacing"]');
    await page.waitForTimeout(400);
    const caps = await page.locator(".preview .lane-cap").allTextContents();
    assert(caps.some((c) => c.includes("간격 고르지 않음")) && caps.some((c) => c.includes("30 fps")), caps.join(" | "));
  });

  await check("Starter: development preview replays recorded tsc runs (or is withheld while pending); rendering preview runs measured lanes", async () => {
    const devTab = page.locator('.preview-bar .seg button[data-value="development"]');
    if (!hasDev) assert((await devTab.count()) === 0 && (await page.locator(".planned").textContent()).includes("개발"), "pending dev is not offered as working");
    else {
      await devTab.click();
      await page.waitForSelector(".preview .dlane");
      assert((await page.locator(".preview .dlane").count()) === 2, "two dev lanes");
      await finishedAll(".preview .dlane.finished", 2, 15000);
      const ids = await page.$$eval(".preview .dlane", (xs) => xs.map((x) => x.dataset.lane));
      const exp = devExpected({ scenario: "full", background: 0 }, ids);
      for (const id of ids) assert((await page.locator(`.preview .dlane[data-lane="${id}"] .rl-result`).textContent()) === exp[id], id);
      await page.screenshot({ path: join(SHOTS, "starter-dev.png"), fullPage: false });
    }
    await page.click('.preview-bar .seg button[data-value="rendering"]');
    await page.waitForSelector(".preview .rlane");
    await finishedAll(".preview .rlane.finished", await page.locator(".preview .rlane").count(), 15000);
  });

  await check("Starter → Studio in one click (multitasking preset applied, suggested packs)", async () => {
    await page.click('.preview-bar .seg button[data-value="multitasking"]');
    await page.click('[data-action="open-studio"]');
    await page.waitForURL(/#\/studio\/render-job/);
    await page.waitForSelector(".page.studio .rlane");
    assert((await page.locator('.page.studio .controls .seg button[data-value="4"][aria-checked="true"]').count()) === 1, "background 4 preset");
  });

  let renderPacks = [];
  await check("Studio render: synchronized run; displayed results equal the engine; pause / resume / reset", async () => {
    await page.click('.controls .seg button[data-value="0"]');
    renderPacks = await page.$$eval(".rlane", (xs) => xs.map((x) => x.dataset.lane));
    metrics.suggestedRenderPacks = renderPacks;
    assert(renderPacks.length === 3 && renderPacks.includes("balanced-8") && renderPacks.includes("wide-10"), "3 lanes, measured first: " + renderPacks);
    await page.selectOption('[data-control="speed"]', "0.25");
    await page.click('[data-action="run"]');
    await wait(500);
    await page.click('[data-action="pause"]');
    const t1 = await page.locator(".rl-time").first().textContent();
    await wait(400);
    assert((await page.locator(".rl-time").first().textContent()) === t1, "paused clock holds");
    await page.click('[data-action="pause"]');
    await page.selectOption('[data-control="speed"]', "1");
    await finishedAll(".rlane.finished", 3);
    const exp = renderExpected({ workers: 8, background: 0 }, renderPacks);
    for (const id of renderPacks) assert((await page.locator(`.rlane[data-lane="${id}"] .rl-result`).textContent()) === exp[id], id);
    await page.click('[data-action="reset"]');
    assert((await page.locator(".rlane.finished").count()) === 0, "reset clears");
    await page.screenshot({ path: join(SHOTS, "studio-render.png"), fullPage: true });
  });

  await check("Studio render: same condition to all lanes; spec change shows before/after with comparability verdict", async () => {
    await page.click('.controls .seg button[data-value="8"]');
    await page.click('[data-action="run"]');
    await finishedAll(".rlane.finished", 3);
    const exp = renderExpected({ workers: 8, background: 8 }, renderPacks);
    for (const id of renderPacks) assert((await page.locator(`.rlane[data-lane="${id}"] .rl-result`).textContent()) === exp[id], id);
    const third = renderPacks[2];
    const other = third === "performance-16" ? "essential-4" : "performance-16";
    await page.selectOption('[data-lane-swap="2"]', other);
    await page.waitForSelector(".change-panel:not([hidden]) li");
    assert((await page.locator(".change-panel li").first().getAttribute("data-verdict")) === "illustrative-only", "illustrative change is not a real change");
    await page.selectOption('[data-lane-swap="2"]', third);
    await page.click('.focus-ctl .seg button[data-value="focus"]');
    assert((await page.locator(".rlane:not([hidden])").count()) === 1, "focus shows one lane");
    await page.click('.focus-ctl .seg button[data-value="side"]');
    await page.click('.controls .seg button[data-value="0"]');
  });

  await check("Actual run on this device (browser workers): checksum-verified kernel", async () => {
    await page.click('[data-action="live"]');
    await page.waitForSelector('.rlane[data-lane="this-device"].finished', { timeout: 90000 });
    await page.waitForFunction(() => document.querySelector(".live-out")?.textContent.includes("n=1"), null, { timeout: 10000 });
    const txt = await page.locator('.rlane[data-lane="this-device"] .rl-result').textContent();
    metrics.liveRender = { text: txt };
    assert(/완료 \d+\.\d\d s/.test(txt), txt);
  });

  await check("Compare render: engine values, evidence classes, provenance (SHA256), other sessions; save criterion", async () => {
    await page.click('[data-action="to-compare"]');
    await page.waitForURL(/#\/compare\/render-job/);
    await page.waitForSelector(".cmp-table tbody tr");
    const rows = await page.$$eval(".cmp-table tbody tr", (rs) => rs.map((r) => [r.dataset.pack, r.dataset.class]));
    metrics.compareRows = rows;
    assert(rows.some(([p]) => p === "this-device") && new Set(rows.map((r) => r[1])).size >= 2, JSON.stringify(rows));
    await page.locator('.cmp-table tr[data-pack="balanced-8"] .prov summary').first().click();
    const prov = await page.locator('.cmp-table tr[data-pack="balanced-8"]').textContent();
    assert(/sha256 [0-9a-f]{16}/.test(prov) && prov.includes("다른 측정 세션"), "provenance + sessions");
    await page.$eval(".satisfy input[type=range]", (el) => {
      el.value = "1.2";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    assert((await page.locator(".solver-out [data-verdict]").count()) >= 4, "verdicts");
    // Phase 5: replay ↔ numbers panel follows the goal; main table no longer overflows with model columns
    assert((await page.locator('[data-section="experience-link"] .xlink-row').count()) === rows.filter(([p]) => p !== "this-device").length, "one link row per compared lane");
    const goalLeft = await page.locator('[data-section="experience-link"] .xlink-goal').first().evaluate((e) => e.style.left);
    assert(goalLeft && goalLeft !== "0.00%", "goal line placed: " + goalLeft);
    assert((await page.locator(".cmp-table thead th").count()) === 6, "6 columns");
    assert((await page.locator('[data-section="model"] [data-section="model-history"]').count()) >= 1, "model validation history kept (collapsed)");
    const overflow = await page.$eval(".cmp-table", (t) => t.scrollWidth - t.parentElement.clientWidth);
    metrics.compareTableOverflowPx = overflow;
    assert(overflow <= 1, "compare table fits at 1280 px: overflow " + overflow);
    // Phase 4 decision helper: target verdicts with uncertainty, measured differences, pros/cons, not-comparable list
    const verdicts = await page.$$eval(".solver-out [data-verdict]", (xs) => xs.map((x) => [x.dataset.pack, x.dataset.verdict]));
    metrics.compareVerdicts = verdicts;
    assert(verdicts.every(([, v]) => ["meets", "uncertain", "does-not-meet", "illustrative", "unknown", "not-comparable"].includes(v)), JSON.stringify(verdicts));
    assert(verdicts.filter(([p]) => ["essential-4", "performance-16"].includes(p)).every(([, v]) => v === "illustrative"), "illustrative packs are never judged");
    assert((await page.locator('[data-section="differences"] tr[data-pair]').count()) >= 1, "pairwise differences");
    assert((await page.locator('[data-section="differences"]').textContent()).includes("가격 정보가 없어"), "no price-performance");
    assert((await page.locator('[data-section="pros-cons"] li[data-pack="wide-10"]').textContent()).includes("장점"), "Wide measured strength");
    assert((await page.locator('[data-section="pros-cons"] li[data-pack="balanced-8"]').textContent()).includes("단점"), "Balanced measured weakness mirrors it");
    assert((await page.locator('[data-section="not-comparable"] li').count()) >= 2, "not-comparable list");
    await page.click('[data-action="save-spec"]');
    await page.screenshot({ path: join(SHOTS, "compare-render.png"), fullPage: true });
  });

  await check("Studio dev: recorded tsc runs replay with phases; Unknown packs never get values", async () => {
    await go("#/studio/dev-build");
    if (!hasDev) {
      assert((await page.locator(".dlane").count()) >= 2 || (await page.locator(".notice").count()) >= 1, "dev studio renders honest state");
      return;
    }
    const ids = await page.$$eval(".dlane", (xs) => xs.map((x) => x.dataset.lane));
    await page.click('[data-action="run"]');
    await finishedAll(".dlane.finished", ids.length, 15000);
    const exp = devExpected({ scenario: "full", background: 0 }, ids);
    for (const id of ids) assert((await page.locator(`.dlane[data-lane="${id}"] .rl-result`).textContent()) === exp[id], id);
    const term = await page.locator(".dlane .term").first().textContent();
    assert(term.includes("타입 검사") && term.includes("빌드 완료"), term);
    await page.selectOption('[data-lane-swap="1"]', "wide-10");
    await page.waitForSelector('.dlane[data-lane="wide-10"][data-mode="none"]');
    assert((await page.locator('.dlane[data-lane="wide-10"] .term').textContent()).includes("기록이 없습니다"), "no record → no value");
    assert((await page.locator(".change-panel li").first().getAttribute("data-verdict")) === "unknown", "Unknown change verdict");
    await page.selectOption('[data-lane-swap="1"]', "efficiency-4");
    assert((await page.locator(".change-panel li").first().getAttribute("data-verdict")) === "unknown", "change from an Unknown lane stays undecidable");
    await page.click('.controls .seg button[data-value="incremental"]');
    await page.click('[data-action="run"]');
    await finishedAll(".dlane.finished", 2, 15000);
    const exp2 = devExpected({ scenario: "incremental", background: 0 }, ["balanced-8", "efficiency-4"]);
    for (const id of ["balanced-8", "efficiency-4"]) assert((await page.locator(`.dlane[data-lane="${id}"] .rl-result`).textContent()) === exp2[id], id);
    await page.click('.controls .seg button[data-value="full"]');
    await page.screenshot({ path: join(SHOTS, "studio-dev.png"), fullPage: true });
  });

  await check("Studio dev: real tsc execution on this device via the local server (3 repetitions), comparability stated", async () => {
    if (!hasDev) return;
    await page.selectOption('[data-control="repeat"]', "3");
    await page.click('[data-action="live"]');
    await page.waitForFunction(() => document.querySelector(".live-out")?.textContent.includes("n=3"), null, { timeout: 90000 });
    const txt = await page.locator(".live-out").textContent();
    metrics.liveDev = { text: txt };
    assert(txt.includes("비교할 수 있습니다"), txt);
  });

  await check("Compare dev: build times, phases, range rule, live row; save criterion", async () => {
    if (!hasDev) return;
    await page.click('[data-action="to-compare"]');
    await page.waitForURL(/#\/compare\/dev-build/);
    await page.waitForSelector(".cmp-table tbody tr");
    const rows = await page.$$eval(".cmp-table tbody tr", (rs) => rs.map((r) => r.dataset.pack));
    assert(rows.includes("this-device") && rows.length >= 3, rows.join(","));
    assert((await page.locator(".phase-table thead").textContent()).includes("타입 검사"), "phase columns (collapsed table)");
    assert((await page.locator('[data-section="experience-link"] .xlink-row').count()) === rows.filter((p) => p !== "this-device").length, "dev replay ↔ numbers");
    await page.click('[data-action="save-spec"]');
    await page.screenshot({ path: join(SHOTS, "compare-dev.png"), fullPage: true });
  });

  await check("Spec packs: per-simulation sets, suggestion, observed advantages, no-evidence list, expert layers", async () => {
    await go("#/packs/render-job");
    assert((await page.locator(".pick-list li").count()) >= 3, "≥3 packs");
    // Phase 5: picks follow MY goal for this task, not evidence grade
    await page.fill('[data-control="goal"]', "1.0");
    await page.click('[data-action="apply-goal"]');
    await page.waitForSelector('[data-section="goal"][data-mode="goal"]');
    const roles = await page.$$eval(".pick-list [data-role]", (xs) => xs.map((x) => [x.closest("li").dataset.pack, x.dataset.role]));
    metrics.goalRoles = roles;
    assert(roles.some(([, r]) => r === "closest-meeting"), JSON.stringify(roles));
    assert(!roles.some(([p]) => ["essential-4", "performance-16"].includes(p)), "example packs never picked as meeting");
    assert((await page.locator('[data-section="not-judged"]').textContent()).includes("Essential"), "example packs listed as not judged");
    assert((await page.locator(".adv").first().textContent()).length > 0, "advantage line");
    const wideAdv = await page.locator('li[data-pack="wide-10"] .adv').textContent();
    assert(wideAdv.includes("빠름"), "Wide's measured advantage shown: " + wideAdv);
    // Phase 4: traits per task from measured advantages, not from names; reference vs virtual made explicit
    assert((await page.locator('li[data-pack="wide-10"] .trait').getAttribute("data-trait")) === "parallel", "Wide: parallel (measured)");
    assert((await page.locator('li[data-pack="balanced-8"] .trait').getAttribute("data-trait")) === "none", "Balanced name does not make it balanced");
    assert((await page.locator('li[data-pack="essential-4"] .trait').textContent()).includes("가상 사양팩"), "virtual pack labeled");
    const unsup = await page.locator('[data-section="unsupported-traits"]').textContent();
    assert(unsup.includes("메모리 용량 중심") && unsup.includes("그래픽 처리 중심"), "unsupported trait types listed");
    await page.check(".toggle input");
    const t = await page.locator(".spec-table").textContent();
    assert(t.includes("물리 사양") && t.includes("성능 파라미터") && t.includes("직접 측정") && t.includes("미확인"), "layers + Unknown");
    await page.screenshot({ path: join(SHOTS, "packs.png"), fullPage: true });
    await go("#/packs/dev-build");
    if (hasDev) assert((await page.locator('[data-section="no-evidence"]').textContent()).includes("Wide"), "Wide listed without dev evidence");
    await page.uncheck(".toggle input");
  });

  await check("Frame flow: Studio with 3 synchronized lanes; V5/V7 regression; V6 recorded only", async () => {
    await go("#/studio/frame-experience");
    await page.waitForFunction(() => window.__simbly?.frame?.().display, null, { timeout: 10000 });
    assert((await page.locator(".frame-stage .scene").count()) === 3, "3 lanes");
    const box = await page.locator(".frame-stage .scene").first().boundingBox();
    for (let k = 0; k < 14; k++) {
      await page.keyboard.down(k % 2 ? "KeyD" : "KeyA");
      await wait(180);
      await page.keyboard.up(k % 2 ? "KeyD" : "KeyA");
      await page.mouse.move(box.x + 50 + k * 10, box.y + 60);
      await page.mouse.down();
      await page.mouse.move(box.x + 90 + k * 10, box.y + 70, { steps: 3 });
      await page.mouse.up();
      await wait(220);
    }
    await wait(800);
    const s = await page.evaluate(() => window.__simbly.frame());
    const D = s.display.intervalMs;
    const lanes = s.lanes.map((l) => ({ id: l.condition.id, representable: l.representability.representable, expectedMs: Math.max(meanFrameMs(l.condition), D), meanMs: l.stats.presentedIntervalMeanMs, sdMs: l.stats.presentedIntervalSdMs, latencyMs: l.condition.latencyMs, latencyMedianMs: l.stats.inputLatencyMedianMs, latencyN: l.stats.inputLatencySamples, fp: l.inputFingerprint, cond: l.condition }));
    const v5 = lanes.filter((l) => l.representable).map((l) => Math.abs(l.meanMs - l.expectedMs) / l.expectedMs <= 0.1);
    const v6 = lanes.map((l) => ({ id: l.id, ok: l.latencyN > 0 && l.latencyMedianMs >= l.latencyMs && l.latencyMedianMs <= l.latencyMs + meanFrameMs(l.cond) + 2 * D + SIM_TICK_MS }));
    metrics.frame = { displayHz: s.display.hz, selfLoad: s.selfLoad, lanes: lanes.map(({ cond: _c, ...x }) => x) };
    metrics.V5 = { pass: v5.every(Boolean) };
    metrics.V6 = { pass: v6.every((x) => x.ok), perLane: v6, note: "recorded only; judged FAIL in EVP-1" };
    metrics.V7 = { pass: new Set(lanes.map((l) => l.fp)).size === 1 };
    await page.screenshot({ path: join(SHOTS, "studio-frame.png"), fullPage: true });
    assert(metrics.V5.pass, "V5 " + JSON.stringify(lanes.map((l) => [l.id, l.meanMs?.toFixed(2), l.expectedMs.toFixed(2)])));
    assert(metrics.V7.pass, "V7");
    const text = await page.locator(".page.studio").textContent();
    assert(text.includes("브라우저 입력→화면 갱신") && text.includes("실제 입력→빛"), "browser vs photon latency separated");
  });

  await check("Frame: above-refresh condition flagged; replay; sequential mode hands the same input to the next condition", async () => {
    await page.selectOption('select[aria-label="레인 1 조건"]', "smooth-120");
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => window.__simbly.frame());
    if (s.display.hz < 118) assert(s.lanes[0].representability.representable === false && (await page.locator(".lane-warn:not([hidden])").count()) >= 1, "120 fps flagged");
    await page.click('[data-action="replay"]');
    await page.waitForTimeout(500);
    assert((await page.locator(".lane-status").textContent()).includes("다시 재생"), "replay status");
    await page.click('.controls .seg button[data-value="sequential"]');
    assert((await page.locator(".frame-stage .scene").count()) === 1, "one screen");
    const box = await page.locator(".frame-stage .scene").boundingBox();
    for (let k = 0; k < 6; k++) {
      await page.keyboard.down("KeyW");
      await wait(150);
      await page.keyboard.up("KeyW");
      await page.mouse.move(box.x + 100, box.y + 100);
      await page.mouse.down();
      await page.mouse.move(box.x + 160, box.y + 110, { steps: 3 });
      await page.mouse.up();
    }
    await page.click('.seq-tabs [data-seq="1"]');
    await page.waitForFunction(() => window.__simbly.frame().replaying === false, null, { timeout: 15000 });
    const q = await page.evaluate(() => window.__simbly.seq());
    metrics.sequential = q;
    assert(q.recordedFingerprint && q.recordedFingerprint === q.appliedFingerprint, JSON.stringify(q));
    await page.screenshot({ path: join(SHOTS, "studio-frame-sequential.png"), fullPage: true });
    await page.click('.controls .seg button[data-value="side"]');
  });

  await check("V9 regression + warning path executed (main-thread load) + no false positive", async () => {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 8 });
    await page.waitForTimeout(3000);
    let s = await page.evaluate(() => window.__simbly.frame());
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    metrics.V9 = { slowFraction: s.browser.slowFraction, degraded: s.browser.degraded };
    assert(s.browser.slowFraction > 0.1 ? s.browser.degraded : !s.browser.degraded, JSON.stringify(metrics.V9));
    await page.evaluate(() => {
      window.__busy = setInterval(() => {
        const t = performance.now();
        while (performance.now() - t < 45);
      }, 16);
    });
    await page.waitForTimeout(3500);
    s = await page.evaluate(() => window.__simbly.frame());
    const status = await page.locator(".lane-status").textContent();
    await page.evaluate(() => clearInterval(window.__busy));
    metrics.warningPath = { slowFraction: s.browser.slowFraction, degraded: s.browser.degraded, shown: status.includes("제때") };
    assert(s.browser.slowFraction > 0.1 && s.browser.degraded && status.includes("제때"), JSON.stringify(metrics.warningPath));
    await page.click('[data-action="reset"]');
    await page.waitForTimeout(4000);
    s = await page.evaluate(() => window.__simbly.frame());
    metrics.noFalsePositive = { slowFraction: s.browser.slowFraction, degraded: s.browser.degraded };
    assert(!s.browser.degraded, "no warning without load");
  });

  await check("Frame Compare → My Specs: SD column, photon Unknown, preference saved; target spec document", async () => {
    await page.click('[data-action="to-compare"]');
    await page.waitForURL(/#\/compare\/frame-experience/);
    assert((await page.locator(".cmp-table thead").textContent()).includes("간격 편차"), "SD column");
    await page.screenshot({ path: join(SHOTS, "compare-frame.png"), fullPage: true });
    await page.locator('input[name="enough"]').nth(1).check();
    await page.click('[data-action="save-spec"]');
    await go("#/my-specs");
    const doc = await page.locator(".spec-doc").textContent();
    assert(doc.includes("개인 성능 목표 명세서") && doc.includes("구매용 사양 명세서가 아닙니다"), "not a purchase spec");
    for (const sec of ["targets", "undeterminable", "evidence", "programs", "experienced", "profiles", "hardware", "candidates"]) assert((await page.locator(`[data-section="${sec}"]`).count()) === 1, sec);
    assert((await page.locator(".spec-doc").getAttribute("data-kind")) === "personal-performance-target", "no purchase-grade document without an approved scope");
    // Phase 5: plain summary first — five categories per goal, no file names or IDs on the main view
    const nT = await page.locator(".sum-target").count();
    assert(nT === (await page.locator('[data-section="targets"] li').count()) && nT >= 2, `one summary block per goal (${nT})`);
    for (const k of ["goal", "reference", "model", "hardware", "unknown"]) assert((await page.locator(`.sum-target [data-summary="${k}"]`).count()) === nT, k);
    const summary = await page.locator('[data-section="summary"]').textContent();
    assert(!/\.json|purchaseValidated|sha256|m\.r1\./.test(summary), "no file names / IDs in the summary");
    assert((await page.locator('.sum-target [data-summary="hardware"]').first().textContent()).includes("없음"), "no purchasable requirement");
    assert((await page.locator('[data-section="detail-doc"]').getAttribute("open")) === null, "detailed document collapsed by default");
    await page.locator('[data-section="detail-doc"] > summary').click();
    assert((await page.locator('[data-section="hardware"]').getAttribute("data-status")) !== "approved-scope", "no hardware requirement without approval");
    assert((await page.locator('[data-section="profiles"] thead th').count()) === (hasDev ? 3 : 2) + 2, "one matrix column per target");
    assert(!/최소\s*\d+\s*(코어|GB)/.test(doc), "no minimum core / RAM statement");
    assert((await page.locator('[data-section="undeterminable"]').textContent()).includes("그래픽 성능"), "GPU undeterminable");
    assert((await page.locator('[data-section="targets"] li').count()) === (hasDev ? 3 : 2), "one target per simulation");
    await page.screenshot({ path: join(SHOTS, "my-specs.png"), fullPage: true });
  });

  await check("User value study environment: real sessions disabled; rehearsal A and B complete with engine-keyed scoring", async () => {
    await go("#/study");
    assert(await page.locator("button:has-text('실제 참가자 세션')").isDisabled(), "real sessions disabled");
    for (const c of ["a", "b"]) {
      await page.click(`[data-action="rehearse-${c}"]`);
      if (c === "b") {
        await page.waitForSelector(".study-stage .scene");
        await page.click('[data-action="next"]');
      }
      await page.click('[data-action="next"]');
      await page.waitForSelector(".study-form");
      for (const fs of await page.locator(".study-form fieldset").all()) await fs.locator("input").first().check();
      await page.click('[data-action="submit"]');
      await page.waitForSelector('[data-action="home"]');
      await page.click('[data-action="home"]');
    }
    assert((await page.locator("tr[data-session]").count()) === 2, "two rehearsal sessions stored");
    await page.screenshot({ path: join(SHOTS, "study.png"), fullPage: true });
  });

  await check("Blender: shown exactly as the real BLD-1 gate says (pending → never runs, no values)", async () => {
    const realOpen = JSON.parse(readFileSync(join(ROOT, "v3/data/validation-status.json"), "utf8")).elements["blender.activation"]?.status === "pass";
    metrics.blenderGate = realOpen ? "pass" : "pending";
    await go("#/simulations");
    const cat = page.locator('[data-category="blender"]');
    assert((await cat.count()) === 1, "Blender category listed");
    assert((await cat.getAttribute("data-status")) === (realOpen ? "available" : "pending"));
    if (realOpen) return;
    assert(await cat.locator("button").isDisabled(), "pending category cannot be opened");
    await go("#/studio/blender-render");
    assert((await page.locator('.notice[data-status="pending"]').count()) === 1, "Studio shows the pending note");
    assert((await page.locator("canvas, .lanes, .blane, [data-action=play]").count()) === 0, "nothing runs");
    await go("#/packs/blender-render");
    assert((await page.locator('.notice[data-status="pending"]').count()) === 1, "Spec packs shows the pending note");
    await go("#/compare/blender-render");
    assert((await page.locator(".cmp-table").count()) === 0 || !(await page.locator("h1").first().textContent()).includes("Blender"), "no Blender compare while pending");
  });

  await check("Blender UI with TEST-FIXTURE data (route-injected, not evidence): real-program first, completion-only replay, image at completion", async () => {
    const reg = JSON.parse(readFileSync(join(ROOT, "v3/data/evidence/registry.json"), "utf8"));
    const val = JSON.parse(readFileSync(join(ROOT, "v3/data/validation-status.json"), "utf8"));
    const IMG = "v3/data/measurements/TEST-FIXTURE-outputs/res360-s32.png";
    const fx = (b, med) => ({
      id: `m.r1.test-fixture.res360-s32.default.b${b}`, kind: "measurement", class: "Measured", device: "R1", workload: "blender-scene",
      condition: { preset: "res360-s32", profile: "default", background: b, device: "CPU" }, metric: "wallSeconds", unit: "s",
      stats: { n: 5, values: [med, med, med, med, med], median: med, min: med * 0.98, max: med * 1.02, cv: 0.01 },
      timeline: { run: 0, wallSeconds: med, renderFinishedSeconds: med - 0.2, progressMode: "completion-only", progress: [], events: [], command: "TEST FIXTURE" },
      preference: 3, deviation: null, quality: { protocol: "TEST-FIXTURE" }, outputImage: IMG,
      source: { path: "<TEST FIXTURE>", sha256: "0".repeat(64), session: "test-fixture", protocol: "TEST-FIXTURE" },
      environment: { blender: { version: "4.5.17" } }, scope: "TEST FIXTURE — not a measurement", rights: { owner: "test" }, uncertainty: { cv: 0.01, n: 5, note: "TEST FIXTURE" },
    });
    reg.records.push(fx(0, 1.2), fx(4, 1.8));
    val.elements["blender.activation"] = { status: "pass", presets: ["res360-s32"], protocol: "TEST-FIXTURE" };
    const { encodePng } = await import("../../measure/blender/png.mjs");
    const png = encodePng({ width: 64, height: 36, channels: 3, data: Buffer.alloc(64 * 36 * 3, 90) });
    const bctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
    await bctx.route("**/data/evidence/registry.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(reg) }));
    await bctx.route("**/data/validation-status.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(val) }));
    await bctx.route("**/TEST-FIXTURE-outputs/*.png", (r) => r.fulfill({ contentType: "image/png", body: png }));
    const bp = await bctx.newPage();
    const errs = [];
    bp.on("pageerror", (e) => errs.push(e.message));
    bp.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    try {
      await bp.goto(BASE + "#/lab");
      await bp.waitForSelector("html[data-ready=true]");
      const tabs = await bp.$$eval(".preview-bar .seg button", (bs) => bs.map((b) => b.dataset.value));
      assert(tabs.indexOf("blender") >= 0 && tabs.indexOf("blender") < tabs.indexOf("rendering"), "Blender (real program) before self-made jobs: " + tabs);
      await bp.goto(BASE + "#/studio/blender-render");
      await bp.waitForSelector(".blane");
      assert((await bp.locator(".blane").count()) === 2, "b0 vs b4 lanes");
      await bp.click('[data-action="run"]');
      await bp.waitForSelector(".blane.running");
      const runningText = await bp.locator(".blane.running .bl-status").first().textContent();
      assert(runningText.includes("진행률 미측정"), "completion-only: no invented progress: " + runningText);
      assert(await bp.locator(".blane.running .bl-img").first().isHidden(), "image only at completion");
      await bp.waitForFunction(() => document.querySelectorAll(".blane.finished").length === 2, null, { timeout: 10000 });
      assert(await bp.locator(".blane.finished .bl-img").first().isVisible(), "rendered image shown at completion");
      assert((await bp.locator(".blane.finished .bl-result").first().textContent()).includes("완료 1.20 s"), "engine value");
      await bp.click('.controls .seg button[data-value="packs"]');
      assert((await bp.locator(".blane.unknown").count()) >= 1, "packs without Blender records never run");
      await bp.goto(BASE + "#/compare/blender-render");
      await bp.waitForSelector(".cmp-table tbody tr");
      const rows = await bp.$$eval(".cmp-table tbody tr", (rs) => rs.map((r) => [r.dataset.pack, r.dataset.class]));
      assert(rows.filter(([, c]) => c === "Measured").length === 1 && rows.every(([, c]) => ["Measured", "Unknown"].includes(c)), JSON.stringify(rows));
      assert((await bp.locator('[data-section="same-device-contrast"]').textContent()).includes("느려졌습니다"), "same-device contrast");
      assert((await bp.locator(".solver-out [data-verdict]").count()) >= 2, "goal verdicts");
      await bp.screenshot({ path: join(SHOTS, "studio-blender-fixture.png"), fullPage: true });
      assert(errs.length === 0, errs.join(" | "));
    } finally {
      await bctx.close();
    }
  });

  await check("Accessibility: axe-core finds no serious/critical violations on every screen", async () => {
    const out = {};
    for (const hash of ["", "#/simulations", "#/packs/render-job", "#/studio/render-job", "#/studio/dev-build", "#/studio/frame-experience", "#/compare/render-job", "#/my-specs", "#/study"]) {
      await go(hash);
      await page.waitForTimeout(500);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const bad = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
      out[hash || "#/"] = bad.map((v) => `${v.id}(${v.nodes.length})`);
    }
    metrics.axe = out;
    const all = Object.entries(out).filter(([, v]) => v.length);
    assert(!all.length, JSON.stringify(all));
  });

  await check("Keyboard: tab reaches primary actions; skip link; focus visible", async () => {
    await go();
    await page.keyboard.press("Tab");
    assert((await page.evaluate(() => document.activeElement?.className)) === "skip", "skip link first");
    let found = false;
    for (let i = 0; i < 40 && !found; i++) {
      await page.keyboard.press("Tab");
      found = await page.evaluate(() => document.activeElement?.dataset?.action === "open-studio");
    }
    assert(found, "Studio action reachable by keyboard");
    const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    assert(outline !== "none", "focus ring");
  });

  await check("Reduced motion: no autoplay on Starter", async () => {
    const rctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const rp = await rctx.newPage();
    await rp.goto(BASE + "#/lab");
    await rp.waitForSelector("html[data-ready=true]");
    await rp.waitForTimeout(600);
    assert((await rp.locator(".preview .finished, .preview .running").count()) === 0, "first (recorded) preview does not autoplay");
    await rp.click('.preview-bar .seg button[data-value="gaming"]');
    await rp.waitForTimeout(600);
    assert((await rp.locator(".lane-status").textContent()).includes("움직임 줄이기"), "reduced motion notice");
    await rctx.close();
  });

  await check("Theme toggle and dark mode render", async () => {
    await page.click("#theme");
    const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "dark" });
    const dp = await dctx.newPage();
    await dp.goto(BASE);
    await dp.waitForSelector("html[data-ready=true]");
    await dp.waitForTimeout(900);
    assert((await dp.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(18, 20, 25)", "dark background");
    await dp.screenshot({ path: join(SHOTS, "starter-dark.png"), fullPage: true });
    await dp.goto(BASE + "#/studio/dev-build");
    await dp.waitForTimeout(300);
    await dp.click('[data-action="run"]').catch(() => {});
    await dp.waitForTimeout(3500);
    await dp.screenshot({ path: join(SHOTS, "studio-dark.png"), fullPage: true });
    await dctx.close();
  });

  await check("Responsive: no horizontal page scroll at 390 px on every screen", async () => {
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const mp = await mctx.newPage();
    const over = [];
    for (const hash of ["", "#/simulations", "#/packs/render-job", "#/packs/dev-build", "#/studio/render-job", "#/studio/dev-build", "#/compare/render-job", "#/compare/dev-build", "#/studio/frame-experience", "#/my-specs", "#/study"]) {
      await mp.goto(BASE + (hash || "#/lab"));
      await mp.waitForSelector("html[data-ready=true]");
      await mp.waitForTimeout(400);
      const sw = await mp.evaluate(() => document.documentElement.scrollWidth);
      if (sw > 391) over.push(`${hash || "#/"}=${sw}`);
      if (hash === "") await mp.screenshot({ path: join(SHOTS, "starter-mobile.png"), fullPage: true });
      if (hash === "#/studio/dev-build") await mp.screenshot({ path: join(SHOTS, "studio-mobile.png"), fullPage: true });
    }
    await mctx.close();
    assert(!over.length, "horizontal overflow: " + over.join(", "));
  });

  await check("No page or console errors during the whole run", async () => {
    assert(!errors.length, errors.join("\n"));
  });
} finally {
  await browser.close();
  server.close();
}
const summary = { pass: results.filter((r) => r.status === "PASS").length, fail: results.filter((r) => r.status === "FAIL").length };
writeFileSync(DEV_UI ? join(DEV_UI, "e2e-dev-ui-smoke.json") : join(ROOT, "v3/results/e2e-results.json"), JSON.stringify({ schema: "simbly-v3-e2e-2", role: "regression run (EVP-1 browser verdicts: v3/results/evp1-browser-run1.json; FX-1: v3/results/fx1-browser-run1.json)", ranAt: new Date().toISOString(), summary, results, metrics, errors }, null, 1) + "\n");
console.log(`\n${summary.pass} passed, ${summary.fail} failed → v3/results/e2e-results.json`);
process.exit(summary.fail ? 1 : 0);
