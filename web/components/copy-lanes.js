import { observePlayback } from "./playback-visibility.js";
// Virtual copy lanes: one shared clock (same start signal for every speed), progress from engine copyProgress().
import { copyProgress } from "../../engine/experience.mjs";
import { h, evTag } from "../ui.js";
import { createPlayback, IDLE } from "./playback.js";

const fmt = (s) => `${s.toFixed(1)}초`;

/** jobs: engine copyJob() results. playbackSpeed: virtual seconds per real second (same for every lane). */
export function createCopyLanes(
  root,
  {
    jobs,
    playbackSpeed = 10,
    compact = false,
    onFinish = undefined,
    labelOf = (j) => `${j.speedMBps.toLocaleString("en-US")} MB/s`,
  },
) {
  const list = h("div", { class: `c-copy__copy-lanes${compact ? " c-compact" : ""}` });
  const clockLine = h("p", {
    class: "c-copy__copy-clock c-text--small c-text--muted muted c-text--mono",
    "aria-live": "off",
  });
  root.append(list, clockLine);
  let views = [];
  let lastTextAt = -Infinity;
  const clock = createPlayback({
    speed: playbackSpeed,
    onFrame: paint,
    isDone: (t) => jobs.every((j) => j.refused || t >= j.seconds.value),
    onFinish: () => onFinish?.(),
  });
  const visibility = observePlayback(root, clock);
  function build() {
    views = jobs.map((j) => {
      const fill = h("div", { class: "c-copy__copy-fill" });
      const time = h("span", { class: "c-copy__copy-time c-text--mono" }, "0.0초");
      const result = h("span", { class: "c-copy__copy-result copy-result" });
      const row = h(
        "div",
        {
          class: "c-copy__copy-lane copy-lane",
          "data-speed": String(j.speedMBps),
          "data-refused": String(j.refused),
        },
        h(
          "div",
          { class: "c-copy__copy-head" },
          h("strong", {}, labelOf(j)),
          compact ? null : evTag("Illustrative"),
        ),
        h(
          "div",
          {
            class: "c-copy__copy-track",
            role: "progressbar",
            "aria-valuemin": "0",
            "aria-valuemax": "100",
            "aria-label": `${labelOf(j)} 복사 진행`,
          },
          fill,
        ),
        h(
          "div",
          { class: "c-copy__copy-foot" },
          h("span", { class: "c-copy__copy-state" }),
          time,
          result,
        ),
      );
      return {
        row,
        fill,
        time,
        result,
        state: row.querySelector(".c-copy__copy-state"),
        track: row.querySelector(".c-copy__copy-track"),
      };
    });
    list.replaceChildren(...views.map((v) => v.row));
    paint(clock.time);
  }
  function paint(t) {
    const now = performance.now();
    const textDue = t < 0 || now - lastTextAt >= 120;
    if (textDue) lastTextAt = now;
    let phaseChanged = false;
    jobs.forEach((j, i) => {
      const v = views[i];
      const p = copyProgress(j, t);
      v.fill.style.width = `${(p.fraction * 100).toFixed(2)}%`;
      v.track.setAttribute(
        "aria-valuenow",
        String(Math.round(p.fraction * 100)),
      );
      const changed = v.row.dataset.state !== p.state;
      v.row.dataset.state = p.state;
      phaseChanged ||= changed;
      if (!textDue && !changed) return;
      if (j.refused) {
        v.state.textContent = "용량 부족";
        v.time.textContent = "—";
        v.result.textContent = "복사할 수 없음";
        return;
      }
      v.state.textContent = `${p.copiedGb.toFixed(1)} / ${j.sizeGb} GB`;
      v.time.textContent = fmt(Math.max(0, Math.min(t, j.seconds.value)));
      v.result.textContent =
        p.state === "done"
          ? `완료 ${fmt(j.seconds.value)}`
          : p.state === "copying"
            ? "복사 중"
            : "대기";
    });
    if (textDue || phaseChanged)
      clockLine.textContent =
        t <= IDLE
          ? `가상 시간 · ${playbackSpeed}배 재생`
          : `가상 ${Math.max(0, t).toFixed(1)}초 · ${playbackSpeed}배 재생`;
  }
  build();
  return {
    run: () => clock.run(),
    reset: () => clock.reset(),
    setJobs(next) {
      clock.reset();
      jobs = next;
      build();
    },
    get running() {
      return clock.running;
    },
    destroy: () => {
      visibility.destroy();
      clock.destroy();
    },
  };
}
