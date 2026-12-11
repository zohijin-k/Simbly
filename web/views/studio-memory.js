import { NAMES, PRESSURE } from "./memory-model.js";
export { NAMES, pressureOf } from "./memory-model.js";
import { createMemoryControls } from "./memory-controls.js";
import { createMemoryRenderer } from "./memory-render.js";
import { createMemorySettings } from "./memory-settings.js";
import { experienceHeading } from "./experience-heading.js";
import { arrangeWindowStack } from "../components/window-stack.js";
import { emptyWorkspace } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { save } from "../store/index.js";
import { createCapacityBars } from "../components/capacity-bars.js";
import { sv, evidenceList, memoryCapacities } from "./common.js";
import { memoryPresetSelection } from "../components/memory-presets.js";
/** @param {HTMLElement} page @param {import("../../engine/service/types.d.ts").ServiceContext} ctx */
export function memoryStudio(page, ctx) {
  const st = sv(ctx).memory,
    cfg = ctx.svc.memory;
  const capacities = memoryCapacities(ctx);
  let capacity = capacities.includes(st.focusCap)
    ? st.focusCap
    : (sv(ctx).choices.memory?.capacityGb ?? capacities[0]);
  if (!capacities.includes(capacity)) capacity = capacities[0];
  const inputSide = h("section", {
    class: "s-memory__input",
    tabindex: -1,
    "aria-label": "내 작업 구성",
  });
  const live = h("section", {
    class: "s-memory__live",
    tabindex: -1,
    id: "memory-result",
    "aria-label": "작업 조합과 용량 비교",
    "data-stage": "memory",
  });
  const workDesktop = h("div", {
    class: "c-workspace__desktop",
    "aria-label": "열어 둔 작업",
  });
  const capacityMeter = h("div", {
    class: "c-workspace__meter",
    role: "meter",
    "aria-label": "선택한 메모리 사용량",
    "aria-valuemin": 0,
  });
  const capacityFill = h("span");
  capacityMeter.append(capacityFill);
  const capacityCaption = h(
    "p",
    { class: "c-workspace__caption" },
    PRESSURE.fine.caption,
  );
  const pressureSteps = h(
    "ol",
    { class: "s-memory__pressure-steps", "aria-label": "메모리 압박 (가상 기준)" },
    Object.entries(PRESSURE).map(([level, p]) =>
      h("li", { "data-level": level }, p.label),
    ),
  );
  const pressureRow = h(
    "div",
    { class: "s-memory__pressure" },
    h("span", { class: "s-memory__pressure-title" }, "메모리 압박"),
    pressureSteps,
  );
  // One polite announcement for the virtual pause, so screen readers hear it once.
  const loadStatus = h("p", { class: "c-sr-only", role: "status" });
  let pressure = "fine";
  let ready = false;
  const loadTimers = new Map();
  function simulateLoad(id, kind) {
    const delay = PRESSURE[pressure].delayMs;
    const node = windowNodes.get(id);
    if (!ready || !delay || !node) return;
    const text = kind === "open" ? "여는 중" : "다시 불러오는 중";
    const bar = node.querySelector(".c-workspace__window-bar");
    node.style.setProperty("--memory-reload-top", `${bar.offsetHeight}px`);
    node.dataset.loading = kind;
    node.dataset.pressure = pressure;
    node.querySelector(".s-memory__reload-text").textContent = `${text}…`;
    loadStatus.textContent = `${NAMES[id] ?? id} ${text} (가상 예시)`;
    clearTimeout(loadTimers.get(id));
    loadTimers.set(
      id,
      setTimeout(() => {
        delete node.dataset.loading;
        loadTimers.delete(id);
      }, delay),
    );
  }
  const total = h("strong", { class: "c-usage__total memory-number", "data-total": "" });
  const count = h("span", { class: "s-memory__open-count" });
  const selectedCount = h("span", { class: "s-memory__selected-count" });
  const comparison = h("div", {
    class: "s-memory__bars",
    role: "radiogroup",
    "aria-label": "저장할 메모리 용량",
  });
  const barSource = h("div");
  const bars = createCapacityBars(barSource, {
    ariaLabel: `${capacities.join("·")}GB 용량별 같은 작업 조합`,
  });
  const legend = h("div", { class: "s-memory__legend" });
  const verdictCapacity = h("span");
  const verdictBalance = h("strong", { class: "s-memory__balance" });
  const verdict = h(
    "p",
    { class: "s-memory__verdict", "aria-live": "polite" },
    verdictCapacity,
    verdictBalance,
  );
  const saved = h("p", { class: "s-memory__save-state", role: "status" });
  const windowNodes = new Map();
  let activeProgram = st.workspace.open.at(-1) ?? null;
  let windowOrder = [...st.workspace.open];
  function arrangeWindows() {
    arrangeWindowStack(windowNodes, windowOrder, activeProgram);
  }
  function bringToFront(id) {
    if (!ws().open.includes(id)) return;
    if (activeProgram !== id) simulateLoad(id, "raise");
    activeProgram = id;
    windowOrder = [...windowOrder.filter((key) => key !== id), id];
    arrangeWindows();
  }
  const buttons = new Map(),
    presetButtons = new Map(),
    dataControls = new Map(),
    demandInputs = new Map(),
    capacityButtons = new Map();
  const ws = () => st.workspace;
  const set = (next) => {
    const current = ws();
    const added = next.open.filter((id) => !current.open.includes(id));
    if (added.length) activeProgram = added.at(-1);
    if (!next.open.includes(activeProgram))
      activeProgram =
        windowOrder.filter((id) => next.open.includes(id)).at(-1) ??
        next.open.at(-1) ??
        null;
    const updated = {
      ...next,
      presetSelection: next.presetSelection ?? memoryPresetSelection(current),
    };
    updated.presetSelection = memoryPresetSelection(updated);
    st.workspace = updated;
    // Once a capacity has been picked, the saved criterion follows the apps as they change.
    if (sv(ctx).choices.memory) saveChoice();
    save();
    draw();
  };
  const clearWorkspace = () =>
    set({ ...emptyWorkspace(), overrides: ws().overrides });
  // Like CPU, GPU and storage, picking a capacity saves it; the line below shows the next step.
  function saveChoice() {
    if (!ws().open.length) return false;
    sv(ctx).choices.memory = {
      capacityGb: capacity,
      workspace: structuredClone(ws()),
    };
    return true;
  }
  function chooseCapacity(cap) {
    capacity = cap;
    st.focusCap = cap;
    saveChoice();
    save();
    draw();
  }
  const { memoryStep, presets, apps, files, demandList, otherDemandList, otherDemands,
    settingsTotal, noCurrentDemands, emptyScene } = createMemoryControls({
    ctx, cfg, capacities, ws, set, presetButtons, buttons, dataControls, demandInputs,
    capacityButtons, chooseCapacity, comparison, inputSide, selectedCount, clearWorkspace,
    live, total, count, legend, workDesktop,
  });
  const { draw } = createMemoryRenderer({
    ctx, ws, capacities, bars, legend, windowNodes, workDesktop, emptyScene, capacityMeter,
    capacityFill, total, count, live, selectedCount, buttons, presetButtons, dataControls,
    demandInputs, settingsTotal, demandList, otherDemandList, noCurrentDemands, otherDemands,
    capacityButtons, barSource, verdictCapacity, verdictBalance, verdict, pressureSteps,
    capacityCaption, memoryStep, saved, set, bringToFront, simulateLoad,
    state: {
      get capacity() { return capacity; },
      get pressure() { return pressure; },
      set pressure(value) { pressure = value; },
      get windowOrder() { return windowOrder; },
      set windowOrder(value) { windowOrder = value; },
      get activeProgram() { return activeProgram; },
      set activeProgram(value) { activeProgram = value; },
    },
  });
  // Place the working scene before the settings in reading and keyboard order.
  live.prepend(workDesktop);
  live.insertBefore(capacityMeter, comparison);
  live.insertBefore(capacityCaption, comparison);
  const breakdown = live.querySelector(".s-memory__breakdown");
  breakdown.append(live.querySelector(".s-memory__system-note"), count);
  live.querySelector(".s-memory__scope").before(breakdown);

  const appDetails = h("section", {
    class: "s-memory__program-details",
    "aria-label": "함께 쓸 앱",
  });
  apps.before(appDetails);
  appDetails.append(apps);
  const card = h("div", {
    class: "s-memory__workbench l-experience-layout l-work-card",
  });
  const capacityCard = h(
    "section",
    { class: "s-memory__capacity-card", "aria-labelledby": "memory-capacity-title" },
    h(
      "h2",
      { class: "s-memory__capacity-title", id: "memory-capacity-title" },
      "메모리 용량",
    ),
    comparison,
    memoryStep,
  );
  // Like CPU, GPU and storage, the follow-up links sit below the card so every card ends on one line.
  const cardActions = h(
    "div",
    { class: "s-memory__card-actions" },
    saved,
    h(
      "a",
      { href: "#/compare/memory", "data-action": "to-compare" },
      "상세 비교표",
    ),
  );
  const scope = live.querySelector(".s-memory__scope");
  const summary = h(
    "div",
    { class: "c-usage__summary" },
    h(
      "div",
      { class: "c-usage__amount" },
      h("span", {}, "예시 사용량"),
      total,
    ),
    verdict,
  );
  const meterBlock = h(
    "div",
    { class: "s-memory__card-meter" },
    capacityMeter,
    h("div", { class: "s-memory__pressure-row" }, pressureRow, capacityCaption),
    loadStatus,
  );
  live.replaceChildren(workDesktop, summary, meterBlock);
  const extra = h(
    "details",
    { class: "l-work-card-info" },
    h("summary", {}, "사용량과 계산 기준"),
    breakdown,
    scope,
  );
  inputSide.append(capacityCard);
  card.append(live, inputSide, cardActions);
  page.append(
    experienceHeading("memory"),
    card,
    evidenceList(ctx, cfg.evidence, [
      "메모리가 부족하면 실제 컴퓨터는 메모리를 압축하거나 일부를 저장 장치로 옮깁니다(스왑). 체험의 ‘다시 불러오는 중’ 표시는 이 현상을 보여 주는 가상 예시일 뿐, 그때의 지연이나 앱 실행 속도를 예측하지 않습니다. 메모리 압박 단계(여유·빠듯함·부족)도 사용량이 용량에서 차지하는 비율로 나눈 가상 기준입니다.",
    ]),
  );
  const outerEvidence = page.querySelector(":scope > .c-explain");
  if (outerEvidence) extra.append(outerEvidence);
  const { settings } = createMemorySettings({
    presets, files, settingsTotal, cfg, demandList, noCurrentDemands, otherDemands,
    otherDemandList, demandInputs, ws, set, extra, ctx, appDetails, page,
  });
  draw();
  ready = true;
  return () => {
    for (const timer of loadTimers.values()) clearTimeout(timer);
    if (settings.open) settings.close();
  };
}
