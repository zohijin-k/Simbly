import { createGpuResults, describeGpuLane } from "./gpu-results.js";
import { createGpuControls, L } from "./gpu-controls.js";
import { createGpuSteps } from "./gpu-steps.js";
import { sceneHints } from "./gpu-layout.js";
import { experienceHeading } from "./experience-heading.js";
import { experienceDialog } from "./experience-dialog.js";
import { specGuide } from "../components/spec-guide.js";
import { createGpuDemoLog } from "../components/gpu-demo.js";
// GPU Experience Studio, run on the v3 Frame Experience Engine. "단계로 찾기" (default) shows one condition at a
// time and stores the last step the user called 괜찮음. "직접 비교" keeps the side-by-side lanes with one shared
// input log and the per-lane settings, and stores nothing.
import { gpuComparisonAxis, gpuCondition } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { createFrameLanes } from "../components/frame-lanes.js";
import { sv, virtualBanner, nextLinks, evidenceList, howItWorksToggle } from "./common.js";

let sceneChoice = "game";
// "작동 원리" (refresh timeline under each scene): session-only, like the scene choice.
let howOn = false;

/** @param {HTMLElement} page @param {import("../../engine/service/types.d.ts").ServiceContext} ctx */
export function gpuStudio(page, ctx) {
  const st = sv(ctx).gpu;
  const g = ctx.svc.gpu;
  const latencyOk = ctx.validation["frame.inputLatency"]?.status === "pass";
  const stage = h("div", {
    class: "svc-stage frame-stage",
    "data-stage": "gpu",
  });
  const demoStatus = h(
    "p",
    { class: "scene-gesture gpu-drag-cue", hidden: true },
    "같은 움직임으로 비교 중",
  );
  const liveDiagnostics = h("div", { class: "gpu-live-diagnostics" });
  let demoRunning = false;
  function syncDemoButton() {
    const demo = transport.querySelector('[data-action="demo"]');
    demo.textContent = demoRunning ? "직접 움직이기" : "움직임 보기";
    demoStatus.hidden = !demoRunning || (howOn && !stepping());
    stage.dataset.demo = String(demoRunning);
  }
  const editors = h("div", { class: "svc-lane-editors" });
  const pairSlot = h("div", { class: "ctl" });
  const modeSlot = h("div", { class: "ctl gpu-mode" });
  const viewSlot = h("div", { class: "ctl gpu-view" });
  // Keep the scene switch and replay status below the scenes.
  const sceneSlot = h("div", { class: "gpu-scene" });
  const swatch = (kind) => h("span", { class: "how-swatch", "data-kind": kind, "aria-hidden": "true" });
  const howLegend = h(
    "p",
    { class: "how-legend", hidden: !howOn },
    swatch("new"),
    "새 장면",
    swatch("repeat"),
    "같은 장면 반복",
    swatch("input"),
    "입력 → 반영",
  );
  const sceneRow = h("div", { class: "gpu-scene-row" }, demoStatus, howLegend, sceneSlot);
  const seqBar = h("div", { class: "seq-bar" });
  const limits = h("p", {
    class: "svc-limits small",
    "data-limits": "",
    hidden: true,
    "aria-live": "polite",
  });
  const numbers = h("div", { class: "svc-result", "data-result": "gpu" });
  const fullLimits = h("p", { class: "small muted" });
  const enoughSlot = h("div", { class: "experience-criterion" });
  let lanes = null;
  let cur = 0;
  let seqLog = null;
  let lastStats = null;
  let lastNumbersAt = 0;
  // The comparison item of the stored conditions; a custom set that changes several settings has none.
  const laneAxis = () => (st.pair !== "custom" ? st.pair : gpuComparisonAxis(st.lanes));
  // Each visit starts in "단계로 찾기"; only a custom multi-setting comparison opens in "직접 비교".
  let mode = laneAxis() === "custom" ? "direct" : "steps";
  const stepping = () => mode === "steps";
  const stepAxis = () => {
    const axis = laneAxis();
    return axis === "custom" ? "fps" : axis;
  };

  const conditions = () => st.lanes.map((l, i) => gpuCondition(ctx.svc, l, i));
  // Conditions on screen now: the open step, the side-by-side lanes, or one lane of them.
  const shownConditions = () =>
    stepping()
      ? [gpuCondition(ctx.svc, steps.lane())]
      : st.view === "side"
        ? conditions()
        : [conditions()[cur]];

  function onUpdate(s) {
    lastStats = s;
    ctx.state.lastFrame = { conditions: stepping() ? shownConditions() : conditions(), stats: s, view: st.view };
    const hz = s.display?.hz;
    // In "단계로 찾기" only answered steps are named, so the open step's numbers stay hidden.
    const listed = stepping() ? steps.revealed().map((r) => r.lane) : st.lanes;
    const over = hz ? listed.filter((l) => l.fps > hz * 1.02) : [];
    limits.dataset.hz = hz ? String(Math.round(hz)) : "";
    limits.dataset.limited = String(
      over.length > 0 || Boolean(s.browser?.degraded),
    );
    fullLimits.textContent = [
      !hz
        ? "화면·브라우저 한계 확인 중…"
        : over.length
          ? `화면 한계: 이 화면은 초당 약 ${Math.round(hz)}번만 새로 그려 ${over.map((l) => `${l.fps} fps`).join(", ")} 조건의 차이를 볼 수 없습니다.`
          : `화면 한계 확인: 이 화면(약 ${Math.round(hz)} Hz)에서 모든 조건의 프레임을 표시할 수 있습니다.`,
      // A rate that does not divide the refresh rate is shown with alternating 1- and 2-refresh frames (display limit, not the condition).
      ...(hz
        ? listed
            .filter(
              (l, k, a) =>
                l.fps < hz * 0.98 &&
                Math.abs(hz / l.fps - Math.round(hz / l.fps)) > 0.1 &&
                a.findIndex((x) => x.fps === l.fps) === k,
            )
            .map(
              (l) =>
                `${l.fps} fps는 이 화면에서 갱신 1번·2번이 번갈아 쓰여 ‘일정’ 조건도 조금 고르지 않게 보일 수 있습니다.`,
            )
        : []),
      s.browser?.degraded ? s.browser.message : null,
      s.selfLoadWarning,
    ]
      .filter(Boolean)
      .join(" ");
    const warnings = [
      s.browser?.degraded ? s.browser.message : null,
      s.selfLoadWarning,
    ].filter(Boolean);
    limits.hidden = warnings.length === 0;
    limits.textContent = warnings.join(" ");
    if (performance.now() - lastNumbersAt > 900) renderNumbers();
    // After this refresh has finished: a step the screen cannot show is skipped (the scene is remounted).
    if (stepping() && hz) queueMicrotask(() => stepping() && steps.setHz(hz, s.display.samples));
  }

  const { renderNumbers, laneDescription, renderEnough } = createGpuResults({
    ctx, st, numbers, enoughSlot,
    state: {
      get lastNumbersAt() { return lastNumbersAt; },
      set lastNumbersAt(value) { lastNumbersAt = value; },
      get lastStats() { return lastStats; },
      get cur() { return cur; },
      get stepping() { return stepping(); },
      get steps() { return steps; },
    },
  });

  function mount(initialLog = null) {
    if (!initialLog) demoRunning = false;
    lanes?.destroy();
    stage.replaceChildren();
    if (stepping() && steps.axis !== stepAxis()) steps.enter(stepAxis());
    stage.dataset.mode = mode;
    lastStats = null;
    lanes = createFrameLanes(stage, {
      sceneStyle: sceneChoice,
      // The timeline notes carry frame numbers, so "작동 원리" belongs to "직접 비교".
      timing: howOn && !stepping(),
      onInput: (event) => {
        if (event.kind !== "look" && event.kind !== "axes") return;
        stage.dataset.interacted = "true";
        if (stepping()) steps.moved();
      },
      onReplayEnd: () => {
        demoRunning = false;
        syncDemoButton();
      },
      conditions: shownConditions(),
      seed: 11,
      detailsStats: true,
      showLaneWarnings: false,
      latencyValidated: latencyOk,
      onUpdate,
      initialLog,
      big: stepping() || st.view === "sequential",
    });
    stage.dataset.scene = sceneChoice;
    stage.append(sceneRow);
    stage.dataset.interacted = "false";
    /** @type {NodeListOf<HTMLElement>} */ (stage.querySelectorAll(".lane")).forEach((node, i) => {
      const index = st.view === "side" ? i : cur;
      const step = stepping() ? steps.caption() : null;
      const description = step ?? laneDescription(st.lanes[index]);
      if (step?.label) node.querySelector("canvas.scene").setAttribute("aria-label", step.label);
      const id = step ? step.id : `${L[index]} 화면`;
      node
        .querySelector(".lane-cap")
        .replaceChildren(
          ...(id ? [h("span", { class: "gpu-lane-id" }, id)] : []),
          h(
            "div",
            { class: "gpu-lane-description" },
            h("strong", {}, description.title),
            h("span", {}, description.detail),
          ),
          // The timeline note carries frame numbers: "단계로 찾기" leaves it out of the page.
          ...(step ? [] : [lanes.timingFor(i)]),
        );
      node.querySelector(".lane-media").append(...sceneHints());
      // Only a criterion found in "단계로 찾기" is marked; "직접 비교" has no chosen side.
      node.dataset.chosen = String(Boolean(step?.chosen));
    });
    // The live display interval would give away the open step's frame rate, so it joins the page once answered.
    const diagnostics = [...stage.querySelectorAll(".lane-diagnostics")];
    diagnostics.forEach((node) => node.remove());
    liveDiagnostics.replaceChildren(...(stepping() && steps.asking() ? [] : diagnostics));
    syncDemoButton();
    syncMode();
    if (!stepping() && st.view === "sequential") {
      renderSeq();
      stage.querySelector(".lane-cap").append(seqBar);
    }
    renderNumbers();
    renderEnough();
  }

  const { renderSeq, renderPair, renderMode, renderEditors, renderScene, renderView } = createGpuControls({
    st, g, seqBar, pairSlot, modeSlot, editors, sceneSlot, viewSlot, mount,
    state: {
      get cur() { return cur; },
      set cur(value) { cur = value; },
      get seqLog() { return seqLog; },
      set seqLog(value) { seqLog = value; },
      get demoRunning() { return demoRunning; },
      set demoRunning(value) { demoRunning = value; },
      get sceneChoice() { return sceneChoice; },
      set sceneChoice(value) { sceneChoice = value; },
      get lanes() { return lanes; },
      get mode() { return mode; },
      set mode(value) { mode = value; },
      get stepAxis() { return stepAxis(); },
    },
  });

  const transport = h(
    "div",
    {
      class: "transport gpu-play-controls",
      role: "toolbar",
      "aria-label": "움직임 조작",
    },
    h(
      "button",
      {
        type: "button",
        class: "btn primary",
        "data-action": "demo",
        onclick: () => {
          if (demoRunning) {
            demoRunning = false;
            seqLog = null;
            mount();
          } else {
            demoRunning = true;
            seqLog = !stepping() && st.view === "sequential" ? createGpuDemoLog() : null;
            mount(createGpuDemoLog());
            if (stepping()) steps.moved();
          }
        },
      },
      "움직임 보기",
    ),
    h(
      "button",
      {
        type: "button",
        class: "btn text",
        "data-action": "reset",
        onclick: () => {
          demoRunning = false;
          seqLog = null;
          if (stepping()) steps.restart();
          mount();
        },
      },
      "처음으로",
    ),
  );
  const resetButton = /** @type {HTMLElement} */ (transport.querySelector('[data-action="reset"]'));
  const steps = createGpuSteps({
    ctx,
    describe: describeGpuLane,
    restartButton: resetButton,
    remount: () => {
      demoRunning = false;
      seqLog = null;
      mount();
    },
  });
  const settings = experienceDialog(
    { id: "gpu-conditions", title: "프레임과 입력 지연 설정", label: "프레임·지연 설정" },
    editors,
  );
  const evidence = experienceDialog(
    { id: "gpu-evidence", title: "프레임 간격과 근거", label: "측정과 근거" },
    h("section", { class: "experience-diagnostics" }, numbers, fullLimits, liveDiagnostics),
    evidenceList(
      ctx,
      g.evidence,
      [
        "장면·프레임 계획·입력 적용은 v3 Frame Experience Engine(simbly-frame-0.2.0)을 그대로 씁니다.",
        "화면 주사율보다 높은 프레임은 표시할 수 없으며, 그런 조건에는 ‘이 화면에서 볼 수 없음’을 표시합니다.",
        latencyOk
          ? "브라우저 입력→화면 갱신 측정은 검증을 통과했습니다."
          : "브라우저에서 잰 입력→화면 갱신 값은 사전 등록 검증(EVP-1 V6)을 통과하지 못해 검증된 값으로 쓰지 않습니다. 실제 입력→빛은 측정하지 못했습니다(미확인).",
      ],
      { inline: true },
    ),
    specGuide("gpu", { inline: true }),
    nextLinks("gpu"),
  );
  page.append(
    experienceHeading("gpu"),
    virtualBanner(
      "움직임을 가정한 조건입니다. 특정 그래픽 칩의 실제 성능이 아닙니다.",
    ),
    h("div", { class: "controls" }, pairSlot, modeSlot, viewSlot),
    transport,
    stage,
    limits,
    h(
      "div",
      { class: "experience-detail-actions" },
      howItWorksToggle({
        on: howOn,
        onChange: (on) => {
          howOn = on;
          howLegend.hidden = !on;
          demoStatus.hidden = on || !demoRunning;
          lanes?.setTiming(on);
        },
      }),
      settings.button,
      evidence.button,
      settings.dialog,
      evidence.dialog,
    ),
    enoughSlot,
  );
  const how = /** @type {HTMLElement} */ (page.querySelector(".how-toggle"));
  // "단계로 찾기" hides what would show the open step's numbers or belongs to the side-by-side lanes.
  function syncMode() {
    resetButton.textContent = stepping() ? "다시 시작" : "처음으로";
    viewSlot.hidden = settings.button.hidden = how.hidden = stepping();
    howLegend.hidden = stepping() || !howOn;
  }
  renderPair();
  renderMode();
  renderScene();
  renderView();
  renderEditors();
  mount();
  return () => {
    lanes?.destroy();
  };
}
