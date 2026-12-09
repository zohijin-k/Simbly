// Small live previews of the four experiences (Starter and Explore). Each one runs the real engine and accepts
// at least one user action that changes its state. Each returns a destroy() function.
import { gpuCondition, openProgram, addData, emptyWorkspace, copyComparison } from "../../../engine/index.mjs";
import { h } from "../../ui.js";
import { createRenderLanes } from "../../components/render-lanes.js";
import { createFrameLanes } from "../../components/frame-lanes.js";
import { createCapacityBars } from "../../components/service/capacity-bars.js";
import { createCopyLanes } from "../../components/service/copy-lanes.js";
import { cpuLaneSpecs, CPU_MODE_TEXT, memoryRows } from "./rows.js";
import { gb } from "./common.js";

export function cpuPreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  const lanes = createRenderLanes(stage, { lanes: cpuLaneSpecs(ctx, [1, 2], "simple"), compact: true, modeText: CPU_MODE_TEXT });
  el.append(
    stage,
    h(
      "div",
      { class: "pv-act" },
      h("button", { type: "button", class: "btn primary", "data-action": "pv-cpu-run", onclick: () => lanes.run() }, "같은 작업 실행"),
      h("span", { class: "hint" }, "같은 이미지를 처리 속도만 다르게(1.0x · 2.0x) 동시에 렌더링합니다."),
    ),
  );
  return () => lanes.destroy();
}

export function gpuPreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  let mode = "fps";
  let lanes = null;
  const pairs = ctx.svc.gpu.pairs;
  const mount = () => {
    lanes?.destroy();
    stage.replaceChildren();
    lanes = createFrameLanes(stage, { conditions: pairs[mode].lanes.map((l, i) => gpuCondition(ctx.svc, l, i)), autopilot: true, compact: true, seed: 7 });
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
  el.append(stage, h("div", { class: "pv-act" }, btns, h("span", { class: "hint" }, "장면을 드래그해 보세요. 두 화면이 같은 입력을 받습니다.")));
  mount();
  return () => lanes?.destroy();
}

export function memoryPreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  const bars = createCapacityBars(stage, { compact: true, ariaLabel: "16GB와 32GB 비교" });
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
      h("button", { type: "button", class: "btn", "data-action": "pv-mem-video", onclick: () => ((ws = addData(ctx.svc, ws, "clip4k")), draw()) }, "+ 영상 편집"),
      h("button", { type: "button", class: "btn", "data-action": "pv-mem-tabs", onclick: () => ((ws = addData(ctx.svc, ws, "tabs10")), draw()) }, "+ 브라우저 탭 10개"),
      h("button", { type: "button", class: "btn text", "data-action": "pv-mem-clear", onclick: () => ((ws = openProgram(emptyWorkspace(), "browser")), draw()) }, "비우기"),
    ),
  );
  draw();
  return () => {};
}

export function storagePreview(el, ctx) {
  const stage = h("div", { class: "pv-stage" });
  const cmp = copyComparison(ctx.svc, { sizeGb: 45, speeds: [500, 3000] });
  const lanes = createCopyLanes(stage, { jobs: cmp.jobs, playbackSpeed: ctx.svc.storage.playbackSpeed, compact: true });
  el.append(stage, h("div", { class: "pv-act" }, h("button", { type: "button", class: "btn primary", "data-action": "pv-sto-run", onclick: () => lanes.run() }, "4K 영상 45GB 복사"), h("span", { class: "hint" }, "같은 파일, 다른 전송 속도. 용량과는 별개입니다.")));
  return () => lanes.destroy();
}

export const PREVIEWS = { cpu: cpuPreview, gpu: gpuPreview, memory: memoryPreview, storage: storagePreview };
