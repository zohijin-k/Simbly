// Capacity rows (Memory and Storage): the SAME demand drawn against several capacities.
// Widths are set through the CSSOM (CSP forbids style attributes, not CSSOM writes).
import { h, evTag } from "../ui.js";

const pct = (x) => `${Math.max(0, Math.min(100, x * 100)).toFixed(3)}%`;

/**
 * rows: [{ key, label, capacity, segments: [{ id, label, value, kind }], status, statusKind: "ok"|"over"|"full", detail?, highlight? }]
 * Scale: every row shares one scale (the largest of capacities and demand) so lengths are comparable across rows.
 */
export function createCapacityBars(root, { unit = "GB", compact = false, ariaLabel = "용량 비교" } = {}) {
  const list = h("div", { class: `c-capacity__rows${compact ? " c-compact" : ""}`, role: "list", "aria-label": ariaLabel });
  root.append(list);
  return {
    update(rows) {
      const scale = Math.max(...rows.map((r) => Math.max(r.capacity, r.segments.reduce((a, s) => a + s.value, 0))));
      list.replaceChildren(
        ...rows.map((r) => {
          const total = r.segments.reduce((a, s) => a + s.value, 0);
          const track = h("div", { class: "c-capacity__track" });
          const cap = h("div", { class: "c-capacity__capacity", title: `용량 ${r.label}` });
          cap.style.width = pct(r.capacity / scale);
          track.append(cap);
          let x = 0;
          r.segments.forEach((s, i) => {
            if (s.value <= 0) return;
            const seg = h("div", { class: `c-capacity__seg c-kind--${s.kind ?? "item"} c-cap-segment--tone-${i % 6}`, title: `${s.label} ${+s.value.toFixed(2)}${unit}`, "data-seg": s.id });
            seg.style.left = pct(x / scale);
            seg.style.width = pct(s.value / scale);
            track.append(seg);
            x += s.value;
          });
          if (total > r.capacity) {
            const over = h("div", { class: "c-capacity__over", title: "용량을 넘는 수요" });
            over.style.left = pct(r.capacity / scale);
            over.style.width = pct((total - r.capacity) / scale);
            track.append(over);
          }
          const line = h("div", { class: "c-capacity__line", "aria-hidden": "true" });
          line.style.left = pct(r.capacity / scale);
          track.append(line);
          return h(
            "div",
            { class: `c-capacity__row c-status--${r.statusKind}${r.highlight ? " c-hl" : ""}`, role: "listitem", "data-cap": String(r.capacity), "data-status": r.statusKind },
            h("div", { class: "c-capacity__head" }, h("strong", { class: "c-capacity__label" }, r.label), h("span", { class: "c-capacity__status", "data-status-text": "" }, r.status), r.tag ?? evTag("Illustrative")),
            track,
            r.detail ? h("p", { class: "c-capacity__detail c-text--small c-text--muted muted" }, r.detail) : null,
          );
        }),
      );
    },
  };
}

/** Legend for the segments of the first row. */
export function segLegend(segments, unit = "GB") {
  return h(
    "ul",
    { class: "c-capacity__legend" },
    segments.filter((s) => s.value > 0).map((s, i) => h("li", {}, h("span", { class: `c-capacity__sw c-kind--${s.kind ?? "item"} c-cap-segment--tone-${i % 6}`, "aria-hidden": "true" }), `${s.label} ${+s.value.toFixed(2)}${unit}`)),
  );
}
