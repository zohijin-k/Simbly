import { h } from "../../ui.js";
export function arrangeGpuExperience(page) {
  const head = page.querySelector(".studio-head");
  const card = h("div", { class: "work-card experience-gpu gpu-workbench" });
  const pair = page.querySelector(".controls > .ctl:not(.gpu-view)");
  const view = page.querySelector(".gpu-view");
  const modes = h(
    "div",
    { class: "gpu-modebar", "aria-label": "비교 설정" },
    pair,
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
