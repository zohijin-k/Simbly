import { fileWindowContent } from "../components/file-window.js";
import { taskIcon } from "./task-nav.js";
import { addFile, removeFile, storageUsage, capacityLabel } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { segLegend } from "../components/capacity-bars.js";
import { gb } from "./common.js";
import { storageRows } from "./rows.js";
import { storageCapacities } from "./storage-model.js";
export function createStorageFill({
  ctx, st, s, bars, fillDrives, fillOutcome, fileNodes, fileScene, fileBar, page, bringFileForward,
  setLib, storageTotal, storageVerdict, fillStage, meterCaption, legendBody, state,
}) {
  function drawFill() {
    const rows = storageRows(
      ctx,
      st.lib,
      storageCapacities(ctx),
      st.capacityGb,
    );
    bars.update(rows);
    fillDrives.update(
      rows.map((row) => ({
        ...row,
        detail: null,
        status: fillOutcome(row.capacity).text,
      })),
    );
    const usage = storageUsage(ctx.svc, st.lib, st.capacityGb);
    const counts = {};
    for (const id of st.lib) counts[id] = (counts[id] ?? 0) + 1;
    state.fileOrder = state.fileOrder.filter((id) => counts[id]);
    for (const id of Object.keys(counts))
      if (!state.fileOrder.includes(id)) state.fileOrder.push(id);
    if (!counts[state.activeFile]) state.activeFile = state.fileOrder.at(-1) ?? null;
    for (const [id, node] of fileNodes)
      if (!counts[id]) {
        node.remove();
        fileNodes.delete(id);
      }
    for (const f of s.files) {
      if (!counts[f.id]) continue;
      if (!fileNodes.has(f.id)) {
        const handle = h(
          "button",
          {
            type: "button",
            class: "c-workspace__raise",
            "aria-label": `${f.label} 앞으로`,
            onclick: () => bringFileForward(f.id),
            onkeydown: (event) => {
              const ids = s.files
                  .filter((item) => st.lib.includes(item.id))
                  .map((item) => item.id),
                index = ids.indexOf(f.id);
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
                bringFileForward(next);
                fileNodes
                  .get(next)
                  .querySelector(".c-workspace__raise")
                  .focus({ preventScroll: true });
              }
            },
          },
          taskIcon(
            { apps: "code", photos: "photo", video: "video", game: "game" }[
              f.id
            ],
          ),
          h("span", { class: "storage-window-title" }, f.label),
        );
        const remove = h(
          "button",
          {
            type: "button",
            class: "c-workspace__close",
            "aria-label": `${f.label} 한 묶음 제거`,
            onclick: () => {
              setLib(removeFile(st.lib, f.id));
              const front = fileScene.querySelector(
                '[data-front="true"] .c-workspace__raise',
              );
              const picker = fileBar.querySelector('[data-action="add-file"]');
              const fallback = picker?.closest("[inert]")
                ? page.querySelector(".work-card-config-toggle")
                : picker;
              (front ?? fallback)?.focus({ preventScroll: true });
            },
          },
          "×",
        );
        const node = h(
          "div",
          {
            class: `c-workspace__window workspace-window s-storage__window storage-window-${f.id}`,
            role: "group",
            "aria-label": f.label,
            onpointerdown: () => bringFileForward(f.id),
            onfocusin: () => bringFileForward(f.id),
          },
          h("div", { class: "c-workspace__window-bar" }, handle, remove),
          fileWindowContent(f.id),
          h("p", { class: "s-storage__file-caption" }),
        );
        fileNodes.set(f.id, node);
      }
      const node = fileNodes.get(f.id),
        refused = usage.refused.filter((id) => id === f.id).length;
      node.querySelector(".storage-window-title").textContent =
        `${f.label}${counts[f.id] > 1 ? ` ×${counts[f.id]}` : ""}`;
      node.querySelector(".s-storage__file-caption").textContent =
        `${gb(f.gb * counts[f.id])}${refused ? ` · ${refused}묶음 미저장` : ""}`;
      node.dataset.refused = String(refused > 0);
    }
    fileScene.replaceChildren(
      ...s.files.filter((f) => counts[f.id]).map((f) => fileNodes.get(f.id)),
    );
    if (state.activeFile) bringFileForward(state.activeFile);
    else
      fileScene.append(
        h(
          "div",
          { class: "c-workspace__empty c-novice-empty" },
          h("p", {}, "파일을 담고 용량에 따른 여유를 비교해 보세요."),
          h(
            "button",
            {
              type: "button",
              class: "c-button",
              onclick: () => {
                setLib(addFile(ctx.svc, st.lib, s.files[0].id));
                fileScene
                  .querySelector(".c-workspace__raise")
                  ?.focus({ preventScroll: true });
              },
            },
            "예시 파일 담아보기",
          ),
        ),
      );
    const required =
      s.systemReserveGb +
      st.lib.reduce((sum, id) => sum + s.files.find((f) => f.id === id).gb, 0);
    storageTotal.textContent = `${+required.toFixed(1)} GB`;
    storageVerdict.textContent = usage.full
      ? `${required > st.capacityGb ? `${gb(required - st.capacityGb)} 초과 · ` : ""}${usage.refused.length}묶음 미저장`
      : `${gb(usage.freeGb.value)} 남음`;
    fillStage.dataset.status = usage.full ? "over" : "fits";
    meterCaption.textContent = `${capacityLabel(st.capacityGb)} 기준 저장됨 ${gb(usage.filesGb.value)} · 시스템 ${s.systemReserveGb}GB (예시)`;
    const shown = rows.find((r) => r.highlight) ?? rows[0];
    legendBody.replaceChildren(
      h("p", { class: "c-text--small c-text--muted muted" }, `${shown.label} 기준 내용:`),
      segLegend(shown.segments),
    );
    fileBar.replaceChildren(
      ...s.files.map((f) =>
        h(
          "div",
          { class: "s-storage__stor-file", "data-file": f.id },
          h(
            "span",
            { class: "s-storage__stor-file-name" },
            h("strong", {}, f.label),
            h("span", {}, `${f.gb}GB`),
          ),
          h(
            "span",
            { class: "s-storage__stepper" },
            h(
              "button",
              {
                type: "button",
                "data-action": "remove-file",
                "aria-label": `${f.label} 하나 빼기`,
                disabled: !counts[f.id],
                onclick: () => setLib(removeFile(st.lib, f.id)),
              },
              "−",
            ),
            h(
              "span",
              { "data-count": "", "aria-live": "polite" },
              String(counts[f.id] ?? 0),
            ),
            h(
              "button",
              {
                type: "button",
                "data-action": "add-file",
                "aria-label": `${f.label} 추가`,
                onclick: () => setLib(addFile(ctx.svc, st.lib, f.id)),
              },
              "+",
            ),
          ),
        ),
      ),
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--text text",
          "data-action": "clear-files",
          onclick: () => setLib([]),
        },
        "모두 비우기",
      ),
    );
  }

  return { drawFill };
}
