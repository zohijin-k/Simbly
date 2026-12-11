import { removeFile, storageUsage, capacityLabel } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { gb } from "./common.js";
import { storageCapacities } from "./storage-model.js";
export function createStorageAlert({
  ctx, st, s, fillStage, setLib, pickCapacity,
}) {
  // Felt consequence of a small drive: saving fails the way a full computer refuses it (virtual).
  const fullAlert = h("div", {
    class: "s-storage__full-alert storage-full-alert",
    role: "status",
    "aria-live": "polite",
    hidden: true,
  });
  fillStage.append(fullAlert);
  fullAlert.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideFullAlert();
  });
  function hideFullAlert() {
    fullAlert.hidden = true;
    fullAlert.replaceChildren();
  }
  function showFullAlert(fileId) {
    const file = s.files.find((f) => f.id === fileId);
    const u = storageUsage(ctx.svc, st.lib, st.capacityGb);
    const short = Math.max(0, Math.round((file.gb - u.freeGb.value) * 10) / 10);
    const bigger = storageCapacities(ctx).find(
      (c) => c > st.capacityGb && !storageUsage(ctx.svc, st.lib, c).full,
    );
    fullAlert.replaceChildren(
      h("span", { class: "s-storage__full-icon", "aria-hidden": "true" }, "!"),
      h(
        "div",
        { class: "s-storage__full-body" },
        h("strong", {}, "저장 공간이 부족합니다"),
        h(
          "p",
          {},
          `${capacityLabel(st.capacityGb)}에 남은 공간이 ${gb(Math.max(0, u.freeGb.value))}뿐이라 ${file.label} ${file.gb}GB를 저장하지 못했습니다. ${gb(short)} 더 필요합니다.`,
        ),
        h(
          "div",
          { class: "s-storage__full-actions" },
          h(
            "button",
            {
              type: "button",
              class: "c-button",
              "data-action": "undo-file",
              onclick: () => {
                hideFullAlert();
                setLib(removeFile(st.lib, fileId));
              },
            },
            "방금 담은 파일 빼기",
          ),
          bigger
            ? h(
                "button",
                {
                  type: "button",
                  class: "c-button c-button--primary",
                  "data-action": "bigger-capacity",
                  onclick: () => {
                    hideFullAlert();
                    pickCapacity(bigger);
                  },
                },
                `${capacityLabel(bigger)}로 바꿔 보기`,
              )
            : null,
        ),
      ),
      h(
        "button",
        {
          type: "button",
          class: "s-storage__full-close storage-full-close",
          "aria-label": "알림 닫기",
          onclick: hideFullAlert,
        },
        "×",
      ),
    );
    fullAlert.hidden = false;
  }
  return { showFullAlert, hideFullAlert };
}
