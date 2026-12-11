import { createGpuResults } from "./gpu-results.js";
import { createGpuControls, L } from "./gpu-controls.js";
import { experienceHeading } from "./experience-heading.js";
import { experienceDialog } from "./experience-dialog.js";
import { specGuide } from "../components/spec-guide.js";
import { createGpuDemoLog } from "../components/gpu-demo.js";
// GPU Experience Studio: frame rate, frame pacing and added input latency set independently per lane,
// run on the v3 Frame Experience Engine with one shared input log (synchronized). Side-by-side or one at a time.
import { gpuCondition } from "../../engine/experience.mjs";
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
    class: "c-svc-stage c-frame__frame-stage frame-stage",
    "data-stage": "gpu",
  });
  const gestureText = h(
    "p",
    { id: "gpu-drag-help" },
    "장면을 누른 채 좌우로 움직이세요",
  );
  const gestureHint = h(
    "div",
    { class: "s-gpu__scene-gesture s-gpu__drag-cue" },
    h("span", { "aria-hidden": "true" }, "↔"),
    gestureText,
  );
  const liveDiagnostics = h("div", { class: "s-gpu__live-diagnostics" });
  let demoRunning = false;
  function syncDemoButton() {
    const demo = transport.querySelector('[data-action="demo"]');
    demo.textContent = demoRunning ? "직접 움직이기" : "움직임 보기";
    gestureText.textContent = demoRunning
      ? "같은 움직임으로 비교 중"
      : "장면을 누른 채 좌우로 움직이세요";
    stage.dataset.demo = String(demoRunning);
  }
  const editors = h("div", { class: "s-gpu__svc-lane-editors" });
  const pairSlot = h("div", { class: "c-ctl" });
  const viewSlot = h("div", { class: "c-ctl s-gpu__view" });
  // The scene switch sits with the drag hint under the scenes, so the right column keeps its height.
  const sceneSlot = h("div", { class: "s-gpu__scene" });
  // In "작동 원리" the drag hint gives way to the timeline legend (same row, same height).
  const swatch = (kind) => h("span", { class: "c-how-swatch", "data-kind": kind, "aria-hidden": "true" });
  const howLegend = h(
    "p",
    { class: "c-how-legend", hidden: !howOn },
    swatch("new"),
    "새 장면",
    swatch("repeat"),
    "같은 장면 반복",
    swatch("input"),
    "입력 → 반영",
  );
  gestureHint.hidden = howOn;
  const sceneRow = h("div", { class: "s-gpu__scene-row" }, gestureHint, howLegend, sceneSlot);
  const seqBar = h("div", { class: "s-gpu__seq-bar" });
  const limits = h("p", {
    class: "c-svc-limits c-text--small",
    "data-limits": "",
    hidden: true,
    "aria-live": "polite",
  });
  const numbers = h("div", { class: "c-svc-result", "data-result": "gpu" });
  const fullLimits = h("p", { class: "c-text--small c-text--muted muted" });
  const enoughSlot = h("div", { class: "c-experience-criterion" });
  let lanes = null;
  let cur = 0;
  let seqLog = null;
  let lastStats = null;
  let lastNumbersAt = 0;

  const conditions = () => st.lanes.map((l, i) => gpuCondition(ctx.svc, l, i));

  function onUpdate(s) {
    lastStats = s;
    ctx.state.lastFrame = { conditions: conditions(), stats: s, view: st.view };
    const hz = s.display?.hz;
    const over = hz ? st.lanes.filter((l) => l.fps > hz * 1.02) : [];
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
        ? st.lanes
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
      over.length
        ? `이 화면에서는 ${over.map((l) => `${l.fps} fps`).join(", ")} 차이를 모두 볼 수 없습니다.`
        : null,
      s.browser?.degraded ? s.browser.message : null,
      s.selfLoadWarning,
    ].filter(Boolean);
    limits.hidden = warnings.length === 0;
    limits.textContent = warnings.join(" ");
    if (performance.now() - lastNumbersAt > 900) renderNumbers();
  }

  const { renderNumbers, laneDescription, renderEnough } = createGpuResults({
    ctx, st, numbers, enoughSlot, stage,
    state: {
      get lastNumbersAt() { return lastNumbersAt; },
      set lastNumbersAt(value) { lastNumbersAt = value; },
      get lastStats() { return lastStats; },
      get cur() { return cur; },
    },
  });

  function mount(initialLog = null) {
    if (!initialLog) demoRunning = false;
    lanes?.destroy();
    stage.replaceChildren();
    const conds = conditions();
    lastStats = null;
    lanes = createFrameLanes(stage, {
      sceneStyle: sceneChoice,
      timing: howOn,
      onInput: (event) => {
        if (event.kind !== "look" && event.kind !== "axes") return;
        stage.dataset.interacted = "true";
      },
      onReplayEnd: () => {
        demoRunning = false;
        syncDemoButton();
      },
      conditions: st.view === "side" ? conds : [conds[cur]],
      seed: 11,
      detailsStats: true,
      latencyValidated: latencyOk,
      onUpdate,
      initialLog,
      big: st.view === "sequential",
    });
    stage.dataset.scene = sceneChoice;
    stage.append(sceneRow);
    stage.dataset.interacted = "false";
    const hand = () => {
      const ns = "http://www.w3.org/2000/svg";
      const icon = document.createElementNS(ns, "svg");
      for (const [key, value] of Object.entries({
        viewBox: "0 0 32 32",
        width: "32",
        height: "32",
        "aria-hidden": "true",
      }))
        icon.setAttribute(key, value);
      const path = document.createElementNS(ns, "path");
      for (const [key, value] of Object.entries({
        d: "M12 16V6a3 3 0 0 1 6 0v8l2-1 3 2 3 1v7c0 5-3 7-7 7-3 0-5-1-7-4l-6-8a2 2 0 0 1 3-3l3 3",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      }))
        path.setAttribute(key, value);
      icon.append(path);
      return icon;
    };
    /** @type {NodeListOf<HTMLElement>} */ (stage.querySelectorAll(".c-frame__lane")).forEach((node, i) => {
      const index = st.view === "side" ? i : cur;
      const description = laneDescription(st.lanes[index]);
      node
        .querySelector(".c-frame__lane-cap")
        .replaceChildren(
          h("span", { class: "s-gpu__lane-id" }, `${L[index]} 화면`),
          h(
            "div",
            { class: "s-gpu__lane-description" },
            h("strong", {}, description.title),
            h("span", {}, description.detail),
          ),
          lanes.timingFor(i),
        );
      node
        .querySelector("canvas")
        .setAttribute("aria-describedby", "gpu-drag-help");
      node
        .querySelector(".c-frame__lane-media")
        .append(
          h(
            "div",
            { class: "s-gpu__scene-grab-hint", "aria-hidden": "true" },
            hand(),
            h("span", {}, "누른 채 좌우로"),
            h("span", { class: "s-gpu__grab-arrows" }, "↔"),
          ),
        );
      node.dataset.chosen = String(
        JSON.stringify(sv(ctx).choices.gpu?.lane) ===
          JSON.stringify(st.lanes[index]),
      );
    });
    liveDiagnostics.replaceChildren(
      ...stage.querySelectorAll(".c-frame__lane-diagnostics"),
    );
    syncDemoButton();
    if (st.view === "sequential") {
      renderSeq();
      stage.querySelector(".c-frame__lane-cap").append(seqBar);
    }
    renderNumbers();
    renderEnough();
  }

  const { renderSeq, renderPair, renderEditors, renderScene, renderView } = createGpuControls({
    st, g, seqBar, pairSlot, editors, sceneSlot, viewSlot, mount,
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
    },
  });

  const transport = h(
    "div",
    {
      class: "c-transport transport s-gpu__play-controls",
      role: "toolbar",
      "aria-label": "움직임 조작",
    },
    h(
      "button",
      {
        type: "button",
        class: "c-button c-button--primary",
        "data-action": "demo",
        onclick: () => {
          if (demoRunning) {
            demoRunning = false;
            seqLog = null;
            mount();
          } else {
            demoRunning = true;
            seqLog = st.view === "sequential" ? createGpuDemoLog() : null;
            mount(createGpuDemoLog());
          }
        },
      },
      "움직임 보기",
    ),
    h(
      "button",
      {
        type: "button",
        class: "c-button c-button--text text",
        "data-action": "reset",
        onclick: () => {
          demoRunning = false;
          seqLog = null;
          mount();
        },
      },
      "처음으로",
    ),
  );
  const settings = experienceDialog(
    { id: "gpu-conditions", title: "프레임과 입력 지연 설정", label: "프레임·지연 설정" },
    editors,
  );
  const evidence = experienceDialog(
    { id: "gpu-evidence", title: "프레임 간격과 근거", label: "측정과 근거" },
    h("section", { class: "c-experience-diagnostics" }, numbers, fullLimits, liveDiagnostics),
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
    h("div", { class: "l-controls" }, pairSlot, viewSlot),
    transport,
    stage,
    limits,
    h(
      "div",
      { class: "c-experience-detail-actions" },
      howItWorksToggle({
        on: howOn,
        onChange: (on) => {
          howOn = on;
          howLegend.hidden = !on;
          gestureHint.hidden = on;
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
  renderPair();
  renderScene();
  renderView();
  renderEditors();
  mount();
  return () => {
    lanes?.destroy();
  };
}
