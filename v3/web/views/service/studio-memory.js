import { experienceHeading } from "./experience-heading.js";
import { specGuide } from "../../components/service/spec-guide.js";
import { arrangeWindowStack } from "../../components/service/window-stack.js";
import { workWindowContent } from "../../components/service/work-window.js";
import {
  openProgram,
  closeProgram,
  addData,
  removeData,
  setDemand,
  demandOf,
  emptyWorkspace,
} from "../../../engine/experience.mjs";
import { h, toast } from "../../ui.js";
import { save } from "../../store.js";
import {
  createCapacityBars,
  segLegend,
} from "../../components/service/capacity-bars.js";
import { sv, evidenceList, gb, memoryCapacities, journeyStep } from "./common.js";
import { memoryRows } from "./rows.js";
import { taskIcon } from "./task-nav.js";
import {
  PRESETS,
  memoryPresetSelection,
  toggleMemoryPreset,
} from "../../components/service/memory-presets.js";
const FILE_NAMES = {
  tabs10: "브라우저 탭 10개",
  photos50: "고해상도 사진 50장",
  clip4k: "4K 영상 10분",
  bigproject: "대형 프로젝트",
};
export const NAMES = {
  browser: "웹 브라우저",
  messenger: "메신저",
  docs: "문서 작업",
  music: "음악",
  photo: "사진 편집",
  code: "코딩 도구",
  video: "영상 편집",
  game: "게임",
  vm: "가상 머신",
};
// Memory pressure, a virtual illustration: the share of the chosen capacity the example usage takes.
// When memory runs short a computer compresses memory and moves some of it to storage (swap); the
// pauses below only show that effect. They are not a measurement or prediction of any real delay.
export const PRESSURE = {
  fine: {
    label: "여유",
    delayMs: 0,
    caption: "가상 예시 · 여유가 있으면 뒤 창도 바로 앞으로 옵니다.",
  },
  tight: {
    label: "빠듯함",
    delayMs: 450,
    caption:
      "가상 예시 · 압축이 시작돼 창을 바꿀 때 잠깐 멈출 수 있습니다. 뒤 창을 눌러 보세요.",
  },
  short: {
    label: "부족",
    delayMs: 1100,
    caption:
      "가상 예시 · 일부를 저장 장치로 옮겨(스왑) 다시 불러옵니다. 뒤 창을 눌러 보세요.",
  },
};
export const pressureOf = (totalGb, capacityGb) => {
  const share = totalGb / capacityGb;
  return share > 1 ? "short" : share > 0.8 ? "tight" : "fine";
};
function signature(ws) {
  const { ids, addedOpen, addedData } = memoryPresetSelection(ws);
  return JSON.stringify({
    open: [...ws.open].sort(),
    data: [...ws.data].sort(),
    overrides: Object.entries(ws.overrides ?? {}).sort(([a], [b]) =>
      a.localeCompare(b),
    ),
    presetIds: ids.sort(),
    addedOpen: addedOpen.sort(),
    addedData: addedData.sort(),
  });
}
export function memoryStudio(page, ctx) {
  const st = sv(ctx).memory,
    cfg = ctx.svc.memory;
  const capacities = memoryCapacities(ctx);
  let capacity = capacities.includes(st.focusCap)
    ? st.focusCap
    : (sv(ctx).choices.memory?.capacityGb ?? capacities[0]);
  if (!capacities.includes(capacity)) capacity = capacities[0];
  const inputSide = h("section", {
    class: "memory-input",
    tabindex: -1,
    "aria-label": "내 작업 구성",
  });
  const live = h("section", {
    class: "memory-live",
    tabindex: -1,
    id: "memory-result",
    "aria-label": "작업 조합과 용량 비교",
    "data-stage": "memory",
  });
  const workDesktop = h("div", {
    class: "workspace-desktop",
    "aria-label": "열어 둔 작업",
  });
  const capacityMeter = h("div", {
    class: "workspace-meter",
    role: "meter",
    "aria-label": "선택한 메모리 사용량",
    "aria-valuemin": 0,
  });
  const capacityFill = h("span");
  capacityMeter.append(capacityFill);
  const capacityCaption = h(
    "p",
    { class: "workspace-caption" },
    PRESSURE.fine.caption,
  );
  const pressureSteps = h(
    "ol",
    { class: "memory-pressure-steps", "aria-label": "메모리 압박 (가상 기준)" },
    Object.entries(PRESSURE).map(([level, p]) =>
      h("li", { "data-level": level }, p.label),
    ),
  );
  const pressureRow = h(
    "div",
    { class: "memory-pressure" },
    h("span", { class: "memory-pressure-title" }, "메모리 압박"),
    pressureSteps,
  );
  // One polite announcement for the virtual pause, so screen readers hear it once.
  const loadStatus = h("p", { class: "sr", role: "status" });
  let pressure = "fine";
  let ready = false;
  const loadTimers = new Map();
  function simulateLoad(id, kind) {
    const delay = PRESSURE[pressure].delayMs;
    const node = windowNodes.get(id);
    if (!ready || !delay || !node) return;
    const text = kind === "open" ? "여는 중" : "다시 불러오는 중";
    const bar = node.querySelector(".workspace-window-bar");
    node.style.setProperty("--memory-reload-top", `${bar.offsetHeight}px`);
    node.dataset.loading = kind;
    node.dataset.pressure = pressure;
    node.querySelector(".memory-reload-text").textContent = `${text}…`;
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
  const total = h("strong", { class: "memory-number", "data-total": "" });
  const count = h("span", { class: "memory-open-count" });
  const selectedCount = h("span", { class: "memory-selected-count" });
  const comparison = h("div", {
    class: "memory-bars",
    role: "radiogroup",
    "aria-label": "저장할 메모리 용량",
  });
  const barSource = h("div");
  const bars = createCapacityBars(barSource, {
    ariaLabel: `${capacities.join("·")}GB 용량별 같은 작업 조합`,
  });
  const legend = h("div", { class: "memory-legend" });
  const verdictCapacity = h("span");
  const verdictBalance = h("strong", { class: "memory-balance" });
  const verdict = h(
    "p",
    { class: "memory-verdict", "aria-live": "polite" },
    verdictCapacity,
    verdictBalance,
  );
  const saved = h("p", { class: "memory-save-state", role: "status" });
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
  const memoryStep = journeyStep(ctx, "memory");
  const presets = h("div", {
    class: "memory-presets",
    role: "group",
    "aria-labelledby": "memory-preset-title",
  });
  for (const [id, preset] of Object.entries(PRESETS)) {
    const preview = h(
      "span",
      { class: "memory-preset-preview", id: `memory-preset-preview-${id}` },
      [`앱 ${preset.open.length}개`, ...preset.data.map((file) => FILE_NAMES[file])].join(" · "),
    );
    const button = h(
      "button",
      {
        type: "button",
        "data-preset": id,
        "aria-pressed": "false",
        "aria-label": preset.label,
        "aria-describedby": preview.id,
        onclick: () => set(toggleMemoryPreset(ctx.svc, ws(), id)),
      },
      h("strong", {}, preset.label),
      preview,
    );
    presetButtons.set(id, button);
    presets.append(button);
  }
  const apps = h("div", {
    class: "memory-apps",
    role: "group",
    "aria-label": "함께 사용할 프로그램",
  });
  for (const program of cfg.programs) {
    const name = NAMES[program.id] ?? program.label;
    const usage = h("span", { class: "memory-app-detail" });
    const button = h(
      "button",
      {
        type: "button",
        class: "memory-app",
        "data-program": program.id,
        "aria-pressed": "false",
        "aria-label": `${name} 열기·닫기`,
        onclick: () =>
          set(
            ws().open.includes(program.id)
              ? closeProgram(ctx.svc, ws(), program.id)
              : openProgram(ws(), program.id),
          ),
      },
      h("span", { class: "memory-app-icon" }, taskIcon(program.id)),
      h(
        "span",
        { class: "memory-app-name" },
        program.id === "browser" ? "브라우저" : name,
      ),
      usage,
    );
    buttons.set(program.id, { button, usage });
    apps.append(button);
  }
  const files = h("div", { class: "memory-files" });
  for (const data of cfg.data) {
    const amount = h("span", {
      class: "memory-file-count",
      "aria-live": "polite",
    });
    const minus = h(
      "button",
      {
        class: "memory-step",
        type: "button",
        "data-action": "remove-data",
        "aria-label": `${data.label} 하나 빼기`,
        onclick: () => set(removeData(ws(), data.id)),
      },
      "−",
    );
    const plus = h(
      "button",
      {
        class: "memory-step",
        type: "button",
        "data-action": "add-data",
        "aria-label": `${data.label} 추가`,
        onclick: () => set(addData(ctx.svc, ws(), data.id)),
      },
      "+",
    );
    files.append(
      h(
        "div",
        { class: "memory-file", "data-data": data.id },
        h("span", {}, FILE_NAMES[data.id] ?? data.label),
        h("span", { class: "memory-file-actions" }, minus, amount, plus),
      ),
    );
    dataControls.set(data.id, { amount, minus });
  }
  const demandList = h("div", { class: "memory-demands" });
  const otherDemandList = h("div", { class: "memory-demands" });
  const otherDemands = h(
    "details",
    { class: "memory-other-demands" },
    h("summary", {}, "다른 앱·파일의 예시 사용량"),
    otherDemandList,
  );
  const settingsTotal = h("strong", { role: "status" });
  const noCurrentDemands = h(
    "p",
    { class: "small muted" },
    "앱을 열거나 파일을 추가하면 여기에 사용량이 표시됩니다.",
  );
  for (const item of [...cfg.programs, ...cfg.data]) {
    const input = h("input", {
      type: "number",
      min: cfg.demandRange[0],
      max: cfg.demandRange[1],
      step: 0.1,
      required: true,
      value: demandOf(ctx.svc, item.id, ws().overrides),
      "data-demand": item.id,
      "aria-label": `${item.label} ${item.program ? "1묶음당 " : ""}예시 사용량 (GB)`,
      onchange: () => {
        if (input.checkValidity())
          set(setDemand(ctx.svc, ws(), item.id, Number(input.value)));
      },
    });
    const subtotal = h("small", {
      class: "memory-demand-subtotal",
      hidden: true,
    });
    const row = h(
      "label",
      { class: "memory-demand-row" },
      h(
        "span",
        {},
        NAMES[item.id] ?? FILE_NAMES[item.id] ?? item.label,
        subtotal,
      ),
      h("span", { class: "memory-demand-value" }, input, h("span", {}, "GB")),
    );
    demandInputs.set(item.id, { input, row, subtotal });
  }
  for (const cap of capacities) {
    const input = h("input", {
      type: "radio",
      name: "memory-capacity",
      "data-capacity": String(cap),
      "aria-label": `${cap}GB`,
      "aria-describedby": `capacity-status-${cap}`,
      // click, not change: picking the capacity already shown also saves it.
      onclick: () => {
        capacity = cap;
        st.focusCap = cap;
        saveChoice();
        save();
        draw();
      },
    });
    const visual = h("span", {
      class: "memory-capacity-visual",
      "aria-hidden": "true",
    });
    const status = h("span", { class: "sr", id: `capacity-status-${cap}` });
    const label = h(
      "label",
      { class: "memory-capacity-option" },
      input,
      status,
      visual,
    );
    capacityButtons.set(cap, { input, visual, label, status });
    comparison.append(label);
  }
  inputSide.append(
    h(
      "div",
      { class: "memory-section-head" },
      h(
        "div",
        { class: "memory-section-title" },
        h("h2", {}, "함께 쓸 앱"),
        selectedCount,
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn text",
          "data-action": "clear",
          onclick: clearWorkspace,
        },
        "선택 해제",
      ),
    ),
    apps,
  );
  live.append(
    h(
      "div",
      { class: "memory-live-head" },
      h("h2", {}, "메모리 사용량"),
      h("span", { class: "memory-example" }, "가상 예시"),
    ),
    total,
    count,
    h("p", { class: "memory-system-note" }, `운영체제 ${cfg.systemGb}GB 포함`),
    comparison,
    h(
      "details",
      { class: "memory-breakdown" },
      h("summary", {}, "사용량 구성 보기"),
      legend,
    ),
    h(
      "p",
      { class: "memory-scope" },
      "가상 사용량으로 용량만 비교합니다. 실제 앱의 사용량과 실행 속도는 다를 수 있습니다.",
    ),
  );
  const emptyScene = h(
    "div",
    { class: "workspace-empty novice-empty" },
    h("p", {}, "앱을 열면 여기에 작업 창이 쌓입니다."),
    h(
      "button",
      {
        type: "button",
        class: "btn",
        onclick: () => {
          set(openProgram(ws(), "browser"));
          workDesktop.querySelector(".workspace-raise")?.focus({ preventScroll: true });
        },
      },
      "브라우저 열어보기",
    ),
  );
  workDesktop.append(emptyScene);
  function draw() {
    const base = memoryRows(ctx, ws(), capacities, capacity);
    const { cmp, segments } = base;
    pressure = pressureOf(cmp.totalGb, capacity);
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
    windowOrder = windowOrder.filter((id) => ws().open.includes(id));
    for (const id of ws().open)
      if (!windowOrder.includes(id)) windowOrder.push(id);
    if (!ws().open.includes(activeProgram))
      activeProgram = windowOrder.at(-1) ?? null;
    if (activeProgram) bringToFront(activeProgram);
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
    for (const [cap, { input, visual, label, status }] of capacityButtons) {
      const on = cap === capacity;
      input.checked = on;
      label.classList.toggle("on", on);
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
      ? `${gb(row.remainingGb.value)} ${pressure === "tight" ? "남음" : "여유"}`
      : `${gb(row.overGb.value)} 부족`;
    verdictCapacity.textContent = `${capacity}GB 기준`;
    verdictBalance.textContent = empty ? "" : balance;
    verdict.dataset.status = row.fits ? "fits" : "over";
    verdict.dataset.pressure = pressure;
    live.dataset.status = row.fits ? "fits" : "over";
    live.dataset.pressure = empty ? "fine" : pressure;
    capacityMeter.setAttribute(
      "aria-valuetext",
      `${capacity}GB 중 ${gb(cmp.totalGb)} 사용 · 메모리 압박 ${PRESSURE[pressure].label} (가상 기준)`,
    );
    for (const step of pressureSteps.children) {
      const on = !empty && step.dataset.level === pressure;
      if (on) step.setAttribute("aria-current", "true");
      else step.removeAttribute("aria-current");
    }
    const caption = empty
      ? "가상 예시 · 앱을 열면 메모리 압박이 표시됩니다."
      : PRESSURE[pressure].caption;
    if (capacityCaption.textContent !== caption)
      capacityCaption.textContent = caption;
    const choice = sv(ctx).choices.memory;
    const isSaved =
      choice &&
      choice.capacityGb === capacity &&
      signature(choice.workspace) === signature(ws());
    const stepKey = `${Boolean(isSaved)}/${empty}`;
    if (memoryStep.dataset.key !== stepKey) {
      memoryStep.dataset.key = stepKey;
      memoryStep.update(isSaved);
    }
    saved.textContent = "";
    window.__simbly = {
      ...(window.__simbly ?? {}),
      memory: () => ({
        workspace: structuredClone(ws()),
        total: cmp.totalGb,
        pressure,
        rows: cmp.rows.map((r) => ({
          cap: r.capacityGb,
          fits: r.fits,
          remaining: r.remainingGb.value,
          over: r.overGb.value,
        })),
      }),
    };
  }
  // Place the working scene before the settings in reading and keyboard order.
  live.prepend(workDesktop);
  live.insertBefore(capacityMeter, comparison);
  live.insertBefore(capacityCaption, comparison);
  const breakdown = live.querySelector(".memory-breakdown");
  breakdown.append(live.querySelector(".memory-system-note"), count);
  live.querySelector(".memory-scope").before(breakdown);

  const appDetails = h("section", {
    class: "memory-program-details",
    "aria-label": "함께 쓸 앱",
  });
  apps.before(appDetails);
  appDetails.append(apps);
  const card = h("div", {
    class: "memory-workbench experience-layout work-card",
  });
  const capacityCard = h(
    "section",
    { class: "memory-capacity-card", "aria-labelledby": "memory-capacity-title" },
    h(
      "h2",
      { class: "memory-capacity-title", id: "memory-capacity-title" },
      "메모리 용량",
    ),
    comparison,
    memoryStep,
  );
  // Like CPU, GPU and storage, the follow-up links sit below the card so every card ends on one line.
  const cardActions = h(
    "div",
    { class: "memory-card-actions" },
    saved,
    h(
      "a",
      { href: "#/compare/memory", "data-action": "to-compare" },
      "상세 비교표",
    ),
  );
  const scope = live.querySelector(".memory-scope");
  const summary = h(
    "div",
    { class: "memory-card-summary" },
    h(
      "div",
      { class: "memory-card-amount" },
      h("span", {}, "예시 사용량"),
      total,
    ),
    verdict,
  );
  const meterBlock = h(
    "div",
    { class: "memory-card-meter" },
    capacityMeter,
    h("div", { class: "memory-pressure-row" }, pressureRow, capacityCaption),
    loadStatus,
  );
  live.replaceChildren(workDesktop, summary, meterBlock);
  const extra = h(
    "details",
    { class: "work-card-info" },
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
  const outerEvidence = page.querySelector(":scope > .explain");
  if (outerEvidence) extra.append(outerEvidence);
  const settingsBody = h(
    "div",
    { class: "memory-settings-body" },
    h(
      "div",
      { class: "memory-preset-group" },
      h("h3", { id: "memory-preset-title" }, "작업 예시로 한 번에 열기"),
      presets,
    ),
    h(
      "section",
      { class: "memory-file-section", "aria-labelledby": "memory-files-title" },
      h("h3", { id: "memory-files-title" }, "작업 파일 추가"),
      files,
      h("p", { class: "small muted" }, "파일을 추가하면 해당 앱도 함께 열립니다."),
    ),
    h(
      "section",
      { class: "memory-advanced", "aria-labelledby": "memory-usage-title" },
      h(
        "div",
        { class: "memory-settings-usage-heading" },
        h("h3", { id: "memory-usage-title" }, "가상 메모리 사용량"),
        settingsTotal,
      ),
      h("p", { class: "small muted" }, `운영체제 ${gb(cfg.systemGb)} 포함`),
      demandList,
      noCurrentDemands,
      otherDemands,
      h(
        "button",
        {
          class: "btn text",
          type: "button",
          "data-action": "reset-demands",
          onclick: () => {
            for (const { input } of demandInputs.values())
              input.value = input.defaultValue;
            set({ ...ws(), overrides: {} });
          },
        },
        "예시 값으로 되돌리기",
      ),
    ),
    extra,
    specGuide("memory"),
  );
  function closeSettings() {
    let next = ws();
    try {
      for (const [id, { input }] of demandInputs) {
        const value = Number(input.value);
        if (!input.checkValidity()) {
          if (otherDemandList.contains(input)) otherDemands.open = true;
          input.reportValidity();
          input.focus({ preventScroll: true });
          return;
        }
        if (value !== demandOf(ctx.svc, id, next.overrides))
          next = setDemand(ctx.svc, next, id, value);
      }
    } catch {
      toast(`${cfg.demandRange[0]}–${cfg.demandRange[1]}GB 사이로 입력하세요.`);
      return;
    }
    if (next !== ws()) set(next);
    settings.close();
  }
  const settings = h(
    "dialog",
    {
      class: "memory-settings-dialog",
      id: "memory-work-settings",
      "aria-labelledby": "memory-settings-title",
    },
    h(
      "header",
      { class: "memory-settings-header" },
      h("h2", { id: "memory-settings-title" }, "작업 · 사용량 설정"),
      h(
        "button",
        { type: "button", class: "btn text", onclick: closeSettings },
        "닫기",
      ),
    ),
    settingsBody,
    h(
      "footer",
      { class: "memory-settings-footer" },
      h(
        "button",
        {
          type: "button",
          class: "btn primary",
          onclick: closeSettings,
        },
        "완료",
      ),
    ),
  );
  const demandShortcut = h(
    "button",
    {
      type: "button",
      class: "memory-demand-shortcut",
      "aria-controls": settings.id,
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      "aria-labelledby": "memory-settings-shortcut-title",
      "aria-describedby": "memory-settings-shortcut-help",
      onclick: () => {
        if (!settings.open) {
          settings.showModal();
          settingsBody.scrollTop = 0;
          demandShortcut.setAttribute("aria-expanded", "true");
          presets.querySelector("button")?.focus({ preventScroll: true });
        }
      },
    },
    h(
      "span",
      { class: "memory-settings-shortcut-copy" },
      h("strong", { id: "memory-settings-shortcut-title" }, "작업 · 사용량 설정"),
      h(
        "span",
        { id: "memory-settings-shortcut-help" },
        "작업 예시 · 파일 추가 · 사용량 조정",
      ),
    ),
    h("span", { class: "memory-settings-shortcut-arrow", "aria-hidden": "true" }),
  );
  appDetails.before(demandShortcut);
  settings.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeSettings();
  });
  settings.addEventListener("close", () => {
    demandShortcut.setAttribute("aria-expanded", "false");
    demandShortcut.focus({ preventScroll: true });
  });
  page.append(settings);
  draw();
  ready = true;
  return () => {
    for (const timer of loadTimers.values()) clearTimeout(timer);
    if (settings.open) settings.close();
    if (window.__simbly) delete window.__simbly.memory;
  };
}
