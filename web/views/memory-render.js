import { workWindowContent } from "../components/work-window.js";
import { closeProgram, demandOf } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { segLegend } from "../components/capacity-bars.js";
import { sv, gb } from "./common.js";
import { memoryRows } from "./rows.js";
import { taskIcon } from "./task-nav.js";
import { memoryPresetSelection } from "../components/memory-presets.js";
import { NAMES, PRESSURE, pressureOf, signature } from "./memory-model.js";
export function createMemoryRenderer({
  ctx, ws, capacities, bars, legend, windowNodes, workDesktop, emptyScene, capacityMeter,
  capacityFill, total, count, live, selectedCount, buttons, presetButtons, dataControls,
  demandInputs, settingsTotal, demandList, otherDemandList, noCurrentDemands, otherDemands,
  capacityButtons, barSource, verdictCapacity, verdictBalance, verdict, pressureSteps,
  capacityCaption, memoryStep, saved, set, bringToFront, simulateLoad, state,
}) {
  function draw() {
    const { capacity } = state;
    const choice = sv(ctx).choices.memory;
    const base = memoryRows(ctx, ws(), capacities, choice?.capacityGb);
    const { cmp, segments } = base;
    state.pressure = pressureOf(cmp.totalGb, capacity);
    // Capacity cards speak in pressure terms: room left, a tight fit, or how much is missing.
    const rows = base.rows.map((row) => {
      const r = cmp.rows.find((x) => x.capacityGb === row.capacity);
      const level = pressureOf(cmp.totalGb, row.capacity);
      return {
        ...row,
        pressure: level,
        status: r.fits
          ? `${gb(r.remainingGb.value)} ${level === "tight" ? "남음" : "여유"}`
          : `${gb(r.overGb.value)} 부족`,
      };
    });
    const currentDemands = new Map(cmp.items.map((item) => [item.id, item]));
    bars.update(rows);
    legend.replaceChildren(segLegend(segments));
    for (const [id, node] of windowNodes)
      if (!ws().open.includes(id)) {
        node.remove();
        windowNodes.delete(id);
      }
    for (const id of ws().open) {
      if (windowNodes.has(id)) continue;
      const node = h(
        "div",
        {
          class: `workspace-window workspace-${id}`,
          id: `workspace-panel-${id}`,
          role: "group",
          "aria-label": NAMES[id] ?? id,
          onpointerdown: () => bringToFront(id),
          onfocusin: () => bringToFront(id),
        },
        h(
          "div",
          { class: "workspace-window-bar" },
          h(
            "button",
            {
              type: "button",
              class: "workspace-raise",
              "aria-label": `${NAMES[id] ?? id} 앞으로`,
              onclick: () => bringToFront(id),
              onkeydown: (event) => {
                const ids = ws().open,
                  index = ids.indexOf(id);
                const next =
                  event.key === "ArrowRight"
                    ? ids[(index + 1) % ids.length]
                    : event.key === "ArrowLeft"
                      ? ids[(index + ids.length - 1) % ids.length]
                      : event.key === "Home"
                        ? ids[0]
                        : event.key === "End"
                          ? ids.at(-1)
                          : null;
                if (next) {
                  event.preventDefault();
                  bringToFront(next);
                  windowNodes
                    .get(next)
                    ?.querySelector(".workspace-raise")
                    .focus({ preventScroll: true });
                }
              },
            },
            taskIcon(id),
            h("span", {}, NAMES[id] ?? id),
          ),
          h(
            "button",
            {
              type: "button",
              class: "workspace-close",
              "aria-label": `${NAMES[id] ?? id} 닫기`,
              onclick: () => {
                set(closeProgram(ctx.svc, ws(), id));
                buttons.get(id)?.button.focus();
              },
            },
            "×",
          ),
        ),
        workWindowContent(id),
        h(
          "div",
          { class: "memory-reload", "aria-hidden": "true" },
          h("span", { class: "memory-reload-spinner" }),
          h("span", { class: "memory-reload-text" }, "다시 불러오는 중…"),
          h("small", {}, "가상 예시"),
        ),
      );
      windowNodes.set(id, node);
      workDesktop.append(node);
      simulateLoad(id, "open");
    }
    state.windowOrder = state.windowOrder.filter((id) => ws().open.includes(id));
    for (const id of ws().open)
      if (!state.windowOrder.includes(id)) state.windowOrder.push(id);
    if (!ws().open.includes(state.activeProgram))
      state.activeProgram = state.windowOrder.at(-1) ?? null;
    if (state.activeProgram) bringToFront(state.activeProgram);
    emptyScene.hidden = ws().open.length > 0;
    capacityMeter.setAttribute("aria-valuemax", String(capacity));
    capacityMeter.setAttribute(
      "aria-valuenow",
      String(Math.min(capacity, cmp.totalGb)),
    );
    capacityFill.style.width = `${Math.min(100, (cmp.totalGb / capacity) * 100)}%`;
    total.textContent = `${+cmp.totalGb.toFixed(1)} GB`;
    count.textContent = `${ws().open.length}개 프로그램${ws().data.length ? ` · 작업 파일 ${ws().data.length}개` : ""}`;
    const empty = ws().open.length === 0;
    live.dataset.empty = String(empty);
    selectedCount.textContent = `${ws().open.length}개 선택`;
    for (const [id, { button, usage }] of buttons) {
      const on = ws().open.includes(id);
      button.setAttribute("aria-pressed", String(on));
      usage.textContent = `${gb(demandOf(ctx.svc, id, ws().overrides))}`;
    }
    const { ids: activePresets } = memoryPresetSelection(ws());
    for (const [id, button] of presetButtons)
      button.setAttribute("aria-pressed", String(activePresets.includes(id)));
    for (const [id, { amount, minus }] of dataControls) {
      const n = currentDemands.get(id)?.count ?? 0;
      amount.textContent = String(n);
      minus.disabled = n === 0;
    }
    const totalText = `합계 ${gb(cmp.totalGb)}`;
    if (settingsTotal.textContent !== totalText)
      settingsTotal.textContent = totalText;
    const currentRows = [];
    const otherRows = [];
    for (const [id, { input, row, subtotal }] of demandInputs) {
      const demand = currentDemands.get(id);
      const value = String(demandOf(ctx.svc, id, ws().overrides));
      if (input.defaultValue !== value) {
        input.defaultValue = value;
        input.value = value;
      }
      subtotal.hidden = !demand?.count;
      if (demand?.count)
        subtotal.textContent = `${demand.count}묶음 · ${gb(demand.gb)} 반영`;
      (demand ? currentRows : otherRows).push(row);
    }
    for (const [list, nextRows] of [
      [demandList, currentRows],
      [otherDemandList, otherRows],
    ]) {
      if (
        list.children.length !== nextRows.length ||
        nextRows.some((row, index) => row !== list.children[index])
      )
        list.replaceChildren(...nextRows);
    }
    noCurrentDemands.hidden = currentRows.length > 0;
    otherDemands.hidden = otherRows.length === 0;
    for (const [cap, { input, visual, label, status, viewing }] of capacityButtons) {
      const on = cap === choice?.capacityGb;
      input.checked = on;
      label.classList.toggle("on", on);
      // The capacity on show is marked apart from the saved one, and read after the card's status.
      const shown = cap === capacity;
      viewing.hidden = !shown;
      label.dataset.viewing = String(shown);
      input.setAttribute("aria-describedby", shown ? `${status.id} ${viewing.id}` : status.id);
      label.dataset.status = rows.find(
        (row) => row.capacity === cap,
      ).statusKind;
      label.dataset.pressure = rows.find((row) => row.capacity === cap).pressure;
      const bar = barSource.querySelector(`[data-cap="${cap}"]`);
      status.textContent = rows.find((row) => row.capacity === cap).status;
      if (bar) {
        bar.setAttribute("role", "presentation");
        visual.replaceChildren(bar);
      }
    }
    const row = cmp.rows.find((r) => r.capacityGb === capacity);
    const balance = row.fits
      ? `${gb(row.remainingGb.value)} ${state.pressure === "tight" ? "남음" : "여유"}`
      : `${gb(row.overGb.value)} 부족`;
    verdictCapacity.textContent = `${capacity}GB 기준`;
    verdictBalance.textContent = empty ? "" : balance;
    verdict.dataset.status = row.fits ? "fits" : "over";
    verdict.dataset.pressure = state.pressure;
    live.dataset.status = row.fits ? "fits" : "over";
    live.dataset.pressure = empty ? "fine" : state.pressure;
    capacityMeter.setAttribute(
      "aria-valuetext",
      `${capacity}GB 중 ${gb(cmp.totalGb)} 사용 · 메모리 압박 ${PRESSURE[state.pressure].label} (가상 기준)`,
    );
    for (const step of pressureSteps.children) {
      const on = !empty && step.dataset.level === state.pressure;
      if (on) step.setAttribute("aria-current", "true");
      else step.removeAttribute("aria-current");
    }
    const caption = empty
      ? "가상 예시 · 앱을 열면 메모리 압박이 표시됩니다."
      : PRESSURE[state.pressure].caption;
    if (capacityCaption.textContent !== caption)
      capacityCaption.textContent = caption;
    const isSaved =
      choice &&
      signature(choice.workspace) === signature(ws());
    const stepKey = `${Boolean(isSaved)}/${empty}`;
    if (memoryStep.dataset.key !== stepKey) {
      memoryStep.dataset.key = stepKey;
      memoryStep.update(isSaved);
    }
    saved.textContent = "";
  }
  return { draw };
}
