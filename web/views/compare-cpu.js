import { cpuComparison } from "../../engine/experience.mjs";
import { h, evTag } from "../ui.js";
import { save } from "../store/index.js";
import { createRenderLanes } from "../components/render-lanes.js";
import { sv, enoughPicker, mult, num } from "./common.js";
import { cpuLaneSpecs, CPU_MODE_TEXT } from "./rows.js";
import { table } from "./compare-table.js";
export function cpuTab(el, ctx, refresh) {
  const st = sv(ctx).cpu;
  const ms = ctx.svc.cpu.multipliers.filter((m) => st.multipliers.includes(m));
  const cmp = cpuComparison(ctx.svc, {
    complexity: st.complexity,
    multipliers: ms,
  });
  const cx = ctx.svc.cpu.complexity.find((c) => c.id === st.complexity);
  const stage = h("div", { class: "c-svc-stage" });
  const lanes = createRenderLanes(stage, {
    secondUnit: "초",
    lanes: cpuLaneSpecs(ctx, ms, st.complexity),
    compact: true,
    headingLevel: 2,
    idlePreview: true,
    scene: "photos",
    progressText: (done, total) =>
      done ? `사진 ${done}/${total}장 내보냄` : `보정 전 사진 ${total}장`,
    modeText: CPU_MODE_TEXT,
  });
  el.append(
    h(
      "p",
      { class: "c-lede" },
      `같은 사진 32장 보정·내보내기 (보정 수준 ${{ simple: "기본", normal: "보통", detailed: "정밀" }[cx.id] ?? cx.label}) · 조건 ${ms.map(mult).join(" · ")}`,
    ),
    h(
      "div",
      { class: "l-actions" },
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--primary",
          "data-action": "cmp-run",
          onclick: () => lanes.run(),
        },
        "같은 작업 다시 실행",
      ),
      h(
        "button",
        {
          type: "button",
          class: "c-button",
          "data-action": "cmp-reset",
          onclick: () => lanes.reset(),
        },
        "초기화",
      ),
    ),
    stage,
    table(
      "cpu",
      ["조건", "완료 시간", "가장 느린 조건 대비", "근거"],
      cmp.rows.map((r) =>
        h(
          "tr",
          { "data-mult": String(r.multiplier) },
          h("th", { scope: "row" }, `가상 처리량 ${mult(r.multiplier)}`),
          h(
            "td",
            { class: "c-text--mono", "data-seconds": r.seconds.toFixed(2) },
            `${r.seconds.toFixed(2)}초`,
          ),
          h(
            "td",
            {},
            r.speedupVsSlowest === 1
              ? "기준"
              : `${num(r.speedupVsSlowest)}배 빠름 · ${r.savedVsSlowest.toFixed(2)}초 단축`,
          ),
          h("td", {}, evTag(r.class)),
        ),
      ),
    ),
    enoughPicker({
      name: "cmp-cpu",
      options: cmp.rows.map((r) => ({
        value: r.multiplier,
        label: `${mult(r.multiplier)} · ${r.seconds.toFixed(2)}초`,
      })),
      value:
        sv(ctx).choices.cpu?.complexity === st.complexity
          ? sv(ctx).choices.cpu.multiplier
          : null,
      onPick: (m) => (
        (sv(ctx).choices.cpu = {
          complexity: st.complexity,
          multiplier: m,
          compared: ms,
        }),
        save(),
        refresh()
      ),
    }),
  );
  return () => lanes.destroy();
}
