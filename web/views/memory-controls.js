import { openProgram, closeProgram, addData, removeData, setDemand, demandOf } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { journeyStep } from "./common.js";
import { taskIcon } from "./task-nav.js";
import { PRESETS, toggleMemoryPreset } from "../components/memory-presets.js";
import { FILE_NAMES, NAMES } from "./memory-model.js";
export function createMemoryControls({
  ctx, cfg, capacities, ws, set, presetButtons, buttons, dataControls, demandInputs,
  capacityButtons, chooseCapacity, comparison, inputSide, selectedCount, clearWorkspace, live,
  total, count, legend, workDesktop,
}) {
  const memoryStep = journeyStep(ctx, "memory");
  const presets = h("div", {
    class: "s-memory__presets memory-presets",
    role: "group",
    "aria-labelledby": "memory-preset-title",
  });
  for (const [id, preset] of Object.entries(PRESETS)) {
    const preview = h(
      "span",
      { class: "s-memory__preset-preview", id: `memory-preset-preview-${id}` },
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
    class: "s-memory__apps",
    role: "group",
    "aria-label": "함께 사용할 프로그램",
  });
  for (const program of cfg.programs) {
    const name = NAMES[program.id] ?? program.label;
    const usage = h("span", { class: "s-memory__app-detail" });
    const button = h(
      "button",
      {
        type: "button",
        class: "s-memory__app memory-app",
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
      h("span", { class: "s-memory__app-icon" }, taskIcon(program.id)),
      h(
        "span",
        { class: "s-memory__app-name" },
        program.id === "browser" ? "브라우저" : name,
      ),
      usage,
    );
    buttons.set(program.id, { button, usage });
    apps.append(button);
  }
  const files = h("div", { class: "s-memory__files" });
  for (const data of cfg.data) {
    const amount = h("span", {
      class: "s-memory__file-count",
      "aria-live": "polite",
    });
    const minus = h(
      "button",
      {
        class: "s-memory__step",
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
        class: "s-memory__step",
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
        { class: "s-memory__file", "data-data": data.id },
        h("span", {}, FILE_NAMES[data.id] ?? data.label),
        h("span", { class: "s-memory__file-actions" }, minus, amount, plus),
      ),
    );
    dataControls.set(data.id, { amount, minus });
  }
  const demandList = h("div", { class: "s-memory__demands" });
  const otherDemandList = h("div", { class: "s-memory__demands" });
  const otherDemands = h(
    "details",
    { class: "s-memory__other-demands" },
    h("summary", {}, "다른 앱·파일의 예시 사용량"),
    otherDemandList,
  );
  const settingsTotal = h("strong", { role: "status" });
  const noCurrentDemands = h(
    "p",
    { class: "c-text--small c-text--muted muted" },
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
      class: "s-memory__demand-subtotal",
      hidden: true,
    });
    const row = h(
      "label",
      { class: "s-memory__demand-row" },
      h(
        "span",
        {},
        NAMES[item.id] ?? FILE_NAMES[item.id] ?? item.label,
        subtotal,
      ),
      h("span", { class: "s-memory__demand-value memory-demand-value" }, input, h("span", {}, "GB")),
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
      onclick: () => chooseCapacity(cap),
    });
    const visual = h("span", {
      class: "s-memory__capacity-visual",
      "aria-hidden": "true",
    });
    const status = h("span", { class: "c-sr-only", id: `capacity-status-${cap}` });
    const label = h(
      "label",
      { class: "s-memory__capacity-option" },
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
      { class: "s-memory__section-head" },
      h(
        "div",
        { class: "s-memory__section-title" },
        h("h2", {}, "함께 쓸 앱"),
        selectedCount,
      ),
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--text text",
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
      { class: "s-memory__live-head" },
      h("h2", {}, "메모리 사용량"),
      h("span", { class: "s-memory__example" }, "가상 예시"),
    ),
    total,
    count,
    h("p", { class: "s-memory__system-note" }, `운영체제 ${cfg.systemGb}GB 포함`),
    comparison,
    h(
      "details",
      { class: "s-memory__breakdown" },
      h("summary", {}, "사용량 구성 보기"),
      legend,
    ),
    h(
      "p",
      { class: "s-memory__scope" },
      "가상 사용량으로 용량만 비교합니다. 실제 앱의 사용량과 실행 속도는 다를 수 있습니다.",
    ),
  );
  const emptyScene = h(
    "div",
    { class: "c-workspace__empty c-novice-empty" },
    h("p", {}, "앱을 열면 여기에 작업 창이 쌓입니다."),
    h(
      "button",
      {
        type: "button",
        class: "c-button",
        onclick: () => {
          set(openProgram(ws(), "browser"));
          workDesktop.querySelector(".c-workspace__raise")?.focus({ preventScroll: true });
        },
      },
      "브라우저 열어보기",
    ),
  );
  workDesktop.append(emptyScene);
  return { memoryStep, presets, apps, files, demandList, otherDemandList, otherDemands, settingsTotal, noCurrentDemands, emptyScene };
}
