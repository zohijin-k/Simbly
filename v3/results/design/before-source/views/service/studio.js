// Service Studio router: #/studio (→ CPU), #/studio/cpu|gpu|memory|storage.
// Research studios (#/studio/frame-experience, dev-build, render-job, blender-render) are handled by views/studio.js.
import { EXPERIENCES } from "../../../engine/index.mjs";
import { h } from "../../ui.js";
import { expTabs, markVisited } from "./common.js";
import { cpuStudio } from "./studio-cpu.js";
import { gpuStudio } from "./studio-gpu.js";
import { memoryStudio } from "./studio-memory.js";
import { storageStudio } from "./studio-storage.js";

const VIEWS = { cpu: cpuStudio, gpu: gpuStudio, memory: memoryStudio, storage: storageStudio };

export function renderServiceStudio(root, ctx, [id]) {
  const exp = EXPERIENCES.includes(id) ? id : "cpu";
  const page = h("section", { class: "page studio svc-studio", "data-exp": exp });
  root.append(page);
  page.append(
    h("div", { class: "svc-tabbar" }, expTabs(exp), h("a", { class: "small svc-research", href: "#/studio/dev-build", title: "실측 기록 기반 연구용 시뮬레이션" }, "연구 시뮬레이션 (실측 기반) →")),
  );
  markVisited(ctx, exp);
  return VIEWS[exp](page, ctx);
}
