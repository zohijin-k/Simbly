import { createStorageFill } from "./storage-fill.js";
import { createStorageAlert } from "./storage-alert.js";
import { createStorageCopy } from "./storage-copy.js";
import { experienceHeading } from "./experience-heading.js";
import { arrangeWindowStack } from "../components/window-stack.js";
// Storage Experience Studio: what capacity changes is how much fits and how much room is left for new work.
// Part 1 fills the same files into 512GB · 1TB · 2TB. Part 2 copies one more file at three illustrative transfer speeds,
// so the wait is felt; capacity only decides whether the file fits and what remains (it never changes the copy time).
// Nothing is written to disk.
import { storageUsage } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { save } from "../store/index.js";
import { createCapacityBars } from "../components/capacity-bars.js";
import { sv, virtualBanner, nextLinks, evidenceList, gb } from "./common.js";

import { storageCapacities } from "./storage-model.js";
export { storageCapacities } from "./storage-model.js";
/** @param {HTMLElement} page @param {import("../../engine/service/types.d.ts").ServiceContext} ctx */
export function storageStudio(page, ctx) {
  const st = sv(ctx).storage;
  const s = ctx.svc.storage;
  const fillStage = h("div", {
    class: "c-svc-stage",
    "data-stage": "storage-fill",
  });
  const fileScene = h("div", {
    class: "c-workspace__desktop s-storage__file-scene s-storage__window-desktop",
    "aria-label": "현재 담은 파일",
  });
  const fileChange = h("p", { class: "c-workload-feedback", role: "status" });
  const storageTotal = h("strong", { class: "c-usage__total memory-number" });
  const storageVerdict = h("p", {
    class: "s-storage__verdict",
    "aria-live": "polite",
  });
  const fillDrivesBody = h("div", { class: "s-storage__drives" });
  const fillDrives = createCapacityBars(fillDrivesBody, {
    ariaLabel: "같은 파일을 용량별로 담은 결과",
  });
  const meterCaption = h("p", { class: "c-workspace__caption" });
  fillStage.append(
    fileScene,
    h(
      "div",
      { class: "c-usage__summary" },
      h(
        "div",
        { class: "c-usage__amount" },
        h("span", {}, "필요 공간"),
        storageTotal,
        fileChange,
      ),
      storageVerdict,
    ),
    fillDrivesBody,
    meterCaption,
  );
  const { showFullAlert, hideFullAlert } = createStorageAlert({ctx, st, s, fillStage, setLib, pickCapacity});
  const fileNodes = new Map();
  let fileOrder = [...new Set(st.lib)];
  let activeFile = fileOrder.at(-1) ?? null;
  function bringFileForward(id) {
    if (!st.lib.includes(id)) return;
    activeFile = id;
    fileOrder = [...fileOrder.filter((key) => key !== id), id];
    arrangeWindowStack(fileNodes, fileOrder, activeFile);
  }

  const legendBody = h("div");
  const legend = h(
    "section",
    { class: "s-storage__legend" },
    h("h4", {}, "사용량 구성"),
    legendBody,
  );
  const fileBar = h("div", {
    class: "l-actions",
    role: "group",
    "aria-label": "파일 추가",
  });
  const copyStage = h("div", {
    class: "c-svc-stage",
    "data-stage": "storage-copy",
    tabindex: -1,
    role: "region",
    "aria-label": "파일 옮기는 과정",
  });
  const copyCtl = h("div", { class: "l-controls" });
  const moveScene = h("div", {
    class: "c-workspace__desktop s-storage__window-desktop s-storage__move-scene",
    "aria-label": "옮길 파일",
  });
  const moveTotal = h("strong", { class: "c-usage__total memory-number" });
  const moveVerdict = h("p", {
    class: "s-storage__verdict",
    "aria-live": "polite",
  });
  const copyTransport = h("div", {
    class: "c-transport transport",
    role: "toolbar",
    "aria-label": "복사 제어",
  });
  const moveStage = h(
    "div",
    { class: "c-svc-stage", "data-stage": "storage-move" },
    moveScene,
    h(
      "div",
      { class: "c-usage__summary" },
      h(
        "div",
        { class: "c-usage__amount" },
        h("span", {}, "옮길 파일"),
        moveTotal,
      ),
      moveVerdict,
    ),
    copyStage,
    copyTransport,
  );
  const copyResult = h("div", {
    class: "c-svc-result",
    "data-result": "storage",
    hidden: true,
  });
  const copyNote = h("p", {
    class: "c-text--small c-text--muted muted",
    "aria-live": "polite",
    "data-copy-note": "",
  });
  const enoughSlot = h("div", { class: "s-storage__decisions" });
  const capacityChoice = h("section", {
    class: "c-inline-decision s-storage__capacity-choice",
  });
  // The speed card reuses the capacity card's rows so both tabs end on the same card.
  const speedChoice = h("section", {
    class: "c-inline-decision s-storage__capacity-choice storage-speed-choice",
  });
  enoughSlot.append(capacityChoice, speedChoice);
  const comparisonBody = h("div");
  const bars = createCapacityBars(comparisonBody, {
    ariaLabel: "저장 용량별 사용량",
  });
  fillStage.append(
    h(
      "section",
      { class: "s-storage__capacity-detail" },
      h("h3", {}, "용량별 사용량"),
      comparisonBody,
      legend,
    ),
  );
  if (!storageCapacities(ctx).includes(st.capacityGb))
    st.capacityGb = s.capacitiesGb[0];

  const size = () =>
    s.copySizes.find((x) => x.id === st.copy) ?? s.copySizes[0];

  // One wording for a drive's outcome, shared by the scene rows and the capacity card.
  function fillOutcome(cap) {
    const u = storageUsage(ctx.svc, st.lib, cap);
    const required =
      s.systemReserveGb +
      st.lib.reduce((sum, id) => sum + s.files.find((f) => f.id === id).gb, 0);
    return {
      usage: u,
      text: u.full
        ? required > cap
          ? `${gb(required - cap)} 초과`
          : `${u.refused.length}묶음 미저장`
        : `${gb(u.freeGb.value)} 남음`,
    };
  }

  const { drawFill } = createStorageFill({
    ctx, st, s, bars, fillDrives, fillOutcome, fileNodes, fileScene, fileBar, page,
    bringFileForward, setLib, storageTotal, storageVerdict, fillStage, meterCaption, legendBody,
    state: {
      get fileOrder() { return fileOrder; },
      set fileOrder(value) { fileOrder = value; },
      get activeFile() { return activeFile; },
      set activeFile(value) { activeFile = value; },
    },
  });

  function setLib(lib) {
    const focus = /** @type {HTMLElement} */ (document.activeElement);
    const id = /** @type {HTMLElement} */ (focus?.closest("[data-file]"))?.dataset.file;
    const action = focus?.dataset.action;
    const beforeGb = st.lib.reduce(
      (sum, id) => sum + s.files.find((f) => f.id === id).gb,
      0,
    );
    const added = lib.find(
      (id) =>
        lib.filter((x) => x === id).length >
        st.lib.filter((x) => x === id).length,
    );
    if (added) activeFile = added;
    const refusedBefore = storageUsage(ctx.svc, st.lib, st.capacityGb).refused.length;
    st.lib = lib;
    save();
    drawFill();
    mountCopy();
    const refusedNow = storageUsage(ctx.svc, st.lib, st.capacityGb).refused.length;
    if (added && refusedNow > refusedBefore) showFullAlert(added);
    else if (!storageUsage(ctx.svc, st.lib, st.capacityGb).full) hideFullAlert();
    const delta = +(
      st.lib.reduce((sum, id) => sum + s.files.find((f) => f.id === id).gb, 0) -
      beforeGb
    ).toFixed(1);
    fileChange.textContent =
      delta === 0 ? "" : `${delta > 0 ? "+" : ""}${delta}GB`;
    if (id && action) {
      const next = /** @type {HTMLButtonElement} */ (fileBar.querySelector(
        `[data-file="${id}"] [data-action="${action}"]`,
      ));
      (next?.disabled
        ? /** @type {HTMLButtonElement} */ (fileBar.querySelector(`[data-file="${id}"] [data-action="add-file"]`))
        : next
      )?.focus({ preventScroll: true });
    } else if (action === "clear-files") {
      /** @type {HTMLButtonElement} */ (fileBar.querySelector('[data-action="clear-files"]'))
        ?.focus({ preventScroll: true });
    }
  }

  const { drawCopyCtl, mountCopy, destroy } = createStorageCopy({
    page, ctx, st, s, size, moveScene, moveTotal, moveVerdict, moveStage, copyStage, copyResult,
    copyTransport, copyNote, copyCtl, capacityChoice, speedChoice, fillOutcome, pickCapacity,
  });

  function pickCapacity(c) {
    const choice = sv(ctx).choices.storage;
    st.capacityGb = c;
    sv(ctx).choices.storage = {
      ...(choice ?? {}),
      capacityGb: c,
      lib: [...st.lib],
    };
    save();
    if (!storageUsage(ctx.svc, st.lib, c).full) hideFullAlert();
    drawFill();
    mountCopy();
  }

  page.append(
    experienceHeading("storage"),
    virtualBanner("파일 크기와 전송 속도는 가상 예시입니다."),
    h("h2", { class: "svc-step" }, "파일 담기"),
    h("div", { class: "s-storage__layout" }, fileBar, fillStage),
    h("h2", { class: "svc-step" }, "파일 옮기기"),
    copyCtl,
    moveStage,
    copyNote,
    copyResult,
    enoughSlot,
    h(
      "section",
      { class: "c-experience-evidence", "data-section": "units" },
      h("h3", {}, "용량 표기와 실제로 보이는 숫자가 다른 이유"),
      h(
        "ul",
        {},
        h(
          "li",
          {},
          "제품에 적힌 용량은 10진 단위입니다: 1GB = 10억 바이트, 1TB = 1조 바이트.",
        ),
        h(
          "li",
          {},
          "같은 바이트를 2진 단위(1GiB = 2³⁰ 바이트)로 세는 시스템은 더 작은 숫자를 보여줍니다. 512GB는 약 476.8GiB입니다. 공간이 사라진 것이 아닙니다.",
        ),
        h(
          "li",
          {},
          "운영체제와 시스템 데이터가 공간 일부를 씁니다. 이 체험은 예시로 30GB를 미리 빼 두었습니다. 실제 크기는 OS 버전·설정에 따라 다릅니다.",
        ),
      ),
    ),
    evidenceList(
      ctx,
      s.evidence,
      [
        "저장 용량은 전송 시간 계산에 쓰이지 않습니다. 용량을 늘려도 복사가 빨라지지 않습니다 (단위 테스트로 확인).",
      ],
      { inline: true },
    ),
    nextLinks("storage", ctx),
  );
  drawFill();
  drawCopyCtl();
  mountCopy();
  return destroy;
}
