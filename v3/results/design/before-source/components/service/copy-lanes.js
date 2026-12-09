// Virtual copy lanes: one shared clock (same start signal for every speed), progress from engine copyProgress().
import { copyProgress } from "../../../engine/index.mjs";
import { h, evTag } from "../../ui.js";
import { createPlayback, IDLE } from "../playback.js";

const fmt = (s) => `${s.toFixed(1)} s`;

/** jobs: engine copyJob() results. playbackSpeed: virtual seconds per real second (same for every lane). */
export function createCopyLanes(root, { jobs, playbackSpeed = 10, compact = false, onFinish, labelOf = (j) => `${j.speedMBps.toLocaleString("en-US")} MB/s` }) {
  const list = h("div", { class: `copy-lanes${compact ? " compact" : ""}` });
  const clockLine = h("p", { class: "copy-clock small muted mono", "aria-live": "off" });
  root.append(list, clockLine);
  let views = [];
  const clock = createPlayback({
    speed: playbackSpeed,
    onFrame: paint,
    isDone: (t) => jobs.every((j) => j.refused || t >= j.seconds.value),
    onFinish: () => onFinish?.(),
  });
  function build() {
    views = jobs.map((j) => {
      const fill = h("div", { class: "copy-fill" });
      const time = h("span", { class: "copy-time mono" }, "0.0 s");
      const result = h("span", { class: "copy-result" });
      const row = h(
        "div",
        { class: "copy-lane", "data-speed": String(j.speedMBps), "data-refused": String(j.refused) },
        h("div", { class: "copy-head" }, h("strong", {}, labelOf(j)), compact ? null : evTag("Illustrative")),
        h("div", { class: "copy-track", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": `${labelOf(j)} 복사 진행` }, fill),
        h("div", { class: "copy-foot" }, h("span", { class: "copy-state" }), time, result),
      );
      return { row, fill, time, result, state: row.querySelector(".copy-state"), track: row.querySelector(".copy-track") };
    });
    list.replaceChildren(...views.map((v) => v.row));
    paint(clock.time);
  }
  function paint(t) {
    jobs.forEach((j, i) => {
      const v = views[i];
      const p = copyProgress(j, t);
      v.fill.style.width = `${(p.fraction * 100).toFixed(2)}%`;
      v.track.setAttribute("aria-valuenow", String(Math.round(p.fraction * 100)));
      v.row.dataset.state = p.state;
      if (j.refused) {
        v.state.textContent = "용량 부족";
        v.time.textContent = "—";
        v.result.textContent = "복사할 수 없음";
        return;
      }
      v.state.textContent = p.state === "done" ? "완료" : p.state === "copying" ? `${p.copiedGb}GB / ${j.sizeGb}GB` : "대기";
      v.time.textContent = fmt(Math.max(0, Math.min(t, j.seconds.value)));
      v.result.textContent = p.state === "done" ? `완료 ${fmt(j.seconds.value)}` : "";
    });
    clockLine.textContent = t <= IDLE ? `실행 전 · 가상 시간을 ${playbackSpeed}배 빠르게 재생합니다 (모든 속도에 동일)` : `가상 시간 ${Math.max(0, t).toFixed(1)} s · ${playbackSpeed}배 빠르게 재생`;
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
    destroy: () => clock.destroy(),
  };
}
