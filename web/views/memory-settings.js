import { specGuide } from "../components/spec-guide.js";
import { setDemand, demandOf } from "../../engine/experience.mjs";
import { h, toast } from "../ui.js";
import { gb } from "./common.js";

export function createMemorySettings({
  presets, files, settingsTotal, cfg, demandList, noCurrentDemands, otherDemands, otherDemandList,
  demandInputs, ws, set, extra, ctx, appDetails, page,
}) {
  const settingsBody = h(
    "div",
    { class: "s-memory__settings-body" },
    h(
      "div",
      { class: "s-memory__preset-group" },
      h("h3", { id: "memory-preset-title" }, "작업 예시로 한 번에 열기"),
      presets,
    ),
    h(
      "section",
      { class: "s-memory__file-section", "aria-labelledby": "memory-files-title" },
      h("h3", { id: "memory-files-title" }, "작업 파일 추가"),
      files,
      h("p", { class: "c-text--small c-text--muted muted" }, "파일을 추가하면 해당 앱도 함께 열립니다."),
    ),
    h(
      "section",
      { class: "s-memory__advanced", "aria-labelledby": "memory-usage-title" },
      h(
        "div",
        { class: "s-memory__settings-usage-heading" },
        h("h3", { id: "memory-usage-title" }, "가상 메모리 사용량"),
        settingsTotal,
      ),
      h("p", { class: "c-text--small c-text--muted muted" }, `운영체제 ${gb(cfg.systemGb)} 포함`),
      demandList,
      noCurrentDemands,
      otherDemands,
      h(
        "button",
        {
          class: "c-button c-button--text text",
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
      class: "s-memory__settings-dialog",
      id: "memory-work-settings",
      "aria-labelledby": "memory-settings-title",
    },
    h(
      "header",
      { class: "s-memory__settings-header" },
      h("h2", { id: "memory-settings-title" }, "작업 · 사용량 설정"),
      h(
        "button",
        { type: "button", class: "c-button c-button--text text", onclick: closeSettings },
        "닫기",
      ),
    ),
    settingsBody,
    h(
      "footer",
      { class: "s-memory__settings-footer" },
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--primary",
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
      class: "s-memory__demand-shortcut memory-demand-shortcut",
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
      { class: "s-memory__settings-shortcut-copy" },
      h("strong", { id: "memory-settings-shortcut-title" }, "작업 · 사용량 설정"),
      h(
        "span",
        { id: "memory-settings-shortcut-help" },
        "작업 예시 · 파일 추가 · 사용량 조정",
      ),
    ),
    h("span", { class: "s-memory__settings-shortcut-arrow", "aria-hidden": "true" }),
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
  return { settings };
}
