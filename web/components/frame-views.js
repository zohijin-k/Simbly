import { h, evTag } from "../ui.js";

export function buildFrameViews({resizeObserver, grid, views, conditions, laneLabel, compact, detailsStats}) {
    resizeObserver?.disconnect();
    grid.replaceChildren();
    views.length = 0;
    conditions.forEach((c, i) => {
      const canvas = h("canvas", {
        class: "c-scene scene",
        tabindex: 0,
        "aria-label": `장면 ${i + 1}: ${laneLabel(c)}. 드래그 또는 W A S D와 방향키로 움직이기`,
        role: "img",
      });
      const statLine = h("p", { class: "c-frame__lane-stats c-text--mono" }, "측정 중…");
      const warn = h("p", { class: "c-frame__lane-warn", hidden: true });
      // "How it works": one mark per display refresh, newest on the right (filled: a new frame; outline: the
      // previous frame repeated), and each input linked to the first frame that reflects it.
      const tlCanvas = h("canvas", { class: "c-frame__lane-timeline", "aria-hidden": "true" });
      const tlNote = h("span", { class: "c-frame__lane-timeline-note" }, "측정 중");
      const timingEl = h("div", { class: "c-frame__lane-timing" }, tlCanvas, tlNote);
      const fig = h(
        "figure",
        { class: "c-frame__lane lane", "data-lane": String(i) },
        h(
          "div",
          { class: "c-frame__lane-media" },
          canvas,
          h(
            "figcaption",
            { class: "c-frame__lane-cap" },
            h("strong", {}, c.label ?? `조건 ${i + 1}`),
            h("span", {}, laneLabel(c)),
            evTag("Illustrative"),
            timingEl,
          ),
        ),
        compact
          ? null
          : detailsStats
            ? h(
                "section",
                { class: "c-frame__lane-diagnostics" },
                h("h4", {}, c.label ?? `조건 ${i + 1}`),
                statLine,
              )
            : statLine,
        warn,
      );
      grid.append(fig);
      resizeObserver?.observe(canvas);
      views.push({
        canvas,
        statLine,
        warn,
        lastState: null,
        timingEl,
        tlCanvas,
        tlNote,
        hist: [],
        pending: [],
        markInput: null,
        lastMarkT: -Infinity,
      });
    });
  }
