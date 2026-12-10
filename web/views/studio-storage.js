import { experienceHeading } from "./experience-heading.js";
import { experienceTable } from "./experience-dialog.js";
import { arrangeWindowStack } from "../../components/service/window-stack.js";
import { fileWindowContent } from "../../components/service/file-window.js";
import { taskIcon } from "./task-nav.js";
import { revealResult } from "../../components/service/interaction.js";
// Storage Experience Studio: what capacity changes is how much fits and how much room is left for new work.
// Part 1 fills the same files into 512GB · 1TB · 2TB. Part 2 copies one more file at three illustrative transfer speeds,
// so the wait is felt; capacity only decides whether the file fits and what remains (it never changes the copy time).
// Nothing is written to disk.
import {
  addFile,
  removeFile,
  copyComparison,
  storageUsage,
  capacityLabel,
} from "../../../engine/experience.mjs";
import { h, segmented, toast, evTag } from "../../ui.js";
import { save } from "../../store.js";
import {
  createCapacityBars,
  segLegend,
} from "../../components/service/capacity-bars.js";
import { createCopyLanes } from "../../components/service/copy-lanes.js";
import {
  sv,
  virtualBanner,
  enoughPicker,
  nextLinks,
  evidenceList,
  gb,
  mbps,
} from "./common.js";
import { storageRows } from "./rows.js";

export const storageCapacities = (ctx) =>
  [
    ...new Set([
      ...ctx.svc.storage.capacitiesGb,
      ...(sv(ctx).storage.extraCap ? [sv(ctx).storage.extraCap] : []),
    ]),
  ].sort((a, b) => a - b);

export function storageStudio(page, ctx) {
  const st = sv(ctx).storage;
  const s = ctx.svc.storage;
  const fillStage = h("div", {
    class: "svc-stage",
    "data-stage": "storage-fill",
  });
  const fileScene = h("div", {
    class: "workspace-desktop storage-file-scene storage-window-desktop",
    "aria-label": "현재 담은 파일",
  });
  const fileChange = h("p", { class: "workload-feedback", role: "status" });
  const storageTotal = h("strong", { class: "memory-number" });
  const storageVerdict = h("p", {
    class: "storage-verdict",
    "aria-live": "polite",
  });
  const fillDrivesBody = h("div", { class: "storage-drives" });
  const fillDrives = createCapacityBars(fillDrivesBody, {
    ariaLabel: "같은 파일을 용량별로 담은 결과",
  });
  const meterCaption = h("p", { class: "workspace-caption" });
  fillStage.append(
    fileScene,
    h(
      "div",
      { class: "memory-card-summary" },
      h(
        "div",
        { class: "memory-card-amount" },
        h("span", {}, "필요 공간"),
        storageTotal,
        fileChange,
      ),
      storageVerdict,
    ),
    fillDrivesBody,
    meterCaption,
  );
  // Felt consequence of a small drive: saving fails the way a full computer refuses it (virtual).
  const fullAlert = h("div", {
    class: "storage-full-alert",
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
      h("span", { class: "storage-full-icon", "aria-hidden": "true" }, "!"),
      h(
        "div",
        { class: "storage-full-body" },
        h("strong", {}, "저장 공간이 부족합니다"),
        h(
          "p",
          {},
          `${capacityLabel(st.capacityGb)}에 남은 공간이 ${gb(Math.max(0, u.freeGb.value))}뿐이라 ${file.label} ${file.gb}GB를 저장하지 못했습니다. ${gb(short)} 더 필요합니다.`,
        ),
        h(
          "div",
          { class: "storage-full-actions" },
          h(
            "button",
            {
              type: "button",
              class: "btn",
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
                  class: "btn primary",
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
          class: "storage-full-close",
          "aria-label": "알림 닫기",
          onclick: hideFullAlert,
        },
        "×",
      ),
    );
    fullAlert.hidden = false;
  }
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
    { class: "storage-legend" },
    h("h4", {}, "사용량 구성"),
    legendBody,
  );
  const fileBar = h("div", {
    class: "actions",
    role: "group",
    "aria-label": "파일 추가",
  });
  const copyStage = h("div", {
    class: "svc-stage",
    "data-stage": "storage-copy",
    tabindex: -1,
    role: "region",
    "aria-label": "파일 옮기는 과정",
  });
  const copyCtl = h("div", { class: "controls" });
  const moveScene = h("div", {
    class: "workspace-desktop storage-window-desktop storage-move-scene",
    "aria-label": "옮길 파일",
  });
  const moveTotal = h("strong", { class: "memory-number" });
  const moveVerdict = h("p", {
    class: "storage-verdict",
    "aria-live": "polite",
  });
  const copyTransport = h("div", {
    class: "transport",
    role: "toolbar",
    "aria-label": "복사 제어",
  });
  const moveStage = h(
    "div",
    { class: "svc-stage", "data-stage": "storage-move" },
    moveScene,
    h(
      "div",
      { class: "memory-card-summary" },
      h(
        "div",
        { class: "memory-card-amount" },
        h("span", {}, "옮길 파일"),
        moveTotal,
      ),
      moveVerdict,
    ),
    copyStage,
    copyTransport,
  );
  const copyResult = h("div", {
    class: "svc-result",
    "data-result": "storage",
    hidden: true,
  });
  const copyNote = h("p", {
    class: "small muted",
    "aria-live": "polite",
    "data-copy-note": "",
  });
  const enoughSlot = h("div", { class: "storage-decisions" });
  const capacityChoice = h("section", {
    class: "inline-decision storage-capacity-choice",
  });
  // The speed card reuses the capacity card's rows so both tabs end on the same card.
  const speedChoice = h("section", {
    class: "inline-decision storage-capacity-choice storage-speed-choice",
  });
  enoughSlot.append(capacityChoice, speedChoice);
  let copyBlocked = false;
  // 10x keeps the demo short; real time lets the user sit through the actual (virtual) wait.
  let copyRealTime = false;
  const copySpeedToggle = h("button", {
    type: "button",
    class: "btn text storage-realtime",
    "aria-pressed": "false",
    onclick: () => {
      copyRealTime = !copyRealTime;
      copySpeedToggle.setAttribute("aria-pressed", String(copyRealTime));
      copySpeedToggle.textContent = copyRealTime ? "10배 빠르게 보기" : "실제 시간으로 보기";
      mountCopy();
    },
  }, "실제 시간으로 보기");
  function syncCopyButton(running = false, done = false) {
    copyStage.setAttribute("aria-busy", String(running));
    const button = page.querySelector('[data-action="copy-run"]');
    if (!button) return;
    button.disabled = running || copyBlocked;
    button.textContent = copyBlocked
      ? "공간 부족"
      : running
        ? "복사 중…"
        : done
          ? "다시 복사"
          : `${size().gb}GB 복사`;
  }
  const comparisonBody = h("div");
  const bars = createCapacityBars(comparisonBody, {
    ariaLabel: "저장 용량별 사용량",
  });
  fillStage.append(
    h(
      "section",
      { class: "storage-capacity-detail" },
      h("h3", {}, "용량별 사용량"),
      comparisonBody,
      legend,
    ),
  );
  let copy = null;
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
    fileOrder = fileOrder.filter((id) => counts[id]);
    for (const id of Object.keys(counts))
      if (!fileOrder.includes(id)) fileOrder.push(id);
    if (!counts[activeFile]) activeFile = fileOrder.at(-1) ?? null;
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
            class: "workspace-raise",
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
                  .querySelector(".workspace-raise")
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
            class: "workspace-close",
            "aria-label": `${f.label} 한 묶음 제거`,
            onclick: () => {
              setLib(removeFile(st.lib, f.id));
              const front = fileScene.querySelector(
                '[data-front="true"] .workspace-raise',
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
            class: `workspace-window storage-window storage-window-${f.id}`,
            role: "group",
            "aria-label": f.label,
            onpointerdown: () => bringFileForward(f.id),
            onfocusin: () => bringFileForward(f.id),
          },
          h("div", { class: "workspace-window-bar" }, handle, remove),
          fileWindowContent(f.id),
          h("p", { class: "storage-file-caption" }),
        );
        fileNodes.set(f.id, node);
      }
      const node = fileNodes.get(f.id),
        refused = usage.refused.filter((id) => id === f.id).length;
      node.querySelector(".storage-window-title").textContent =
        `${f.label}${counts[f.id] > 1 ? ` ×${counts[f.id]}` : ""}`;
      node.querySelector(".storage-file-caption").textContent =
        `${gb(f.gb * counts[f.id])}${refused ? ` · ${refused}묶음 미저장` : ""}`;
      node.dataset.refused = String(refused > 0);
    }
    fileScene.replaceChildren(
      ...s.files.filter((f) => counts[f.id]).map((f) => fileNodes.get(f.id)),
    );
    if (activeFile) bringFileForward(activeFile);
    else
      fileScene.append(
        h(
          "div",
          { class: "workspace-empty novice-empty" },
          h("p", {}, "파일을 담고 용량에 따른 여유를 비교해 보세요."),
          h(
            "button",
            {
              type: "button",
              class: "btn",
              onclick: () => {
                setLib(addFile(ctx.svc, st.lib, s.files[0].id));
                fileScene
                  .querySelector(".workspace-raise")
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
      h("p", { class: "small muted" }, `${shown.label} 기준 내용:`),
      segLegend(shown.segments),
    );
    fileBar.replaceChildren(
      ...s.files.map((f) =>
        h(
          "div",
          { class: "stor-file", "data-file": f.id },
          h(
            "span",
            { class: "stor-file-name" },
            h("strong", {}, f.label),
            h("span", {}, `${f.gb}GB`),
          ),
          h(
            "span",
            { class: "storage-stepper" },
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
          class: "btn text",
          "data-action": "clear-files",
          onclick: () => setLib([]),
        },
        "모두 비우기",
      ),
    );
  }

  function setLib(lib) {
    const focus = document.activeElement;
    const id = focus?.closest("[data-file]")?.dataset.file;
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
      const next = fileBar.querySelector(
        `[data-file="${id}"] [data-action="${action}"]`,
      );
      (next?.disabled
        ? fileBar.querySelector(`[data-file="${id}"] [data-action="add-file"]`)
        : next
      )?.focus({ preventScroll: true });
    } else if (action === "clear-files") {
      fileBar
        .querySelector('[data-action="clear-files"]')
        ?.focus({ preventScroll: true });
    }
  }

  // Moving one more file onto each drive: it needs free space at least as large as the file.
  function moveOutcome(cap) {
    const u = storageUsage(ctx.svc, st.lib, cap);
    const need = size().gb;
    const fits = u.freeGb.value + 1e-9 >= need;
    const rest = Math.round(Math.abs(u.freeGb.value - need) * 100) / 100;
    return {
      usage: u,
      fits,
      text: fits ? `옮긴 뒤 ${gb(rest)} 남음` : `${gb(rest)} 부족`,
    };
  }

  function drawMove() {
    const file = size();
    if (moveScene.dataset.file !== file.id) {
      moveScene.dataset.file = file.id;
      const node = h(
        "div",
        {
          class: `workspace-window storage-window storage-window-${file.id}`,
          role: "group",
          "aria-label": `옮길 파일 ${file.label}`,
          "data-front": "true",
        },
        h(
          "div",
          { class: "workspace-window-bar" },
          h(
            "span",
            { class: "workspace-raise storage-move-title" },
            taskIcon(
              { photos: "photo", video: "video", game: "game" }[file.id] ??
                "code",
            ),
            h("span", { class: "storage-window-title" }, file.label),
          ),
        ),
        fileWindowContent(file.id),
        h("p", { class: "storage-file-caption" }, `${file.gb}GB`),
      );
      moveScene.replaceChildren(node);
    }
    const selected = moveOutcome(st.capacityGb);
    moveTotal.textContent = `${file.gb} GB`;
    moveVerdict.replaceChildren(
      h("span", {}, `${capacityLabel(st.capacityGb)} ·`),
      " ",
      h("span", {}, selected.text),
    );
    moveStage.dataset.status = selected.fits ? "fits" : "over";
  }

  function mountCopy() {
    drawMove();
    copy?.destroy();
    copyStage.replaceChildren();
    copyResult.hidden = true;
    const cmp = copyComparison(ctx.svc, {
      sizeGb: size().gb,
      capacityGb: st.capacityGb,
      lib: st.lib,
    });
    copyBlocked = cmp.jobs.every((job) => job.refused);
    syncCopyButton();
    copy = createCopyLanes(copyStage, {
      jobs: cmp.jobs,
      playbackSpeed: copyRealTime ? 1 : s.playbackSpeed,
      onFinish: () => showResult(cmp),
    });
    // The shared clock reads beside the copy buttons, keeping the scene tall.
    copyTransport.querySelector(".copy-clock")?.remove();
    copyTransport.append(copySpeedToggle, copyStage.querySelector(".copy-clock"));
    const u = storageUsage(ctx.svc, st.lib, st.capacityGb);
    copyNote.textContent = cmp.jobs[0].refused
      ? `공간 부족 · 남은 ${gb(u.freeGb.value)} / 파일 ${size().gb}GB`
      : `${size().gb}GB 파일 · 동일 조건`;
    drawEnough(cmp);
    window.__simbly = {
      ...(window.__simbly ?? {}),
      storage: () => ({
        lib: [...st.lib],
        capacityGb: st.capacityGb,
        sizeGb: size().gb,
        rows: cmp.rows,
      }),
    };
  }

  function showResult(cmp) {
    syncCopyButton(false, true);
    copyResult.hidden = false;
    copyResult.replaceChildren(
      h("h3", {}, "복사 완료 시간"),
      experienceTable(
        "전송 속도별 복사 시간",
        h(
          "table",
          { class: "svc-table", "data-table": "storage" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", { scope: "col" }, "전송 속도"),
              h("th", { scope: "col" }, "복사 시간 (가상)"),
              h("th", { scope: "col" }, "가장 느린 속도 대비"),
              h("th", { scope: "col" }, "근거"),
            ),
          ),
          h(
            "tbody",
            {},
            cmp.rows.map((r) =>
              h(
                "tr",
                { "data-speed": String(r.speedMBps) },
                h("th", { scope: "row" }, mbps(r.speedMBps)),
                h(
                  "td",
                  {
                    class: "mono",
                    "data-seconds": r.refused ? "" : r.seconds.toFixed(1),
                  },
                  r.refused ? "용량 부족" : `${r.seconds.toFixed(1)}초`,
                ),
                h(
                  "td",
                  {},
                  r.refused
                    ? "—"
                    : r.savedVsSlowest > 0
                      ? `${r.savedVsSlowest.toFixed(1)}초 단축`
                      : "기준",
                ),
                h("td", {}, evTag("Illustrative")),
              ),
            ),
          ),
        ),
      ),
      h(
        "p",
        { class: "small muted" },
        `복사 시간 = 크기 ÷ 속도 (${size().gb}GB = ${(size().gb * 1000).toLocaleString("en-US")}MB). 실제 전송은 파일 개수·크기, 발열, 연결 방식에 따라 일정하지 않을 수 있습니다.`,
      ),
    );
  }

  function drawCopyCtl() {
    copyCtl.replaceChildren(
      h(
        "div",
        { class: "ctl" },
        h("span", { class: "ctl-label" }, "옮길 파일"),
        segmented({
          label: "옮길 파일",
          name: "copy-size",
          value: st.copy,
          options: s.copySizes.map((c) => ({
            value: c.id,
            label: [h("strong", {}, c.label), " ", h("small", {}, `${c.gb}GB`)],
          })),
          onChange: (v) => ((st.copy = v), save(), mountCopy()),
        }),
      ),
    );
    copyTransport.replaceChildren(
        h(
          "button",
          {
            type: "button",
            class: "btn primary",
            "data-action": "copy-run",
            onclick: () => {
              copyResult.hidden = true;
              copy.run();
              syncCopyButton(true);
              revealResult(copyStage);
            },
          },
          "복사 시작",
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn",
            "data-action": "copy-reset",
            onclick: () => {
              copyResult.hidden = true;
              copy.reset();
              syncCopyButton();
            },
          },
          "초기화",
        ),
    );
  }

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

  function drawEnough(cmp) {
    const choice = sv(ctx).choices.storage;
    const confirmed =
      JSON.stringify(choice?.lib) === JSON.stringify(st.lib) &&
      choice?.capacityGb === st.capacityGb;
    capacityChoice.replaceChildren(
      enoughPicker({
        name: "storage-cap",
        legend: "저장 용량",
        options: storageCapacities(ctx).map((c) => {
          const u = storageUsage(ctx.svc, st.lib, c);
          return {
            value: c,
            label: h(
              "span",
              {
                class: "storage-capacity-label",
                "data-status": u.full ? "over" : "ok",
              },
              h("strong", {}, capacityLabel(c)),
              h("small", {}, fillOutcome(c).text),
            ),
          };
        }),
        value: st.capacityGb,
        confirmed,
        onPick: pickCapacity,
        journey: { ctx, exp: "storage" },
      }),
    );
    speedChoice.replaceChildren(
      enoughPicker({
        name: "storage-speed",
        legend: "복사 시간",
        options: cmp.rows.map((r) => ({
          value: r.speedMBps,
          label: h(
            "span",
            {
              class: "storage-capacity-label",
              "data-status": r.refused ? "over" : "ok",
            },
            h("strong", {}, mbps(r.speedMBps)),
            h("small", {}, r.refused ? "용량 부족" : `${r.seconds.toFixed(1)}초 (가상)`),
          ),
        })),
        value:
          choice?.copy?.sizeGb === size().gb ? choice.copy.speedMBps : null,
        onPick: (speed) => {
          const prev = sv(ctx).choices.storage ?? {
            capacityGb: st.capacityGb,
            lib: [...st.lib],
          };
          sv(ctx).choices.storage = {
            ...prev,
            copy: {
              sizeGb: size().gb,
              speedMBps: speed,
              compared: [...s.speedsMBps],
            },
          };
          save();
        },
        journey: { ctx, exp: "storage" },
      }),
    );
  }

  page.append(
    experienceHeading("storage"),
    virtualBanner("파일 크기와 전송 속도는 가상 예시입니다."),
    h("h2", { class: "svc-step" }, "파일 담기"),
    h("div", { class: "storage-layout" }, fileBar, fillStage),
    h("h2", { class: "svc-step" }, "파일 옮기기"),
    copyCtl,
    moveStage,
    copyNote,
    copyResult,
    enoughSlot,
    h(
      "section",
      { class: "experience-evidence", "data-section": "units" },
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
  return () => {
    copy?.destroy();
    delete window.__simbly;
  };
}
