// Local opt-in QA. This module is loaded only with ?a11y=1; no network or user-record fixture mutation.
import { h } from "../../../web/ui.js";
const routes = [
  "/",
  "/studio/cpu",
  "/studio/gpu",
  "/studio/memory",
  "/studio/storage",
  "/explore",
  "/compare/cpu",
  "/compare/gpu",
  "/compare/memory",
  "/compare/storage",
  "/my-specs",
  "/mac",
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const box = h("aside", {
  id: "qa-controls",
  "aria-label": "로컬 품질 검수 도구",
});
const out = h("pre", { id: "qa-report", "aria-live": "off" }, "대기");
const status = h("p", { id: "qa-status", role: "status" }, "로컬 검수 준비");
const go = h(
  "button",
  { type: "button", onclick: () => run(false) },
  "전체 접근성 검사",
);
const one = h(
  "button",
  { type: "button", onclick: () => run(true) },
  "현재 화면 접근성 검사",
);
box.append(
  go,
  one,
  status,
  h("details", {}, h("summary", {}, "검사 결과"), out),
);
const style = document.createElement("link");
style.rel = "stylesheet";
style.href = new URL("./runner.css", import.meta.url);
document.head.append(style);
document.body.append(box);
const axeScript = document.createElement("script");
axeScript.src = new URL("./vendor/axe.min.js", import.meta.url);
document.head.append(axeScript);
const query = new URLSearchParams(location.search);
if (query.get("qaStore") === "isolated") {
  for (const [label, raw] of [
    ["잘못된 저장 데이터 시험", "{broken"],
    ["빈 기록 시험", "{}"],
  ])
    box.append(
      h(
        "button",
        {
          type: "button",
          onclick: () => {
            localStorage.setItem("simbly.v3.qa.isolated", raw);
            location.reload();
          },
        },
        label,
      ),
    );
  const recovery = h(
    "button",
    {
      type: "button",
      onclick: () => {
        const keys = Object.keys(localStorage).filter((k) =>
          k.startsWith("simbly.v3.qa.isolated.recovery."),
        );
        out.textContent = JSON.stringify(
          {
            fixture: "isolated-only",
            backups: keys.map((key) => ({
              key,
              raw: localStorage.getItem(key),
            })),
            currentBytes: localStorage.getItem("simbly.v3.qa.isolated"),
          },
          null,
          2,
        );
      },
    },
    "복구 사본 확인",
  );
  box.append(recovery);
}
async function run(current = false) {
  go.disabled = one.disabled = true;
  const savedTheme = document.documentElement.dataset.theme;
  const savedRoute = location.hash;
  const results = [];
  try {
    for (const theme of current ? [savedTheme ?? "light"] : ["light", "dark"]) {
      document.documentElement.dataset.theme = theme;
      window.dispatchEvent(new Event("simbly:theme"));
      for (const route of current ? [location.hash.slice(1) || "/"] : routes) {
        location.hash = "#" + route;
        await wait(700);
        const scan = await globalThis.axe.run(
          { exclude: [["#qa-controls"]] },
          {
            runOnly: {
              type: "tag",
              values: [
                "wcag2a",
                "wcag2aa",
                "wcag21aa",
                "wcag22aa",
                "best-practice",
              ],
            },
          },
        );
        const overflow = document.documentElement.scrollWidth > innerWidth + 1;
        results.push({
          route,
          theme,
          width: innerWidth,
          height: innerHeight,
          overflow,
          violations: scan.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.map((n) => ({
              target: n.target,
              summary: n.failureSummary,
              html: n.html,
            })),
          })),
          incomplete: scan.incomplete.map((v) => ({
            id: v.id,
            count: v.nodes.length,
          })),
          passes: scan.passes.length,
        });
        status.textContent = `검사 ${results.length}개 · 위반 ${results.reduce((n, r) => n + r.violations.length, 0)}개`;
      }
    }
    out.textContent = JSON.stringify(
      {
        engine: globalThis.axe.version,
        completedAt: new Date().toISOString(),
        results,
      },
      null,
      2,
    );
    status.textContent = `완료 ${results.length}개 · 위반 ${results.reduce((n, r) => n + r.violations.length, 0)}개`;
  } catch (e) {
    out.textContent = JSON.stringify({ error: e.message, results }, null, 2);
    status.textContent = "검사 오류";
  } finally {
    if (savedTheme) document.documentElement.dataset.theme = savedTheme;
    else delete document.documentElement.dataset.theme;
    window.dispatchEvent(new Event("simbly:theme"));
    location.hash = savedRoute;
    go.disabled = one.disabled = false;
  }
}
