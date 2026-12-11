import { h } from "../ui.js";
export function arrangeGpuExperience(page) {
  const head = page.querySelector(".studio-head");
  const card = h("div", { class: "work-card s-gpu__workbench" });
  const pair = page.querySelector(".controls > .ctl:not(.s-gpu__view)");
  const view = page.querySelector(".s-gpu__view");
  const modes = h(
    "div",
    { class: "s-gpu__modebar", "aria-label": "비교 설정" },
    pair,
    view,
  );
  const visual = h("section", {
    class: "experience-visual s-gpu__playground",
    "aria-label": "움직임 비교",
  });
  const stage = page.querySelector('[data-stage="gpu"]');
  visual.append(stage, page.querySelector(".svc-limits"));
  const transport = page.querySelector(".s-gpu__play-controls");
  const reset = transport.querySelector('[data-action="reset"]');
  const footer = h(
    "div",
    { class: "work-card-footer s-gpu__choice-row" },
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
    if (child.matches(".controls,.studio-control-deck,.transport,.s-gpu__view"))
      child.remove();
}
