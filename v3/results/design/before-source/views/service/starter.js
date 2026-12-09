// Service Starter: operable previews of the four experiences first — no survey, sign-up or part names.
import { h, evTag } from "../../ui.js";
import { EXP } from "./common.js";
import { PREVIEWS } from "./previews.js";

export function renderServiceStarter(root, ctx) {
  const destroys = [];
  const grid = h("div", { class: "pv-grid" });
  for (const [id, e] of Object.entries(EXP)) {
    const body = h("div", { class: "pv-body" });
    grid.append(
      h(
        "section",
        { class: "pv", "data-preview": id, "aria-labelledby": `pv-${id}` },
        h("header", { class: "pv-head" }, h("h2", { id: `pv-${id}` }, h("span", { class: "pv-k" }, e.label), " ", e.q), h("a", { class: "pv-more", href: `#/studio/${id}`, "data-action": "pv-open" }, "자세히 체험 →")),
        body,
      ),
    );
    destroys.push(PREVIEWS[id](body, ctx));
  }
  root.append(
    h(
      "section",
      { class: "page svc-starter" },
      h("div", { class: "hero" }, h("h1", {}, "Find your performance."), h("p", { class: "lede" }, "컴퓨터 사양이 실제로 어떤 차이를 만드는지, 설명을 읽기 전에 먼저 움직여 보세요. 가입도, 부품 이름도 필요 없습니다.")),
      grid,
      h(
        "div",
        { class: "svc-mac-entry", "data-entry": "mac" },
        h("div", {}, h("strong", {}, "MacBook을 구성하는 중인가요?"), h("p", { class: "small muted" }, "칩 · 통합 메모리 · SSD 선택이 무엇을 뜻하는지 보고, 관련된 차이를 바로 체험해 보세요.")),
        h("a", { class: "btn primary", href: "#/mac", "data-action": "open-mac" }, "MacBook 구성 가이드"),
      ),
      h("p", { class: "small muted svc-foot-note" }, evTag("Illustrative"), " 모든 체험의 성능 조건은 원리를 보여주기 위한 가상 값입니다. 실제 제품의 성능 예측이나 구매 추천이 아닙니다. ", h("a", { href: "#/explore" }, "사양 용어와 체험 연결 보기")),
    ),
  );
  return () => destroys.forEach((d) => d());
}
