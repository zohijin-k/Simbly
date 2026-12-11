import { experienceTable } from "./experience-dialog.js";
import { fileWindowContent } from "../components/file-window.js";
import { taskIcon } from "./task-nav.js";
import { revealResult } from "../components/interaction.js";
import { copyComparison, storageUsage, capacityLabel } from "../../engine/experience.mjs";
import { h, segmented, evTag } from "../ui.js";
import { save } from "../store/index.js";
import { createCopyLanes } from "../components/copy-lanes.js";
import { sv, enoughPicker, gb, mbps } from "./common.js";
import { storageCapacities } from "./storage-model.js";
export function createStorageCopy({
  page, ctx, st, s, size, moveScene, moveTotal, moveVerdict, moveStage, copyStage, copyResult,
  copyTransport, copyNote, copyCtl, capacityChoice, speedChoice, fillOutcome, pickCapacity,
}) {
  let copyBlocked = false;
  // 10x keeps the demo short; real time lets the user sit through the actual (virtual) wait.
  let copyRealTime = false;
  const copySpeedToggle = h("button", {
    type: "button",
    class: "c-button c-button--text text s-storage__realtime",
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
  let copy = null;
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
          class: `c-workspace__window workspace-window s-storage__window storage-window-${file.id}`,
          role: "group",
          "aria-label": `옮길 파일 ${file.label}`,
          "data-front": "true",
        },
        h(
          "div",
          { class: "c-workspace__window-bar" },
          h(
            "span",
            { class: "c-workspace__raise storage-move-title" },
            taskIcon(
              { photos: "photo", video: "video", game: "game" }[file.id] ??
                "code",
            ),
            h("span", { class: "storage-window-title" }, file.label),
          ),
        ),
        fileWindowContent(file.id),
        h("p", { class: "s-storage__file-caption" }, `${file.gb}GB`),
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
    copyTransport.querySelector(".c-copy__copy-clock")?.remove();
    copyTransport.append(copySpeedToggle, copyStage.querySelector(".c-copy__copy-clock"));
    const u = storageUsage(ctx.svc, st.lib, st.capacityGb);
    copyNote.textContent = cmp.jobs[0].refused
      ? `공간 부족 · 남은 ${gb(u.freeGb.value)} / 파일 ${size().gb}GB`
      : `${size().gb}GB 파일 · 동일 조건`;
    drawEnough(cmp);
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
          { class: "c-svc-table", "data-table": "storage" },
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
                    class: "c-text--mono",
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
        { class: "c-text--small c-text--muted muted" },
        `복사 시간 = 크기 ÷ 속도 (${size().gb}GB = ${(size().gb * 1000).toLocaleString("en-US")}MB). 실제 전송은 파일 개수·크기, 발열, 연결 방식에 따라 일정하지 않을 수 있습니다.`,
      ),
    );
  }

  function drawCopyCtl() {
    copyCtl.replaceChildren(
      h(
        "div",
        { class: "c-ctl" },
        h("span", { class: "c-ctl-label" }, "옮길 파일"),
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
            class: "c-button c-button--primary",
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
            class: "c-button",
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
                class: "s-storage__capacity-label",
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
              class: "s-storage__capacity-label",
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

  const destroy = () => copy?.destroy();
  return { drawCopyCtl, mountCopy, destroy };
}
