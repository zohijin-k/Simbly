import { h } from "../ui.js";

export const table = (name, head, rows) =>
  h(
    "table",
    { class: "svc-table", "data-table": name },
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        head.map((x) => h("th", { scope: "col" }, x)),
      ),
    ),
    h("tbody", {}, rows),
  );

/**
 * CPU · GPU: the criterion is the last step the user called 괜찮음 on the experience screen.
 * 상세 비교 only compares numbers, so the place of the picker holds this notice and a link to the experience.
 * @param {"cpu"|"gpu"} exp @param {string} name
 */
export function stepCriterionNote(exp, name) {
  return [
    h("p", { "data-criterion-note": exp }, "기준은 체험 화면에서 단계로 정합니다."),
    h(
      "a",
      { class: "btn", href: `#/studio/${exp}`, "data-criterion-note": exp, "data-action": "to-steps" },
      `${name} 체험에서 기준 정하기`,
    ),
  ];
}
