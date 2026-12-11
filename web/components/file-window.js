import { h } from "../ui.js";
import { workWindowContent } from "./work-window.js";
export function fileWindowContent(id) {
  if (id === "game" || id === "video") return workWindowContent(id);
  const body = h("div", {
    class: `workspace-window-content app-surface s-memory__app-surface-files file-preview-${id}`,
    "aria-hidden": "true",
  });
  const toolbar = h(
    "div",
    { class: "file-preview-toolbar" },
    "내 파일",
    h("span", {}, id === "photos" ? "사진" : "응용 프로그램"),
  );
  const grid = h("div", { class: "file-preview-grid" });
  if (id === "photos") {
    for (let i = 0; i < 6; i++)
      grid.append(
        h(
          "div",
          { class: `file-photo photo-${i}` },
          h("i"),
          h("span", {}, `IMG_${String(i + 1).padStart(3, "0")}.jpg`),
        ),
      );
  } else {
    for (const [symbol, label, color] of [
      ["⌘", "Code", "blue"],
      ["◈", "Photo", "pink"],
      ["▶", "Video", "purple"],
      ["◎", "Browser", "green"],
    ])
      grid.append(
        h(
          "div",
          { class: "file-application" },
          h("i", { class: `file-app-icon icon-${color}` }, symbol),
          h("span", {}, label),
        ),
      );
  }
  body.append(toolbar, grid);
  return body;
}
