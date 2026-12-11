import { SIMULATIONS } from "../../engine/index.mjs";
import { h, evTag } from "../../../web/ui.js";
import { categoryList } from "./starter.js";

export function renderSimulations(root, ctx) {
  const sims = Object.values(SIMULATIONS);
  root.append(
    h(
      "section",
      { class: "l-page page" },
      h("h1", {}, "연구 시뮬레이션"),
      h("p", { class: "c-lede" }, "지금 실제로 작동하는 시뮬레이션과 지원 범위입니다. 준비되지 않은 항목은 작동하는 것처럼 보여주지 않습니다."),
      ctx.excluded.length ? h("p", { class: "c-text--small c-text--muted muted" }, "제공하지 않는 사양팩: ", ctx.excluded.map((x) => `${x.tier} (${x.reason})`).join(", ")) : null,
      h(
        "div",
        { class: "r-research__sim-table sim-table" },
        sims.map((s) =>
          h(
            "article",
            { class: "r-research__sim-row sim-row", "data-sim": s.id },
            h("h2", {}, s.label),
            h("p", {}, s.evidenceSummary),
            h("p", { class: "c-text--muted muted" }, "지원하지 않음: ", s.unsupported.join(" · ")),
            h("a", { class: "c-button", href: `#/studio/${s.id}`, onclick: () => (ctx.state.simulation = s.id) }, "시뮬레이션 열기"),
          ),
        ),
      ),
      h("h2", { class: "c-section-title" }, "작업 유형"),
      categoryList(ctx),
      h(
        "section",
        { class: "c-legend", "aria-label": "근거 표시" },
        h("h2", { class: "c-section-title" }, "숫자 옆 표시의 뜻"),
        h(
          "dl",
          {},
          h("dt", {}, evTag("Measured")),
          h("dd", {}, "기준 기기나 이 브라우저에서 직접 측정한 값. 측정한 기기와 조건에서만 유효합니다."),
          h("dt", {}, evTag("Modeled")),
          h("dd", {}, "측정 전에 기준을 정해 둔 검증을 통과한 모델의 추정값. 검증된 오차 범위가 함께 표시됩니다."),
          h("dt", {}, evTag("Illustrative")),
          h("dd", {}, "원리를 보여주려고 지정한 가상 설정. 예측이 아닙니다."),
          h("dt", {}, evTag("Unknown")),
          h("dd", {}, "근거가 부족해 값을 보여주지 않습니다. 검증에 실패한 모델의 추정도 여기에 속합니다."),
        ),
      ),
    ),
  );
}
