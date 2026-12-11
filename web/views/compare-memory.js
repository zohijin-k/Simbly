import { h, evTag } from "../ui.js";
import { save } from "../store/index.js";
import { createCapacityBars } from "../components/capacity-bars.js";
import { sv, memoryCapacities, enoughPicker, gb } from "./common.js";
import { memoryRows } from "./rows.js";
import { table } from "./compare-table.js";
export function memoryTab(el, ctx, refresh) {
  const { memory, choices } = sv(ctx);
  const ws = memory.workspace;
  const stage = h("div", { class: "svc-stage" });
  const bars = createCapacityBars(stage, { compact: true });
  const { cmp, rows } = memoryRows(ctx, ws, memoryCapacities(ctx));
  bars.update(rows);
  el.append(
    h(
      "p",
      { class: "lede" },
      `같은 작업 조합: ${cmp.items.map((x) => x.label).join(", ")} · 필요한 메모리 ${gb(cmp.totalGb)}`,
    ),
    stage,
    table(
      "memory",
      ["용량", "수용", "남은 용량", "부족한 양", "근거"],
      cmp.rows.map((r) =>
        h(
          "tr",
          { "data-cap": String(r.capacityGb) },
          h("th", { scope: "row" }, `${r.capacityGb}GB`),
          h("td", {}, r.fits ? "들어감" : "부족"),
          h("td", { class: "mono" }, gb(r.remainingGb.value)),
          h("td", { class: "mono" }, gb(r.overGb.value)),
          h(
            "td",
            {},
            evTag("Illustrative"),
            r.fits ? null : [" ", evTag("Unknown", "부족 시 속도 영향")],
          ),
        ),
      ),
    ),
    h(
      "div",
      { class: "actions" },
      h("a", { class: "btn", href: "#/studio/memory" }, "프로그램 구성 바꾸기"),
    ),
    enoughPicker({
      name: "cmp-memory",
      options: cmp.rows.map((r) => ({
        value: r.capacityGb,
        label: `${r.capacityGb}GB`,
      })),
      value: choices.memory?.capacityGb ?? null,
      onPick: (cap) => {
        memory.focusCap = cap;
        if (ws.open.length) {
          choices.memory = {
            capacityGb: cap,
            workspace: structuredClone(ws),
          };
        }
        save();
        refresh();
      },
    }),
  );
  return () => {};
}
