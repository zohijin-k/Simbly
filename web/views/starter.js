import { createWorkProfile } from "../components/work-profile.js";
import { h } from "../ui.js";
import { markVisited } from "./common.js";
import { cpuStudio } from "./studio-cpu.js";
import { gpuStudio } from "./studio-gpu.js";
import { memoryStudio } from "./studio-memory.js?v=20261209-journey";
import { storageStudio } from "./studio-storage.js";
import { arrangeExperience } from "./experience-layout.js?v=20261209-unify";
/** @type {Record<string,[string,(page:HTMLElement,ctx:import("../../engine/service/types.d.ts").ServiceContext)=>()=>void]>} */
const EXPERIENCES = {
  memory: ["메모리", memoryStudio],
  cpu: ["CPU", cpuStudio],
  gpu: ["GPU", gpuStudio],
  storage: ["저장 공간", storageStudio],
};
export function renderServiceStarter(root, ctx) {
  let current = "memory",
    dispose = null;
  const panel = h("div", {
    class: "l-tool-content tool-content s-home__content",
    id: "home-experience",
    role: "tabpanel",
    "aria-label": "사양 체험",
  });
  const tabs = h("div", {
    class: "c-studio-experiences studio-experiences",
    role: "tablist",
    "aria-label": "체험 유형",
  });
  const buttons = new Map();
  function choose(id) {
    dispose?.();
    current = id;
    panel.replaceChildren();
    panel.dataset.exp = id;
    for (const [key, b] of buttons) {
      b.setAttribute("aria-selected", String(key === id));
      b.tabIndex = key === id ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", `home-tab-${id}`);
    markVisited(ctx, id);
    const coreDispose = EXPERIENCES[id][1](panel, ctx);
    arrangeExperience(panel, id);
    dispose = () => {
      coreDispose?.();
    };
  }
  for (const [id, [name]] of Object.entries(EXPERIENCES)) {
    const b = h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `home-tab-${id}`,
        "aria-controls": "home-experience",
        "aria-selected": "false",
        tabindex: -1,
        "data-exp": id,
        onclick: () => choose(id),
      },
      name,
    );
    b.addEventListener("keydown", (e) => {
      const ids = Object.keys(EXPERIENCES),
        i = ids.indexOf(current);
      let next;
      if (e.key === "ArrowRight") next = ids[(i + 1) % ids.length];
      if (e.key === "ArrowLeft") next = ids[(i + ids.length - 1) % ids.length];
      if (e.key === "Home") next = ids[0];
      if (e.key === "End") next = ids.at(-1);
      if (next) {
        e.preventDefault();
        choose(next);
        buttons.get(next).focus();
      }
    });
    buttons.set(id, b);
    tabs.append(b);
  }
  const work = createWorkProfile(ctx);
  work.button.removeAttribute("title");
  root.append(
    h(
      "section",
      { class: "l-page page s-home l-service-experience" },
      h(
        "div",
        { class: "s-home__toolbar" },
        tabs,
        h("div", { class: "l-journey-studio-actions" }, work.button),
      ),
      panel,
    ),
  );
  root.querySelector(".s-home").append(work.dialog);
  choose(current);
  return () => {
    dispose?.();
    work.destroy();
  };
}
