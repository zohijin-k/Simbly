// "고른 기준 지우기" 등에서 쓰는 보관 확인 dialog. 예전 구성 기록 화면(configuration-history.js) 없이 불러온다.
import { h } from "../ui.js";
export function confirmArchive({ title, onConfirm }) {
  const dialog = h(
    "dialog",
    {
      class: "c-configuration-confirm configuration-confirm",
      "aria-labelledby": "archive-dialog-title",
    },
    h("h2", { id: "archive-dialog-title" }, title),
    h("p", {}, "기록은 보관함으로 이동하며 다시 복원할 수 있습니다."),
    h(
      "div",
      { class: "l-actions" },
      h(
        "button",
        { type: "button", class: "c-button", onclick: () => dialog.close() },
        "취소",
      ),
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--primary",
          onclick: () => {
            onConfirm();
            dialog.close();
          },
        },
        "보관함으로 이동",
      ),
    ),
  );
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.showModal();
  dialog.querySelector("button").focus();
}
