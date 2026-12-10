// Capacity rows (Memory and Storage): the SAME demand drawn against several capacities.
// Widths are set through the CSSOM (CSP forbids style attributes, not CSSOM writes).
import { h, evTag } from "../../ui.js";

const pct = (x) => `${Math.max(0, Math.min(100, x * 100)).toFixed(3)}%`;

/**
 * rows: [{ key, label, capacity, segments: [{ id, label, value, kind }], status, statusKind: "ok"|"over"|"full", detail?, highlight? }]
 * Scale: every row shares one scale (the largest of capacities and demand) so lengths are comparable across rows.
 */
export function createCapacityBars(root, { unit = "GB", compact = false, ariaLabel = "용량 비교" } = {}) {
  const list = h("div", { class: `cap-rows${compact ? " compact" : ""}`, role: "list", "aria-label": ariaLabel });
  root.append(list);
  return {
    update(rows) {
      const scale = Math.max(...rows.map((r) => Math.max(r.capacity, r.segments.reduce((a, s) => a + s.value, 0))));
      list.replaceChildren(
        ...rows.map((r) => {
          const total = r.segments.reduce((a, s) => a + s.value, 0);
          const track = h("div", { class: "cap-track" });
          const cap = h("div", { class: "cap-capacity", title: `용량 ${r.label}` });
          cap.style.width = pct(r.capacity / scale);
          track.append(cap);
          let x = 0;
          r.segments.forEach((s, i) => {
            if (s.value <= 0) return;
            const seg = h("div", { class: `cap-seg kind-${s.kind ?? "item"} c${i % 6}`, title: `${s.label} ${+s.value.toFixed(2)}${unit}`, "data-seg": s.id });
            seg.style.left = pct(x / scale);
            seg.style.width = pct(s.value / scale);
            track.append(seg);
            x += s.value;
          });
          if (total > r.capacity) {
            const over = h("div", { class: "cap-over", title: "용량을 넘는 수요" });
            over.style.left = pct(r.capacity / scale);
            over.style.width = pct((total - r.capacity) / scale);
            track.append(over);
          }
          const line = h("div", { class: "cap-line", "aria-hidden": "true" });
          line.style.left = pct(r.capacity / scale);
          track.append(line);
          return h(
            "div",
            { class: `cap-row st-${r.statusKind}${r.highlight ? " hl" : ""}`, role: "listitem", "data-cap": String(r.capacity), "data-status": r.statusKind },
            h("div", { class: "cap-head" }, h("strong", { class: "cap-label" }, r.label), h("span", { class: "cap-status", "data-status-text": "" }, r.status), r.tag ?? evTag("Illustrative")),
            track,
            r.detail ? h("p", { class: "cap-detail small muted" }, r.detail) : null,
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
    { class: "cap-legend" },
    segments.filter((s) => s.value > 0).map((s, i) => h("li", {}, h("span", { class: `cap-sw kind-${s.kind ?? "item"} c${i % 6}`, "aria-hidden": "true" }), `${s.label} ${+s.value.toFixed(2)}${unit}`)),
  );
}
