import { cpuTab } from "./compare-cpu.js";
import { gpuTab } from "./compare-gpu.js";
import { memoryTab } from "./compare-memory.js";
import { storageTab } from "./compare-storage.js";
import { summaryBlock } from "./compare-summary.js";
export { summaryBlock } from "./compare-summary.js";
// Service Compare: the same job under two or more conditions, recomputed from the engine for the current Studio settings
// (never stored numbers), the user's "enough" choice, and the experience summary (linked to My Specs).
import { EXPERIENCES, cpuComparison, gpuComparison, capacityLabel, storageUsage } from "../../engine/experience.mjs";
import { h, toast } from "../ui.js";
import { sv, memoryCapacities, expTabs, gb, mult } from "./common.js";
import { memoryRows } from "./rows.js";
import { storageCapacities } from "./storage-model.js";

const TABS = {
  cpu: cpuTab,
  gpu: gpuTab,
  memory: memoryTab,
  storage: storageTab,
};

export function renderServiceCompare(root, ctx, [id]) {
  const exp = EXPERIENCES.includes(id) ? id : (sv(ctx).visited.at(-1) ?? "cpu");
  const page = h("section", { class: "page svc-compare", "data-exp": exp });
  const body = h("div", { class: "svc-cmp-body", "data-tab": exp });
  // CPU · GPU criteria come from the steps of the experience; this page saves memory and storage choices only.
  const stepped = exp === "cpu" || exp === "gpu";
  const details = h("div", { class: "compare-details" });
  const sumSlot = h("div");
  let destroy = null;
  const refresh = () => {
    sumSlot.replaceChildren(summaryBlock(ctx));
    toast("기준을 저장했습니다.");
  };
  root.append(page);
  page.append(
    h(
      "div",
      { class: "studio-head" },
      h("h1", {}, "상세 비교"),
      h(
        "p",
        { class: "lede" },
        stepped ? "조건별 결과를 수치로 비교합니다." : "조건별 결과를 비교하고, 기억할 조건을 저장합니다.",
      ),
    ),
    h(
      "div",
      { class: "svc-tabbar" },
      expTabs(exp, "#/compare/"),
      h(
        "a",
        { class: "small svc-research", href: "#/compare/render-job" },
        "연구 Compare (실측 기반)",
      ),
    ),
    body,
    details,
  );
  destroy = TABS[exp](body, ctx, refresh);
  // Results and the user's criterion come first. Replaying stays available as a deliberate next action.
  const stage = body.querySelector(":scope > .svc-stage");
  if (stage) {
    const replay = h(
      "details",
      { class: "compare-replay explain", "data-section": "replay" },
      h("summary", {}, "같은 조건으로 다시 체험하기"),
    );
    const actions = body.querySelector(":scope > .actions");
    if (actions) replay.append(actions);
    replay.append(stage);
    details.append(replay);
  }
  const highlights = h("section", {
    class: "comparison-highlights",
    "aria-label": "핵심 비교 결과",
  });
  let results = [];
  if (exp === "cpu") {
    const c = cpuComparison(ctx.svc, {
      complexity: sv(ctx).cpu.complexity,
      multipliers: sv(ctx).cpu.multipliers,
    });
    results = c.rows.map((r) => [
      `${mult(r.multiplier)} 처리 조건`,
      `${r.seconds.toFixed(2)}초`,
      r.savedVsSlowest > 0
        ? `${r.savedVsSlowest.toFixed(2)}초 단축`
        : "기준 완료 시간",
    ]);
  } else if (exp === "gpu") {
    const gpu = gpuComparison(ctx.svc, sv(ctx).gpu.lanes, {
      displayHz: ctx.state.lastFrame?.stats?.display?.hz,
    });
    results = sv(ctx).gpu.lanes.map((l, i) => [
      `${i === 0 ? "A" : "B"} 조건`,
      `${l.fps} fps`,
      gpu.rows[i].representable === false
        ? "이 화면에서 볼 수 없음"
        : `${l.latencyMs}ms 추가 지연 · ${l.pacing === "steady" ? "일정한 간격" : "프레임 간격 조건"}`,
    ]);
  } else if (exp === "memory") {
    results = memoryRows(
      ctx,
      sv(ctx).memory.workspace,
      memoryCapacities(ctx),
    ).cmp.rows.map((r) => [
      `${r.capacityGb}GB`,
      `${gb(r.fits ? r.remainingGb.value : r.overGb.value)}`,
      r.fits ? "남은 메모리" : "메모리 부족 · 속도 영향 미확인",
    ]);
  } else {
    results = storageCapacities(ctx).map((cap) => {
      const u = storageUsage(ctx.svc, sv(ctx).storage.lib, cap);
      return [
        capacityLabel(cap),
        gb(u.freeGb.value),
        u.full ? `파일 ${u.refused.length}개 용량 초과` : "남은 저장 공간",
      ];
    });
  }
  for (const [label, value, note] of results)
    highlights.append(
      h(
        "div",
        { class: "comparison-outcome" },
        h("h2", {}, label),
        h("strong", {}, value),
        h("p", {}, note),
      ),
    );
  body.querySelector(":scope > .lede")?.after(highlights);
  const tables = h(
    "details",
    { class: "comparison-details" },
    h("summary", {}, "전체 수치와 근거 보기"),
  );
  for (const t of [...body.querySelectorAll(":scope > table")])
    tables.append(t);
  details.append(tables);
  body.prepend(
    h(
      "p",
      { class: "comparison-evidence" },
      "가상 조건의 비교 결과 · 실제 제품의 성능 예측이 아닙니다.",
    ),
  );
  const layout = h("div", { class: "compare-layout" }),
    selection = h("section", {
      class: "compare-selection",
      "aria-label": stepped ? "기준을 정하는 곳" : "기록할 성능 조건",
    });
  body.before(layout);
  layout.append(body, selection);
  for (const el of [...body.children])
    if (el.matches(".svc-enough,.actions,[data-criterion-note]")) selection.append(el);
  selection.append(
    h("a", { class: "btn text", href: `#/studio/${exp}` }, "작업 조건 바꾸기"),
  );
  const stored = h(
    "details",
    { class: "comparison-saved" },
    h("summary", {}, "저장한 기준 확인"),
    sumSlot,
  );
  details.append(stored);
  sumSlot.append(summaryBlock(ctx));
  return () => destroy?.();
}
