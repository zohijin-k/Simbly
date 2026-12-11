import { h } from "../ui.js";
import { workWindowContent } from "./work-window.js";
export function fileWindowContent(id) {
  if (id === "game" || id === "video") return workWindowContent(id);
  const body = h("div", {
    class: `c-workspace__window-content c-app-surface s-memory__app-surface-files c-file-preview__${id}`,
    "aria-hidden": "true",
  });
  const toolbar = h(
    "div",
    { class: "c-file-preview__toolbar" },
    "내 파일",
    h("span", {}, id === "photos" ? "사진" : "응용 프로그램"),
  );
  const grid = h("div", { class: "c-file-preview__grid" });
  if (id === "photos") {
    for (let i = 0; i < 6; i++)
      grid.append(
        h(
          "div",
          { class: `c-file-photo c-photo--${i}` },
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
          { class: "c-file-application" },
          h("i", { class: `c-file-app-icon c-icon--${color}` }, symbol),
          h("span", {}, label),
        ),
      );
  }
  body.append(toolbar, grid);
  return body;
}
