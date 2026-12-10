import { experienceHeading } from "./experience-heading.js";
import { experienceDialog, experienceTable } from "./experience-dialog.js";
import { specGuide } from "../../components/service/spec-guide.js";
import { createGpuDemoLog } from "../../components/service/gpu-demo.js";
// GPU Experience Studio: frame rate, frame pacing and added input latency set independently per lane,
// run on the v3 Frame Experience Engine with one shared input log (synchronized). Side-by-side or one at a time.
import {
  gpuCondition,
  gpuComparison,
  gpuLaneLabel,
  inputFingerprint,
} from "../../../engine/experience.mjs";
import {
  h,
  segmented,
  toast,
  evTag,
  viewToggle,
  fmtMs,
  fmtPct,
} from "../../ui.js";
import { save } from "../../store.js";
import { createFrameLanes } from "../../components/frame-lanes.js";
import {
  sv,
  virtualBanner,
  enoughPicker,
  nextLinks,
  evidenceList,
  num,
  howItWorksToggle,
} from "./common.js";

const L = ["A", "B", "C"];
// The scene is a viewing choice, not a saved preference: it stays for this session only,
// so the stored GPU state keeps its existing shape.
const SCENES = [
  { value: "game", label: "게임" },
  { value: "landscape", label: "풍경" },
];
let sceneChoice = "game";
// "작동 원리" (refresh timeline under each scene): session-only, like the scene choice.
let howOn = false;

export function gpuStudio(page, ctx) {
  const st = sv(ctx).gpu;
  const g = ctx.svc.gpu;
  const latencyOk = ctx.validation["frame.inputLatency"]?.status === "pass";
  const stage = h("div", {
    class: "svc-stage frame-stage",
    "data-stage": "gpu",
  });
  const gestureText = h(
    "p",
    { id: "gpu-drag-help" },
    "장면을 누른 채 좌우로 움직이세요",
  );
  const gestureHint = h(
    "div",
    { class: "scene-gesture gpu-drag-cue" },
    h("span", { "aria-hidden": "true" }, "↔"),
    gestureText,
  );
  const liveDiagnostics = h("div", { class: "gpu-live-diagnostics" });
  let demoRunning = false;
  function syncDemoButton() {
    const demo = transport.querySelector('[data-action="demo"]');
    demo.textContent = demoRunning ? "직접 움직이기" : "움직임 보기";
    gestureText.textContent = demoRunning
      ? "같은 움직임으로 비교 중"
      : "장면을 누른 채 좌우로 움직이세요";
    stage.dataset.demo = String(demoRunning);
  }
  const editors = h("div", { class: "svc-lane-editors" });
  const pairSlot = h("div", { class: "ctl" });
  const viewSlot = h("div", { class: "ctl gpu-view" });
  // The scene switch sits with the drag hint under the scenes, so the right column keeps its height.
  const sceneSlot = h("div", { class: "gpu-scene" });
  // In "작동 원리" the drag hint gives way to the timeline legend (same row, same height).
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
  gestureHint.hidden = howOn;
  const sceneRow = h("div", { class: "gpu-scene-row" }, gestureHint, howLegend, sceneSlot);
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

  function renderNumbers() {
    lastNumbersAt = performance.now();
    const hz = lastStats?.display?.hz ?? null;
    const shown = st.view === "side" ? st.lanes : [st.lanes[cur]];
    const cmp = gpuComparison(
      ctx.svc,
      st.lanes.length >= 2 ? st.lanes : [...st.lanes, st.lanes[0]],
      { displayHz: hz },
    );
    const live = (i) => {
      if (!lastStats) return null;
      const idx = st.view === "side" ? i : i === cur ? 0 : -1;
      return idx >= 0 ? lastStats.lanes[idx]?.stats : null;
    };
    numbers.replaceChildren(
      h("h3", {}, "프레임 간격 비교"),
      experienceTable(
        "화면별 프레임 간격",
        h(
          "table",
          { class: "svc-table", "data-table": "gpu" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", { scope: "col" }, "조건"),
              h("th", { scope: "col" }, "평균 프레임 간격"),
              h("th", { scope: "col" }, "간격 흔들림"),
              h("th", { scope: "col" }, "긴 프레임 (10초)"),
              h("th", { scope: "col" }, "입력→프레임 (엔진)"),
              h("th", { scope: "col" }, "표시 간격 (이 브라우저)"),
            ),
          ),
          h(
            "tbody",
            {},
            st.lanes.map((l, i) => {
              const r = cmp.rows[i];
              const m = live(i);
              return h(
                "tr",
                {
                  "data-lane": String(i),
                  "data-interval": r.intervalMeanMs.value.toFixed(1),
                },
                h(
                  "th",
                  { scope: "row" },
                  `${L[i]} 화면`,
                  r.representable === false
                    ? h(
                        "span",
                        { class: "svc-warn-chip" },
                        " 이 화면에서 볼 수 없음",
                      )
                    : null,
                ),
                h(
                  "td",
                  { class: "mono" },
                  fmtMs(r.intervalMeanMs.value),
                  " ",
                  evTag("Illustrative"),
                ),
                h("td", { class: "mono" }, `±${num(r.intervalSdMs.value, 1)} ms`),
                h("td", { class: "mono" }, `${r.longFrames}회`),
                h(
                  "td",
                  {
                    class: "mono",
                    "data-input-ms": r.inputToFrameMedianMs.value.toFixed(0),
                  },
                  `${r.inputToFrameMedianMs.value.toFixed(0)} ms`,
                ),
                h(
                  "td",
                  { class: "mono" },
                  m
                    ? [
                        fmtMs(m.presentedIntervalMedianMs),
                        ` · 반복 ${fmtPct(m.repeatFraction, 0)} `,
                        evTag("Measured"),
                      ]
                    : shown.includes(l)
                      ? "측정 중"
                      : "이 조건을 보는 중이 아님",
                ),
              );
            }),
          ),
        ),
      ),
      h(
        "p",
        { class: "small muted" },
        "평균 간격·흔들림·긴 프레임·입력→프레임은 같은 조건과 같은 시드로 엔진이 계산한 값(예시)입니다. 입력→프레임은 입력이 반영된 첫 프레임이 완성되기까지의 엔진 시간이며 모니터·운영체제 지연은 포함하지 않습니다. 표시 간격은 이 브라우저의 화면 갱신 시각으로 잰 값(실측)이며 이 브라우저·이 화면에만 해당합니다.",
      ),
    );
  }

  function laneDescription(lane) {
    const varies = (key) => new Set(st.lanes.map((l) => l[key])).size > 1;
    const axis =
      st.pair === "custom"
        ? varies("fps")
          ? "fps"
          : varies("latencyMs")
            ? "latency"
            : "pacing"
        : st.pair;
    const pace = lane.pacing === "irregular" ? "간격 불규칙" : "간격 일정";
    const delay = lane.latencyMs
      ? `${lane.latencyMs / 1000}초 추가 지연`
      : "추가 지연 없음";
    return axis === "latency"
      ? { title: delay, detail: `초당 ${lane.fps}장 · ${pace}` }
      : axis === "pacing"
        ? {
            title:
              lane.pacing === "irregular" ? "불규칙한 간격" : "일정한 간격",
            detail: `초당 ${lane.fps}장 · ${delay}`,
          }
        : { title: `초당 ${lane.fps}장`, detail: `${pace} · ${delay}` };
  }

  function renderEnough() {
    const choice = sv(ctx).choices.gpu;
    enoughSlot.replaceChildren(
      enoughPicker({
        name: "gpu",
        legend: "편한 쪽 선택",
        options: st.lanes.map((l, i) => ({
          value: l,
          label: `${L[i]} · ${laneDescription(l).title}`,
        })),
        value: choice?.lane ?? null,
        onPick: (lane) => {
          sv(ctx).choices.gpu = {
            lane,
            compared: st.lanes.map((x) => ({ ...x })),
          };
          save();
          stage
            .querySelectorAll(".lane")
            .forEach(
              (node, i) =>
                (node.dataset.chosen = String(
                  JSON.stringify(st.lanes[i]) === JSON.stringify(lane),
                )),
            );
        },
        journey: { ctx, exp: "gpu" },
      }),
    );
  }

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
    window.__simbly = {
      ...(window.__simbly ?? {}),
      frame: () => lanes.getStats(),
      gpu: () => ({
        lanes: st.lanes.map((l) => ({ ...l })),
        view: st.view,
        cur,
      }),
      seq: () => ({
        view: st.view,
        cur,
        recordedFingerprint: seqLog ? inputFingerprint(seqLog) : null,
        appliedFingerprint: inputFingerprint(lanes.getLog()),
      }),
    };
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
    stage.querySelectorAll(".lane").forEach((node, i) => {
      const index = st.view === "side" ? i : cur;
      const description = laneDescription(st.lanes[index]);
      node
        .querySelector(".lane-cap")
        .replaceChildren(
          h("span", { class: "gpu-lane-id" }, `${L[index]} 화면`),
          h(
            "div",
            { class: "gpu-lane-description" },
            h("strong", {}, description.title),
            h("span", {}, description.detail),
          ),
          lanes.timingFor(i),
        );
      node
        .querySelector("canvas")
        .setAttribute("aria-describedby", "gpu-drag-help");
      node
        .querySelector(".lane-media")
        .append(
          h(
            "div",
            { class: "scene-grab-hint", "aria-hidden": "true" },
            hand(),
            h("span", {}, "누른 채 좌우로"),
            h("span", { class: "grab-arrows" }, "↔"),
          ),
        );
      node.dataset.chosen = String(
        JSON.stringify(sv(ctx).choices.gpu?.lane) ===
          JSON.stringify(st.lanes[index]),
      );
    });
    liveDiagnostics.replaceChildren(
      ...stage.querySelectorAll(".lane-diagnostics"),
    );
    syncDemoButton();
    if (st.view === "sequential") {
      renderSeq();
      stage.querySelector(".lane-cap").append(seqBar);
    }
    renderNumbers();
    renderEnough();
  }

  function renderSeq() {
    seqBar.replaceChildren(
      h(
        "div",
        { class: "seq-tabs", role: "group", "aria-label": "조건 순서" },
        st.lanes.map((l, i) =>
          h(
            "button",
            {
              type: "button",
              class: `btn ${i === cur ? "on" : ""}`,
              "aria-pressed": String(i === cur),
              "data-seq": String(i),
              onclick: () => {
                if (i === cur) return;
                const log = seqLog ?? lanes.getLog();
                if (!seqLog && log.events.length) seqLog = log;
                cur = i;
                demoRunning = Boolean(seqLog);
                mount(seqLog);
                seqBar.querySelector(`[data-seq="${i}"]`)?.focus({ preventScroll: true });
              },
            },
            `${L[i]} 화면`,
          ),
        ),
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn text",
          "data-action": "seq-new",
          onclick: () => (
            (seqLog = null),
            (demoRunning = false),
            mount(),
            toast("새로 직접 조작합니다.")
          ),
        },
        "새로 조작",
      ),
    );
  }

  function applyPair(key) {
    st.pair = key;
    if (key !== "custom") st.lanes = g.pairs[key].lanes.map((l) => ({ ...l }));
    demoRunning = false;
    seqLog = null;
    cur = 0;
    save();
    renderEditors();
    mount();
  }

  function renderPair() {
    pairSlot.replaceChildren(
      h("span", { class: "ctl-label" }, "비교 항목"),
      segmented({
        label: "비교할 차이",
        name: "pair",
        className: "experience-switch",
        value: st.pair,
        options: [
          ...Object.entries(g.pairs).map(([value, p]) => ({
            value,
            label:
              { fps: "부드러움", latency: "반응 속도", pacing: "끊김" }[
                value
              ] ?? p.label,
          })),
        ],
        onChange: applyPair,
      }),
    );
  }

  function editor(i) {
    const l = st.lanes[i];
    const set = (patch) => {
      st.lanes[i] = { ...st.lanes[i], ...patch };
      st.pair = "custom";
      demoRunning = false;
      seqLog = null;
      save();
      renderPair();
      mount();
    };
    return h(
      "section",
      {
        class: "svc-lane-editor",
        "data-lane-editor": String(i),
        role: "group",
        "aria-labelledby": `gpu-editor-heading-${i}`,
      },
      h(
        "h2",
        { id: `gpu-editor-heading-${i}`, class: "gpu-editor-heading" },
        `${L[i]} 조건`,
      ),
      h(
        "div",
        { class: "svc-axis" },
        h("span", { class: "ctl-label" }, "초당 프레임"),
        segmented({
          label: `${L[i]} 초당 프레임`,
          name: `fps-${i}`,
          value: l.fps,
          options: g.fps.map((v) => ({ value: v, label: `${v} fps` })),
          onChange: (v) => set({ fps: v }),
        }),
      ),
      h(
        "div",
        { class: "svc-axis" },
        h("span", { class: "ctl-label" }, "추가 입력 지연"),
        segmented({
          label: `${L[i]} 추가 입력 지연`,
          name: `lat-${i}`,
          value: l.latencyMs,
          options: g.latencyMs.map((v) => ({ value: v, label: `${v} ms` })),
          onChange: (v) => set({ latencyMs: v }),
        }),
      ),
      h(
        "div",
        { class: "svc-axis" },
        h("span", { class: "ctl-label" }, "프레임 간격"),
        segmented({
          label: `${L[i]} 프레임 간격`,
          name: `pace-${i}`,
          value: l.pacing,
          options: Object.entries(g.pacing).map(([value, p]) => ({
            value,
            label:
              { fps: "부드러움", latency: "반응 속도", pacing: "끊김" }[
                value
              ] ?? p.label,
          })),
          onChange: (v) => set({ pacing: v }),
        }),
      ),
      st.lanes.length > 2
        ? h(
            "button",
            {
              type: "button",
              class: "btn text",
              "data-action": "remove-lane",
              onclick: () => (
                (st.lanes = st.lanes.filter((_, k) => k !== i)),
                (cur = 0),
                save(),
                renderEditors(),
                mount(),
                editors
                  .querySelector('[data-action="add-lane"]')
                  ?.focus({ preventScroll: true })
              ),
            },
            "이 조건 빼기",
          )
        : null,
    );
  }

  function renderEditors() {
    editors.replaceChildren(
      ...st.lanes.map((_, i) => editor(i)),
      st.lanes.length < 3
        ? h(
            "button",
            {
              type: "button",
              class: "btn svc-add-lane",
              "data-action": "add-lane",
              onclick: () => (
                (st.lanes = [
                  ...st.lanes,
                  { fps: 45, latencyMs: 60, pacing: "steady" },
                ]),
                (st.pair = "custom"),
                save(),
                renderPair(),
                renderEditors(),
                mount(),
                editors
                  .querySelector('[data-lane-editor="2"] [role="radio"]')
                  ?.focus({ preventScroll: true })
              ),
            },
            "+ 조건 추가 (최대 3개)",
          )
        : null,
    );
  }

  function renderScene() {
    sceneSlot.replaceChildren(
      segmented({
        label: "장면",
        name: "gpu-scene",
        className: "experience-switch",
        value: sceneChoice,
        options: SCENES,
        onChange: (v) => {
          sceneChoice = v;
          demoRunning = false;
          seqLog = null;
          mount();
        },
      }),
    );
  }

  function renderView() {
    viewSlot.replaceChildren(
      h("span", { class: "ctl-label" }, "보기"),
      viewToggle({
        value: st.view,
        className: "experience-switch",
        options: [
          { value: "side", label: "나란히" },
          { value: "sequential", label: "하나씩" },
        ],
        onChange: (v) => {
          st.view = v;
          demoRunning = false;
          cur = 0;
          seqLog = null;
          save();
          mount();
        },
      }),
    );
  }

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
        class: "btn text",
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
    h("div", { class: "controls" }, pairSlot, viewSlot),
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
    delete window.__simbly;
  };
}
