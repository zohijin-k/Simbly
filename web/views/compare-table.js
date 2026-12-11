import { h } from "../ui.js";

export const table = (name, head, rows) =>
  h(
    "table",
    { class: "c-svc-table", "data-table": name },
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
