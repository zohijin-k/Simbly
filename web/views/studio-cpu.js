import { experienceHeading } from "./experience-heading.js";
import { experienceDialog, experienceTable } from "./experience-dialog.js";
import { specGuide } from "../components/spec-guide.js";
// CPU Experience Studio: the same batch of 32 photos is corrected and exported on virtual processors (1.0x · 1.5x · 2.0x).
// Each engine tile is one photo; the engine timeline (4 photos at a time) is the only source of timing.
// "단계로 찾기" (default) runs one processor at a time and stores the last step the user called 괜찮음.
// "직접 비교" keeps the conditions running side by side and stores nothing.
import { cpuComparison } from "../../engine/experience.mjs";
import { h, segmented, transport, toast, evTag } from "../ui.js";
import { save } from "../store/index.js";
import { createRenderLanes } from "../components/render-lanes.js";
import {
  sv,
  virtualBanner,
  nextLinks,
  evidenceList,
  mult,
  num,
  howItWorksToggle,
} from "./common.js";
import { cpuLaneSpecs, CPU_MODE_TEXT } from "./rows.js";
import { createCpuSteps } from "./cpu-steps.js";

// "작동 원리" stays on for this session only, like the GPU scene choice; it is not part of the saved state.
let howOn = false;

/** @param {HTMLElement} page @param {import("../../engine/service/types.d.ts").ServiceContext} ctx */
export function cpuStudio(page, ctx) {
  const st = sv(ctx).cpu;
  const cfg = ctx.svc.cpu;
  const stage = h("div", { class: "svc-stage", "data-stage": "cpu" });
  const resultBox = h("div", {
    class: "svc-result",
    "data-result": "cpu",
    hidden: true,
  });
  // Keep the live output as one text update, without typography wrappers.
  const completion = h("samp", {
    class: "sr",
    "aria-live": "polite",
    "aria-atomic": "true",
    "data-cpu-completion": "",
  });
  const criterionSlot = h("div", { class: "experience-criterion" });
  const condBox = h("div", { class: "ctl" });
  let lanes = null;
  // Each visit starts in "단계로 찾기".
  let mode = "steps";
  const stepping = () => mode === "steps";

  const sel = () => cfg.multipliers.filter((m) => st.multipliers.includes(m));
  // Photo-correction depth shown for the existing complexity ids (saved data keeps the ids).
  const DEPTH = { simple: "기본", normal: "보통", detailed: "정밀" };
  const laneTitle = (m) => (m === 1 ? "기준 속도" : `${m}배 빠른 처리`);
  // "단계로 찾기" shows one lane; its title is the step number until the step is answered.
  const photoLanes = () =>
    stepping()
      ? cpuLaneSpecs(ctx, [steps.multiplier()], st.complexity).map((l) => ({
          ...l,
          title: steps.title(),
          subtitle: "가상 처리 속도",
        }))
      : cpuLaneSpecs(ctx, sel(), st.complexity).map((l, i) => ({
          ...l,
          title: laneTitle(sel()[i]),
          subtitle: "가상 처리 속도",
        }));
  // The core schedule draws the planned time axis, so "작동 원리" belongs to "직접 비교".
  const view = () => (howOn && !stepping() ? "cores" : "photos");

  function mount() {
    lanes?.destroy();
    stage.replaceChildren();
    completion.textContent = "";
    if (stepping()) steps.sync();
    stage.dataset.mode = mode;
    lanes = createRenderLanes(stage, {
      secondUnit: "초",
      lanes: photoLanes(),
      headingLevel: 2,
      idlePreview: true,
      scene: "photos",
      progressText: (done, total) =>
        done ? `사진 ${done}/${total}장 내보냄` : `보정 전 사진 ${total}장`,
      modeText: CPU_MODE_TEXT,
      onFinish,
      view: view(),
    });
    lanes.setView(view());
    renderResult();
    renderCriterion();
    ctrl.sync("idle");
    syncMode();
  }

  // The criterion comes from "단계로 찾기" only. "직접 비교" runs the conditions together and saves nothing.
  const directNote = h(
    "p",
    { class: "small muted", "data-direct-note": "" },
    "직접 비교에서는 기준을 저장하지 않습니다. 기준은 ‘단계로 찾기’에서 정합니다.",
  );
  function renderCriterion() {
    const next = stepping() ? steps.el : directNote;
    if (criterionSlot.firstChild !== next) criterionSlot.replaceChildren(next);
    if (stepping()) steps.render();
  }

  function onFinish() {
    st.runs += 1;
    save();
    ctrl.sync("done");
    if (stepping()) {
      // One notice per step: its own completion time.
      const step = steps.stepLabel();
      const m = steps.multiplier();
      steps.finished();
      renderResult();
      completion.textContent = `${step ? `${step} ` : ""}사진 내보내기 완료. ${steps.seconds(m).toFixed(2)}초`;
      return;
    }
    const rows = renderResult(true);
    const times = rows.map((r) => `${laneTitle(r.multiplier)} ${r.seconds.toFixed(2)}초`);
    completion.textContent = `사진 내보내기 완료. ${times.join(", ")}`;
  }

  /** Rows of the finished times. "단계로 찾기" lists only steps that have run, so an open step shows no time. */
  function resultRows() {
    const listed = stepping() ? steps.revealed() : sel();
    if (!listed.length) return [];
    // The engine compares at least two conditions; a single listed step is compared with itself.
    const cmp = cpuComparison(ctx.svc, {
      complexity: st.complexity,
      multipliers: listed.length >= 2 ? listed : [listed[0], listed[0]],
    });
    return cmp.rows.slice(0, listed.length);
  }

  function renderResult(finished = false) {
    const rows = resultRows();
    resultBox.hidden = stepping() ? rows.length === 0 : !finished;
    resultBox.replaceChildren(
      h("h3", {}, "사진 32장 내보내기 시간"),
      experienceTable(
        "CPU 조건별 완료 시간",
        h(
          "table",
          { class: "svc-table", "data-table": "cpu" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", { scope: "col" }, "조건"),
              h("th", { scope: "col" }, "완료 시간"),
              h("th", { scope: "col" }, "가장 느린 조건 대비"),
              h("th", { scope: "col" }, "줄어든 시간"),
              h("th", { scope: "col" }, "근거"),
            ),
          ),
          h(
            "tbody",
            {},
            rows.map((r) =>
              h(
                "tr",
                { "data-mult": String(r.multiplier) },
                h("th", { scope: "row" }, `가상 처리량 ${mult(r.multiplier)}`),
                h(
                  "td",
                  { class: "mono", "data-seconds": r.seconds.toFixed(2) },
                  `${r.seconds.toFixed(2)}초`,
                ),
                h(
                  "td",
                  {},
                  r.speedupVsSlowest === 1
                    ? "기준"
                    : `${num(r.speedupVsSlowest, 2)}배 빠름`,
                ),
                h(
                  "td",
                  {},
                  r.savedVsSlowest > 0
                    ? `${r.savedVsSlowest.toFixed(2)}초 단축`
                    : "—",
                ),
                h("td", {}, evTag(r.class)),
              ),
            ),
          ),
        ),
      ),
      h(
        "p",
        { class: "small muted" },
        "모든 조건에서 같은 사진 32장을 같은 보정으로 처리했습니다.",
      ),
    );
    return rows;
  }

  function renderCond() {
    condBox.replaceChildren(
      h("span", { class: "ctl-label" }, "비교할 처리 성능 조건 (2개 이상)"),
      h(
        "div",
        { class: "svc-checks", role: "group", "aria-label": "비교할 조건" },
        cfg.multipliers.map((m) => {
          const input = h("input", {
            type: "checkbox",
            checked: st.multipliers.includes(m),
            "data-mult": String(m),
          });
          input.addEventListener("change", () => {
            const next = input.checked
              ? [...st.multipliers, m]
              : st.multipliers.filter((x) => x !== m);
            if (cfg.multipliers.filter((x) => next.includes(x)).length < 2) {
              input.checked = true;
              toast("두 개 이상의 조건을 비교합니다.");
              return;
            }
            st.multipliers = next;
            save();
            mount();
          });
          return h("label", { class: "svc-check" }, input, ` ${mult(m)}`);
        }),
      ),
    );
  }

  const ctrl = transport({
    singleAction: true,
    runLabel: "사진 32장 내보내기",
    doneLabel: () => (stepping() ? "다시 내보내기" : "다시 비교하기"),
    onRun: () => {
      completion.textContent = "";
      if (!stepping()) resultBox.hidden = true;
      lanes.run();
    },
    onPause: () => (lanes.running ? lanes.pause() : (lanes.resume(), false)),
    onReset: () => {
      if (stepping()) {
        steps.restart();
        mount();
        return;
      }
      lanes.reset();
      completion.textContent = "";
      resultBox.hidden = true;
    },
  });
  const resetButton = /** @type {HTMLElement} */ (ctrl.el.querySelector('[data-action="reset"]'));
  const steps = createCpuSteps({ ctx, laneTitle, restartButton: resetButton, remount: mount });

  const settings = experienceDialog(
    { id: "cpu-conditions", title: "비교 조건 변경", compact: true },
    condBox,
  );
  const evidence = experienceDialog(
    { id: "cpu-evidence", title: "완료 시간과 근거" },
    h(
      "section",
      { class: "experience-result-slot" },
      resultBox,
      h("p", { class: "experience-result-placeholder" }, "내보내기를 마치면 완료 시간이 여기에 표시됩니다."),
    ),
    evidenceList(
      ctx,
      cfg.evidence,
      [
        "작업 진행은 Simbly 2.0의 이산 사건 엔진(simbly-sim-0.1.0, 해시 고정)이 계산한 조각별 시작·종료 시각을 그대로 재생합니다.",
      ],
      { inline: true },
    ),
    // Photo used by the export scene; source and license are recorded in assets/work-scenes/credits.json.
    h(
      "p",
      { class: "small muted" },
      "예시 사진 · ",
      h(
        "a",
        {
          href: "https://www.pexels.com/photo/scenic-view-of-mountains-1095817/",
          target: "_blank",
          rel: "noopener noreferrer",
        },
        "Mark Burnett / Pexels",
      ),
    ),
    specGuide("cpu", { inline: true }),
    nextLinks("cpu"),
  );
  const complexity = segmented({
    label: "보정 수준",
    name: "complexity",
    className: "experience-switch",
    value: st.complexity,
    options: cfg.complexity.map((c) => ({
      value: c.id,
      label: DEPTH[c.id] ?? c.label,
    })),
    onChange: (value) => {
      st.complexity = value;
      save();
      mount();
    },
  });
  const modeSwitch = segmented({
    label: "기준을 찾는 방식",
    name: "cpu-mode",
    className: "experience-switch",
    value: mode,
    options: [
      { value: "steps", label: "단계로 찾기" },
      { value: "direct", label: "직접 비교" },
    ],
    onChange: (value) => {
      mode = value;
      mount();
    },
  });
  page.append(
    experienceHeading("cpu"),
    virtualBanner(
      "같은 사진 보정 작업의 처리 속도를 가정한 비교입니다. 특정 칩의 실제 속도는 아닙니다.",
    ),
    h(
      "div",
      { class: "controls" },
      h(
        "div",
        { class: "ctl" },
        h("span", { class: "ctl-label" }, "보정 수준"),
        complexity,
      ),
      h("div", { class: "ctl" }, h("span", { class: "ctl-label" }, "방식"), modeSwitch),
    ),
    ctrl.el,
    stage,
    completion,
    h(
      "div",
      { class: "experience-detail-actions" },
      howItWorksToggle({
        on: howOn,
        onChange: (on) => {
          howOn = on;
          lanes?.setView(view());
        },
      }),
      settings.button,
      evidence.button,
      settings.dialog,
      evidence.dialog,
    ),
    criterionSlot,
  );
  const how = /** @type {HTMLElement} */ (page.querySelector(".how-toggle"));
  // "단계로 찾기" hides what would show an open step's time or belongs to the side-by-side lanes.
  function syncMode() {
    resetButton.textContent = stepping() ? "다시 시작" : "초기화";
    settings.button.hidden = how.hidden = stepping();
  }
  renderCond();
  mount();
  return () => {
    lanes?.destroy();
  };
}
