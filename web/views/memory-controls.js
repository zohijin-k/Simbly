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
      onclick: () => chooseCapacity(cap),
    });
    const visual = h("span", {
      class: "memory-capacity-visual",
      "aria-hidden": "true",
    });
    const status = h("span", { class: "sr", id: `capacity-status-${cap}` });
    // '보는 중' marks the capacity on show. The saved criterion stays the checked radio.
    const viewing = h("span", { class: "viewing-mark", id: `capacity-viewing-${cap}`, hidden: true }, "보는 중");
    const label = h(
      "label",
      { class: "memory-capacity-option" },
      input,
      status,
      visual,
      viewing,
    );
    capacityButtons.set(cap, { input, visual, label, status, viewing });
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
  return { memoryStep, presets, apps, files, demandList, otherDemandList, otherDemands, settingsTotal, noCurrentDemands, emptyScene };
}
