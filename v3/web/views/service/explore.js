import { h } from "../../ui.js";
import { PREVIEWS } from "./previews.js";
import { TERMS } from "../../components/service/spec-guide.js";
export function renderExplore(root, ctx, [initial]) {
  let current = TERMS[initial] ? initial : "cpu";
  let destroy = null;
  const buttons = new Map();
  const detail = h("div", { class: "ex-detail" });
  const nav = h("nav", { class: "ex-list", "aria-label": "알아볼 사양" });
  for (const [id, t] of Object.entries(TERMS)) {
    const b = h(
      "button",
      {
        type: "button",
        class: "ex-item",
        "data-exp": id,
        "aria-pressed": "false",
        onclick: () => {
          current = id;
          draw();
        },
      },
      t.name,
    );
    buttons.set(id, b);
    nav.append(b);
  }
  function draw() {
    destroy?.();
    buttons.forEach((b, id) => {
      b.setAttribute("aria-pressed", String(id === current));
      b.classList.toggle("on", id === current);
    });
    const t = TERMS[current];
    const preview = h("div", { class: "ex-preview" });
    detail.replaceChildren(
      h(
        "div",
        { class: "ex-reading" },
        h("h2", {}, t.benefit),
        h("p", { class: "ex-definition" }, t.definition),
        h("p", { class: "ex-example" }, `${t.term} · ${t.example}`),
        h(
          "details",
          { class: "ex-more" },
          h("summary", {}, "더 알아보기"),
          h("p", {}, t.detail),
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "a",
            {
              class: "btn primary",
              href: `#/studio/${current}`,
            },
            `${t.name} 비교`,
          ),
          h("a", { class: "btn text", href: "#/mac" }, "MacBook 구성하기"),
        ),
      ),
      h(
        "div",
        { class: "ex-visual" },
        preview,
        h(
          "p",
          { class: "small muted" },
          "가상 조건으로 원리를 보여주는 예시입니다.",
        ),
      ),
    );
    detail.append(detail.querySelector(".ex-reading"));
    destroy = PREVIEWS[current](preview, ctx);
  }
  root.append(
    h(
      "section",
      { class: "page svc-explore" },
      h(
        "header",
        { class: "studio-head" },
        h("h1", {}, "사양 이해"),
        h(
          "p",
          { class: "lede" },
          "작업 속도부터 공간의 여유까지, 직접 움직여 알아보세요.",
        ),
      ),
      nav,
      detail,
    ),
  );
  draw();
  return () => destroy?.();
}
