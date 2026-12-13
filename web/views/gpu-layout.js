import { h } from "../ui.js";
export function arrangeGpuExperience(page) {
  const head = page.querySelector(".studio-head");
  const card = h("div", { class: "work-card experience-gpu gpu-workbench" });
  const pair = page.querySelector(".controls > .ctl:not(.gpu-view, .gpu-mode)");
  const view = page.querySelector(".gpu-view");
  const modes = h(
    "div",
    { class: "gpu-modebar", "aria-label": "비교 설정" },
    pair,
    page.querySelector(".gpu-mode"),
    view,
  );
  const visual = h("section", {
    class: "experience-visual gpu-playground",
    "aria-label": "움직임 비교",
  });
  const stage = page.querySelector('[data-stage="gpu"]');
  visual.append(stage, page.querySelector(".svc-limits"));
  const transport = page.querySelector(".gpu-play-controls");
  const reset = transport.querySelector('[data-action="reset"]');
  const footer = h(
    "div",
    { class: "work-card-footer gpu-choice-row" },
    transport,
    page.querySelector(".experience-criterion"),
    reset,
  );
  const config = h(
    "section",
    { class: "experience-config", "aria-label": "작업과 비교 조건" },
    modes,
    footer,
  );
  const actions = page.querySelector(".experience-detail-actions");
  const scope = page.querySelector(".svc-virtual");
  scope.classList.add("work-card-scope");
  card.append(visual, config, actions, scope);
  head.after(card);
  for (const child of [...page.children])
    if (child.matches(".controls,.studio-control-deck,.transport,.gpu-view"))
      child.remove();
}

/** Pointer and keyboard hints laid over a scene until the user first moves it. */
export function sceneHints() {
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
  return [
    h(
      "div",
      { class: "scene-grab-hint", "aria-hidden": "true" },
      icon,
      h("span", {}, "누른 채 좌우로"),
      h("span", { class: "grab-arrows" }, "↔"),
    ),
    h(
      "div",
      { class: "scene-grab-hint scene-key-hint", "aria-hidden": "true" },
      "W A S D · 방향키로 이동",
    ),
  ];
}
