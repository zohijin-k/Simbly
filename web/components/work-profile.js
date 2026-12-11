import { h } from "../ui.js";
import { save } from "../store/index.js";
import {
  EMPTY_SELECTION_PROFILE,
  validSelectionProfile,
} from "../../engine/configuration/app-requirements.mjs";

export function selectionProfile(ctx) {
  const service = ctx.state.service;
  if (!validSelectionProfile(service.selectionProfile))
    service.selectionProfile = structuredClone(EMPTY_SELECTION_PROFILE);
  return service.selectionProfile;
}
export function profileLabel(ctx) {
  const p = selectionProfile(ctx);
  const names = p.apps.map(
    (id) => ctx.appRequirements.apps.find((a) => a.id === id)?.label ?? id,
  );
  if (p.otherApp) names.push(p.otherApp);
  return names.length
    ? `${names[0]}${names.length > 1 ? ` 외 ${names.length - 1}개` : ""}`
    : "어떤 작업을 하나요?";
}

/** A draft is only committed by the form submit; Escape/cancel leaves the profile untouched. */
export function createWorkProfile(
  ctx,
  { onApply = () => {}, action = "선택 반영", buttonLabel = null } = {},
) {
  const body = h("div", { class: "c-purchase-dialog-body" });
  const dialog = h(
    "dialog",
    {
      class: "c-purchase-dialog c-work-profile-dialog work-profile-dialog",
      "aria-labelledby": "work-profile-title",
    },
    h(
      "header",
      { class: "c-purchase-dialog-head" },
      h(
        "div",
        {},
        h("h2", { id: "work-profile-title" }, "사용할 app을 골라주세요"),
        h(
          "p",
          {},
          "고른 app은 제작사의 공식 최소·권장 메모리와 대조합니다.",
        ),
      ),
      h(
        "button",
        { type: "button", class: "c-button c-button--text text", onclick: () => dialog.close() },
        "닫기",
      ),
    ),
    body,
  );
  let opener = null;
  dialog.addEventListener("close", () => {
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  const button = h("button", {
    type: "button",
    class: "c-button c-work-profile-button work-profile-button",
    onclick: () => open(),
  });
  function update() {
    const p = selectionProfile(ctx);
    button.textContent =
      buttonLabel ??
      (p.apps.length || p.otherApp || p.filesGb !== null
        ? "내 작업 변경"
        : "내 작업 선택");
    button.title = profileLabel(ctx);
  }
  function open() {
    const p = selectionProfile(ctx),
      checks = new Map();
    const appChoices = h("div", { class: "c-work-profile-apps" });
    const options = [
      ...ctx.appRequirements.apps,
      ...p.apps
        .filter((id) => !ctx.appRequirements.apps.some((a) => a.id === id))
        .map((id) => ({ id, label: id, task: "요구 사양 미확인" })),
    ];
    for (const app of options) {
      const input = h("input", {
        class: "c-sr-only",
        type: "checkbox",
        value: app.id,
        checked: p.apps.includes(app.id),
      });
      checks.set(app.id, input);
      const requirement = !app.platforms
        ? "요구 사양 미확인"
        : !app.platforms.includes("macos")
          ? "macOS 공식 지원 안 됨"
          : "";
      appChoices.append(
        h(
          "label",
          { class: "c-work-profile-app work-profile-app" },
          input,
          h(
            "span",
            {},
            h("strong", {}, app.label),
            h(
              "span",
              {},
              `${app.task}${requirement ? ` · ${requirement}` : ""}`,
            ),
          ),
        ),
      );
    }
    const other = h("input", {
      id: "work-other-app",
      type: "text",
      maxlength: 100,
      value: p.otherApp,
      placeholder: "목록에 없는 app 이름",
    });
    const files = h("input", {
      id: "work-file-size",
      type: "number",
      inputmode: "decimal",
      min: 0,
      max: 1000000,
      step: "any",
      value: p.filesGb ?? "",
      placeholder: "아직 모르면 비워두세요",
      "aria-describedby": "work-file-help",
    });
    const error = h("p", {
      class: "c-work-profile-error work-profile-error c-review-error review-error",
      role: "alert",
    });
    const form = h(
      "form",
      {
        class: "c-work-profile-form",
        onsubmit: (event) => {
          event.preventDefault();
          if (!form.reportValidity()) return;
          if (
            !p.apps.length &&
            !p.otherApp &&
            p.filesGb === null &&
            ![...checks.values()].some((el) => el.checked) &&
            !other.value.trim() &&
            files.value === ""
          ) {
            error.textContent =
              "app을 하나 고르거나, 보관할 파일 용량을 입력해주세요.";
            appChoices.querySelector("input")?.focus();
            return;
          }
          ctx.state.service.selectionProfile = {
            apps: [...checks].filter(([, el]) => el.checked).map(([id]) => id),
            filesGb: files.value === "" ? null : Number(files.value),
            otherApp: other.value.trim(),
          };
          save();
          update();
          dialog.close();
          onApply();
        },
      },
      h("fieldset", {}, h("legend", {}, "주로 쓰는 app"), appChoices),
      h(
        "label",
        { class: "c-work-profile-field", for: "work-other-app" },
        h("span", {}, "다른 app", h("small", {}, "선택")),
        other,
      ),
      h(
        "p",
        { class: "c-purchase-note" },
        "목록에 없는 app의 요구 사양은 미확인으로 남깁니다.",
      ),
      h(
        "label",
        { class: "c-work-profile-field", for: "work-file-size" },
        h("span", {}, "노트북에 보관할 파일", h("small", {}, "GB · 선택")),
        files,
      ),
      h(
        "p",
        { class: "c-purchase-note", id: "work-file-help" },
        "현재 파일과 앞으로 보관할 양을 직접 입력하세요. 파일을 읽거나 업로드하지 않습니다.",
      ),
      h(
        "div",
        { class: "c-purchase-dialog-actions" },
        h("p", { class: "c-purchase-note" }, "선택은 이 브라우저에 보관됩니다."),
        h("button", { type: "submit", class: "c-button c-button--primary" }, action),
      ),
      error,
    );
    body.replaceChildren(form);
    opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
  }
  update();
  return {
    button,
    dialog,
    open,
    update,
    destroy: () => {
      if (dialog.open) dialog.close();
    },
  };
}
