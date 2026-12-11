import { h } from "../ui.js";

export function experienceDialog({ id, title, label = title, compact = undefined }, ...content) {
  const heading = h("h2", { id: `${id}-title` }, title);
  const body = h("div", { class: "experience-dialog-body" }, content);
  const dialog = h(
    "dialog",
    {
      id,
      class: compact ? "experience-dialog experience-dialog-compact" : "experience-dialog",
      "aria-labelledby": heading.id,
    },
    h(
      "header",
      { class: "experience-dialog-header" },
      heading,
      h(
        "button",
        { class: "btn text", type: "button", autofocus: true, onclick: () => dialog.close() },
        "닫기",
      ),
    ),
    body,
  );
  const button = h(
    "button",
    {
      class: "btn text",
      type: "button",
      "aria-haspopup": "dialog",
      "aria-controls": id,
      onclick: () => {
        dialog.showModal();
        body.scrollTop = 0;
      },
    },
    label,
  );
  dialog.addEventListener("close", () => {
    if (button.isConnected) button.focus({ preventScroll: true });
  });
  return { button, dialog };
}

export function experienceTable(label, table) {
  return h(
    "div",
    { class: "c-table-scroll", role: "region", "aria-label": label, tabindex: 0 },
    table,
  );
}
