import { EXPERIENCES } from "../../engine/experience.mjs";
import { createWorkProfile } from "../components/work-profile.js";
import { h } from "../ui.js";
import { markVisited } from "./common.js";
import { taskNav } from "./task-nav.js";
import { cpuStudio } from "./studio-cpu.js";
import { gpuStudio } from "./studio-gpu.js";
import { memoryStudio } from "./studio-memory.js?v=20261209-journey";
import { storageStudio } from "./studio-storage.js";
import { arrangeExperience } from "./experience-layout.js?v=20261209-unify";
const VIEWS = {
  cpu: cpuStudio,
  gpu: gpuStudio,
  memory: memoryStudio,
  storage: storageStudio,
};
export function renderServiceStudio(root, ctx, [id]) {
  const exp = EXPERIENCES.includes(id) ? id : "cpu";
  const work = createWorkProfile(ctx);
  const page = h("div", { class: "l-page page l-tool-content tool-content" });
  root.append(
    h(
      "section",
      { class: "l-page page studio l-svc-studio svc-studio l-tool-shell l-service-experience", "data-exp": exp },
      taskNav(exp),
      // Before the work area in the DOM so keyboard users reach it right after the tabs, where it is shown.
      h(
        "div",
        { class: "l-journey-studio-actions" },
        work.button,
      ),
      page,
    ),
  );
  root.querySelector(".l-svc-studio").append(work.dialog);
  markVisited(ctx, exp);
  const destroy = VIEWS[exp](page, ctx);
  const controls = page.querySelector(":scope > .l-controls");
  const transport = page.querySelector(":scope > .c-transport");
  const view = controls?.querySelector(".s-gpu__view");
  if (view) page.querySelector("[data-stage]")?.after(view);
  if (controls && transport) {
    const deck = h("div", { class: "l-studio-control-deck" });
    controls.before(deck);
    deck.append(controls, transport);
  }
  arrangeExperience(page, exp);
  // The "작동 원리" switch belongs to the scene, so it sits on the scene's own line and the
  // right-hand action row stays one line high on a laptop screen.
  const actions = page.querySelector(".c-experience-detail-actions");
  const how = actions?.querySelector(".c-how-toggle");
  const scope = page.querySelector(".l-work-card-scope");
  if (how && scope) scope.after(how);
  return () => {
    work.destroy();
    destroy?.();
  };
}
