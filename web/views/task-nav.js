import { h } from "../ui.js";
const PATHS = {
  memory: "M3 5h13v10H3z M7 15v4h14V9h-5 M6 8h7 M6 11h4",
  storage: "M4 4h6l2 3h8v13H4z M8 13h8 M13 10l3 3-3 3",
  cpu: "M4 5h16v14H4z M4 9h16 M8 13h3 M8 16h7",
  gpu: "M3 4h18v13H3z M8 21h8 M12 17v4 M10 8l5 3-5 3z",
  browser: "M3 4h18v16H3z M3 8h18 M6 6h.01 M9 6h.01 M6 12h12 M6 16h8",
  messenger: "M3 4h18v13H9l-5 4v-4H3z M7 9h10 M7 13h6",
  docs: "M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h6",
  music:
    "M9 17V5l11-2v12 M9 8l11-2 M9 17a3 3 0 1 1-3-3h3 M20 15a3 3 0 1 1-3-3h3",
  photo: "M3 4h18v16H3z M3 16l6-6 5 5 3-3 4 4 M15 8h.01",
  code: "M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16",
  video: "M3 5h13v14H3z M16 10l5-3v10l-5-3 M7 9l5 3-5 3z",
  game: "M7 7h10l4 6v6h-5l-2-3h-4l-2 3H3v-6z M6 11v5 M3.5 13.5h5 M16 11h.01 M18 14h.01",
  vm: "M3 4h18v12H3z M7 20h10 M12 16v4 M7 8h10 M7 12h5",
};
export function taskIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({
    viewBox: "0 0 24 24",
    width: "24",
    height: "24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.6",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    class: "c-task-icon",
  }))
    svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", PATHS[name] ?? PATHS.memory);
  svg.append(path);
  return svg;
}
export function taskNav(current) {
  const tasks = [
    ["memory", "메모리"],
    ["cpu", "CPU"],
    ["gpu", "GPU"],
    ["storage", "저장 공간"],
  ];
  return h(
    "nav",
    { class: "c-studio-experiences studio-experiences", "aria-label": "사양 체험 메뉴" },
    ...tasks.map(([id, title]) =>
      h(
        "a",
        {
          href: `#/studio/${id}`,
          "data-exp": id,
          "aria-current": id === current ? "page" : null,
        },
        title,
      ),
    ),
  );
}
