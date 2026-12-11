import { h } from "../ui.js";
export function arrangeGpuExperience(page) {
  const head = page.querySelector(".l-studio-head");
  const card = h("div", { class: "l-work-card s-gpu__workbench" });
  const pair = page.querySelector(".l-controls > .c-ctl:not(.s-gpu__view)");
  const view = page.querySelector(".s-gpu__view");
  const modes = h(
    "div",
    { class: "s-gpu__modebar", "aria-label": "비교 설정" },
    pair,
    view,
  );
  const visual = h("section", {
    class: "l-experience-visual s-gpu__playground",
    "aria-label": "움직임 비교",
  });
  const stage = page.querySelector('[data-stage="gpu"]');
  visual.append(stage, page.querySelector(".c-svc-limits"));
  const transport = page.querySelector(".s-gpu__play-controls");
  const reset = transport.querySelector('[data-action="reset"]');
  const footer = h(
    "div",
    { class: "l-work-card-footer s-gpu__choice-row" },
    transport,
    page.querySelector(".c-experience-criterion"),
    reset,
  );
  const config = h(
    "section",
    { class: "l-experience-config", "aria-label": "작업과 비교 조건" },
    modes,
    footer,
  );
  const actions = page.querySelector(".c-experience-detail-actions");
  const scope = page.querySelector(".c-svc-virtual");
  scope.classList.add("l-work-card-scope");
  card.append(visual, config, actions, scope);
  head.after(card);
  for (const child of [...page.children])
    if (child.matches(".l-controls,.l-studio-control-deck,.c-transport,.s-gpu__view"))
      child.remove();
}
