import { h } from "../ui.js";
import {
  preferences,
  configurationDemand,
  FILE_CATEGORIES,
} from "../../engine/configuration/demand.mjs";
import { PRESETS } from "./memory-presets.js";
export function configurationState(ctx) {
  const service = ctx.state.service;
  service.configuration ??= {};
  const state = service.configuration;
  state.preferences = preferences(state.preferences);
  state.records ??= [];
  state.archive ??= [];
  return state;
}
export function createConfigurationEditor(ctx, onChange) {
  const service = ctx.state.service,
    state = configurationState(ctx);
  const overview = h("p", { class: "configuration-workload-summary" });
  const error = h("p", { class: "configuration-input-error", role: "status" });
  const fields = new Map();
  const form = h("div", { class: "configuration-fields" });
  function commit(update) {
    try {
      const next = structuredClone(state.preferences);
      update(next);
      state.preferences = preferences(next);
      error.textContent = "";
      onChange();
    } catch (e) {
      error.textContent = e.message;
    }
  }
  function number(
    label,
    value,
    apply,
    { nullable = false, max = 1000000 } = {},
  ) {
    const input = h("input", {
      type: "number",
      min: 0,
      max,
      step: "0.1",
      inputmode: "decimal",
      value: value ?? "",
      placeholder: nullable ? "미설정" : "0",
      oninput: () => {
        if (!input.checkValidity()) {
          input.reportValidity();
          return;
        }
        commit((p) =>
          apply(
            p,
            nullable && input.value.trim() === "" ? null : Number(input.value),
          ),
        );
      },
    });
    fields.set(label, input);
    return h(
      "label",
      { class: "configuration-number" },
      h("span", {}, label),
      h(
        "span",
        { class: "configuration-number-value" },
        input,
        h("span", { "aria-hidden": "true" }, "GB"),
      ),
    );
  }
  const purpose = h("input", {
    type: "text",
    maxlength: 120,
    value: state.preferences.purpose,
    placeholder: "예: 문서 작업과 영상 편집",
    oninput: () => commit((p) => (p.purpose = purpose.value)),
  });
  const reason = h("textarea", {
    rows: 3,
    maxlength: 600,
    placeholder: "이 구성을 고른 이유를 적어 두세요.",
    value: state.preferences.reason,
    oninput: () => commit((p) => (p.reason = reason.value)),
  });
  reason.value = state.preferences.reason;
  const reserve = number(
    "운영체제·시스템 공간",
    state.preferences.storage.reserveGb,
    (p, v) => (p.storage.reserveGb = v),
    { nullable: true },
  );
  const include = h("input", {
    type: "checkbox",
    checked: state.preferences.storage.includeLibrary,
    onchange: () => commit((p) => (p.storage.includeLibrary = include.checked)),
  });
  const scenarioList = h("div", { class: "configuration-scenarios" });
  for (const [id, preset] of Object.entries(PRESETS)) {
    const input = h("input", {
      type: "checkbox",
      checked: state.preferences.scenarios.some((s) => s.id === id),
      onchange: () =>
        commit((p) => {
          p.scenarios = p.scenarios.filter((s) => s.id !== id);
          if (input.checked)
            p.scenarios.push({
              id,
              label: preset.label,
              workspace: {
                open: [...preset.open],
                data: [...preset.data],
                overrides: { ...service.memory.workspace.overrides },
              },
            });
        }),
    });
    scenarioList.append(h("label", {}, input, h("span", {}, preset.label)));
  }
  form.append(
    h(
      "label",
      { class: "configuration-text" },
      h("span", {}, "주로 할 일"),
      purpose,
    ),
    h(
      "p",
      { class: "c-text--small c-text--muted muted" },
      "함께 쓰는 프로그램과 프로그램별 가상 사용량은 메모리 체험에서 바꿀 수 있습니다.",
    ),
    h(
      "a",
      { class: "c-button c-button--text text", href: "#/studio/memory" },
      "프로그램과 사용량 수정",
    ),
    h(
      "details",
      { class: "configuration-more-work" },
      h("summary", {}, "다른 작업 환경도 함께 확인"),
      h(
        "p",
        {},
        "다른 시간에 하는 작업을 각각 평가합니다. 메모리를 모두 더하지 않고 가장 큰 수요를 기준으로 봅니다.",
      ),
      scenarioList,
    ),
    h("h3", {}, "보관할 파일"),
    h(
      "label",
      { class: "configuration-check" },
      include,
      h("span", {}, "직접 비교에서 담아 둔 파일 묶음 포함"),
    ),
    h(
      "p",
      { class: "c-text--small c-text--muted muted" },
      "아래 값은 추가로 보관할 용량입니다. 같은 파일을 중복해서 더하지 않도록 확인하세요.",
    ),
    h(
      "div",
      { class: "configuration-file-inputs" },
      ...Object.entries(FILE_CATEGORIES).map(([id, label]) =>
        number(
          label,
          state.preferences.storage.customGb[id],
          (p, v) => (p.storage.customGb[id] = v),
        ),
      ),
    ),
    reserve,
    h(
      "p",
      { class: "c-text--small c-text--muted muted" },
      "시스템 공간은 직접 정한 값만 반영합니다. 비워 두면 사용 가능한 공간은 미확인으로 남습니다.",
    ),
    h("h3", {}, "남겨 둘 여유"),
    number(
      "메모리 여유 목표",
      state.preferences.memoryHeadroomGb,
      (p, v) => (p.memoryHeadroomGb = v),
    ),
    number(
      "저장 공간 여유 목표",
      state.preferences.storageHeadroomGb,
      (p, v) => (p.storageHeadroomGb = v),
    ),
    h(
      "label",
      { class: "configuration-text" },
      h("span", {}, "선택 이유 (선택)"),
      reason,
    ),
    error,
  );
  const element = h(
    "details",
    { class: "configuration-editor" },
    h("summary", {}, "내 작업과 파일"),
    overview,
    form,
  );
  const open = (field = null) => {
    element.open = true;
    const target =
      field === "reserve" ? fields.get("운영체제·시스템 공간") : purpose;
    target.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    target.focus({ preventScroll: true });
  };
  function update() {
    const d = configurationDemand(ctx.svc, service);
    overview.textContent = `메모리 ${d.peakMemoryGb}GB · 파일 ${d.filesGb}GB${d.reserveGb === null ? " · 시스템 공간 미설정" : ` · 시스템 ${d.reserveGb}GB`}`;
  }
  update();
  return { element, update, open };
}
