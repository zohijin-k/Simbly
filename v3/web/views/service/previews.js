// Small live previews of the four experiences (Starter and Explore). Each one runs the real engine and accepts
// at least one user action that changes its state. Each returns a destroy() function.
import {
  gpuCondition,
  openProgram,
  addData,
  emptyWorkspace,
  copyComparison,
} from "../../../engine/experience.mjs";
import { h } from "../../ui.js";
import { createRenderLanes } from "../../components/render-lanes.js";
import { createFrameLanes } from "../../components/frame-lanes.js";
import { createCapacityBars } from "../../components/service/capacity-bars.js";
import { createCopyLanes } from "../../components/service/copy-lanes.js";
import { cpuLaneSpecs, CPU_MODE_TEXT, memoryRows } from "./rows.js";
import { gb } from "./common.js";

export function cpuPreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  const lanes = createRenderLanes(stage, {
    secondUnit: "초",
    lanes: cpuLaneSpecs(ctx, [1, 2], "simple"),
    compact: true,
    idlePreview: true,
    headingLevel: 2,
    modeText: CPU_MODE_TEXT,
    progressLabel: "완성",
  });
  el.append(
    stage,
    h(
      "div",
      { class: "pv-act" },
      h(
        "button",
        {
          type: "button",
          class: "btn primary",
          "data-action": "pv-cpu-run",
          onclick: () => lanes.run(),
        },
        "같은 작업 실행",
      ),
      h(
        "span",
        { class: "hint" },
        "같은 이미지를 서로 다른 처리 속도로 완성합니다.",
      ),
    ),
  );
  return () => lanes.destroy();
}

export function gpuPreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  stage.dataset.mobileLane = "0";
  const mobileSwitch = h("div", {
    class: "mobile-lane-switch seg",
    role: "radiogroup",
    "aria-label": "표시할 비교 장면",
  });
  const syncMobileSwitch = () => {
    for (const [i, button] of [...mobileSwitch.children].entries()) {
      const selected = stage.dataset.mobileLane === String(i);
      const condition = pairs[mode].lanes[i];
      const detail =
        mode === "latency"
          ? `지연 ${condition.latencyMs} ms`
          : mode === "pacing"
            ? condition.pacing === "steady"
              ? "일정한 간격"
              : "불규칙한 간격"
            : `${condition.fps} fps`;
      button.textContent = `${i === 0 ? "A" : "B"} · ${detail}`;
      button.classList.toggle("on", selected);
      button.setAttribute("aria-checked", String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
  };
  for (let i = 0; i < 2; i++) {
    mobileSwitch.append(
      h("button", {
        type: "button",
        role: "radio",
        "aria-checked": String(i === 0),
        "data-mobile-lane": String(i),
        onclick: () => {
          stage.dataset.mobileLane = String(i);
          syncMobileSwitch();
        },
      }),
    );
  }
  let mode = "fps";
  let lanes = null;
  const pauseBtn = h(
    "button",
    {
      type: "button",
      class: "btn text",
      "data-action": "pv-gpu-pause",
      "aria-pressed": "false",
      onclick: () => {
        if (lanes.paused) lanes.resume();
        else lanes.pause();
        syncPause();
      },
    },
    "움직임 멈추기",
  );
  function syncPause() {
    pauseBtn.textContent = lanes?.paused ? "움직임 재생하기" : "움직임 멈추기";
    pauseBtn.setAttribute("aria-pressed", String(Boolean(lanes?.paused)));
  }
  const pairs = ctx.svc.gpu.pairs;
  const mount = () => {
    lanes?.destroy();
    stage.replaceChildren();
    lanes = createFrameLanes(stage, {
      sceneStyle: "landscape",
      conditions: pairs[mode].lanes.map((l, i) => gpuCondition(ctx.svc, l, i)),
      autopilot: true,
      compact: true,
      seed: 7,
      onUpdate: syncPause,
    });
    syncPause();
    syncMobileSwitch();
    window.__simbly = {
      ...(window.__simbly ?? {}),
      preview: () => ({ ...lanes.getStats(), paused: lanes.paused }),
    };
  };
  const btns = h(
    "div",
    { class: "seg", role: "radiogroup", "aria-label": "비교할 차이" },
    Object.entries(pairs).map(([k, p]) =>
      h(
        "button",
        {
          type: "button",
          role: "radio",
          "aria-checked": String(k === mode),
          class: k === mode ? "on" : "",
          "data-value": k,
          onclick: (e) => {
            mode = k;
            for (const b of btns.children) {
              b.classList.toggle("on", b === e.currentTarget);
              b.setAttribute("aria-checked", String(b === e.currentTarget));
            }
            mount();
          },
        },
        p.label,
      ),
    ),
  );
  el.append(
    mobileSwitch,
    stage,
    h(
      "div",
      { class: "pv-act" },
      btns,
      pauseBtn,
      h(
        "span",
        { class: "hint" },
        "장면을 드래그해 보세요. 두 화면이 같은 입력을 받습니다.",
      ),
    ),
  );
  mount();
  return () => {
    lanes?.destroy();
    if (window.__simbly) delete window.__simbly.preview;
  };
}

export function memoryPreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  const bars = createCapacityBars(stage, {
    compact: true,
    ariaLabel: "16GB와 32GB 비교",
  });
  const line = h("p", { class: "pv-line small", "aria-live": "polite" });
  let ws = openProgram(openProgram(emptyWorkspace(), "browser"), "messenger");
  const draw = () => {
    const { cmp, rows } = memoryRows(ctx, ws, [16, 32]);
    bars.update(rows);
    line.textContent = `필요한 메모리 ${gb(cmp.totalGb)}`;
  };
  el.append(
    stage,
    line,
    h(
      "div",
      { class: "pv-act" },
      h(
        "button",
        {
          type: "button",
          class: "btn",
          "data-action": "pv-mem-video",
          onclick: () => ((ws = addData(ctx.svc, ws, "clip4k")), draw()),
        },
        "+ 영상 편집",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          "data-action": "pv-mem-tabs",
          onclick: () => ((ws = addData(ctx.svc, ws, "tabs10")), draw()),
        },
        "+ 브라우저 탭 10개",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn text",
          "data-action": "pv-mem-clear",
          onclick: () => (
            (ws = openProgram(emptyWorkspace(), "browser")),
            draw()
          ),
        },
        "비우기",
      ),
    ),
  );
  draw();
  return () => {};
}

export function storagePreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  const cmp = copyComparison(ctx.svc, { sizeGb: 45, speeds: [500, 3000] });
  const lanes = createCopyLanes(stage, {
    jobs: cmp.jobs,
    playbackSpeed: ctx.svc.storage.playbackSpeed,
    compact: true,
  });
  el.append(
    stage,
    h(
      "div",
      { class: "pv-act" },
      h(
        "button",
        {
          type: "button",
          class: "btn primary",
          "data-action": "pv-sto-run",
          onclick: () => lanes.run(),
        },
        "4K 영상 45GB 복사",
      ),
      h(
        "span",
        { class: "hint" },
        "같은 파일, 다른 전송 속도. 용량과는 별개입니다.",
      ),
    ),
  );
  return () => lanes.destroy();
}

export const PREVIEWS = {
  cpu: cpuPreview,
  gpu: gpuPreview,
  memory: memoryPreview,
  storage: storagePreview,
};
