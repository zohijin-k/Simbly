// Blender render lanes: replay REAL Blender 4.5.17 runs recorded under BLD-1 (Cycles CPU, self-authored scene).
// One shared clock (playback.js) starts every lane on the same signal. Per lane, from the recording only:
//   - elapsed time until the recorded completion (spawn → image saved, exit);
//   - progress: Blender's own progress lines when the registered B4 rule accepted them, otherwise NONE — the lane
//     says "진행률 미측정" and shows no bar fraction (never interpolated or invented);
//   - at completion, the image this Blender build actually rendered for that preset (kept by the recorder).
// Unknown lanes (no record) never run and never get a value.
import { blenderLifecycleAt } from "../../engine/index.mjs";
import { h, evTag, fmtS } from "../../../web/ui.js";
import { createPlayback } from "../../../web/components/playback.js";

export function createBlenderLanes(root, { lanes, onFinish, speed = 1 }) {
  const views = lanes.map((l) => {
    const known = l.timeline && l.timeline.mode !== "none";
    const img = l.image ? h("img", { class: "r-research__bl-img", src: l.image, alt: `Blender가 렌더한 결과 이미지 (${l.presetText})`, loading: "lazy", hidden: true }) : null;
    const status = h("span", { class: "bl-status c-text--small" }, known ? "대기" : "기록 없음 — 실행하지 않음");
    const clock = h("span", { class: "r-research__bl-clock c-text--mono" }, known ? "0.00 s" : "—");
    const bar = h("span", { class: "r-research__bl-bar" });
    const result = h("span", { class: "bl-result c-text--small" });
    const row = h(
      "div",
      { class: "r-research__blane", "data-state": known ? "known" : "unknown", "data-lane": l.id, "data-mode": l.timeline?.mode ?? "none" },
      h("div", { class: "bl-head" }, h("strong", {}, l.title), " ", evTag(l.completion.class), h("div", { class: "c-text--small c-text--muted muted" }, l.subtitle)),
      h("div", { class: "r-research__bl-view", "aria-hidden": known ? null : "true" }, img, h("span", { class: "r-research__bl-overlay" }, status), known && l.timeline.mode === "measured-progress-replay" ? h("span", { class: "r-research__bl-track" }, bar) : null),
      h("div", { class: "r-research__bl-foot" }, clock, result, l.flag ? h("span", { class: "c-text--small c-text--muted muted", "data-flag": "repeatability" }, l.flag) : null),
    );
    root.append(row);
    return { l, known, row, img, status, clock, bar, result };
  });
  const ends = views.filter((v) => v.known).map((v) => v.l.timeline.end);
  const maxEnd = ends.length ? Math.max(...ends) : 0;

  function frame(t) {
    for (const v of views) {
      if (!v.known) continue;
      const s = blenderLifecycleAt(v.l.timeline, t);
      v.row.classList.toggle("c-running", s.jobState === "running");
      v.row.classList.toggle("c-finished", s.jobState === "completed");
      v.clock.textContent = `${Math.max(0, Math.min(t, v.l.timeline.end)).toFixed(2)} s`;
      if (s.jobState === "waiting" || t < 0) {
        v.status.textContent = "대기";
        if (v.img) v.img.hidden = true;
        v.result.textContent = "";
      } else if (s.jobState === "running") {
        v.status.textContent = s.progress === null ? "렌더 중 · 진행률 미측정 (시작·완료 시각만 실측)" : `렌더 중 · Blender 진행 ${(s.progress * 100).toFixed(0)}%`;
        if (s.progress !== null) v.bar.style.width = `${(s.progress * 100).toFixed(1)}%`;
        if (v.img) v.img.hidden = true;
        v.result.textContent = "";
      } else if (s.jobState === "completed") {
        v.status.textContent = v.img ? "" : "완료";
        if (v.img) v.img.hidden = false;
        if (s.progress !== null) v.bar.style.width = "100%";
        const r = v.l.completion.range;
        v.result.textContent = `완료 ${fmtS(v.l.timeline.end)}${r ? ` · 반복 ${v.l.completion.n}회 범위 ${r[0].toFixed(2)}–${r[1].toFixed(2)} s` : ""}`;
      }
    }
  }
  const pb = createPlayback({ onFrame: frame, isDone: (t) => t >= maxEnd, onFinish, speed });
  frame(-1);
  return {
    run: () => (maxEnd > 0 ? pb.run() : null),
    pause: () => pb.pause(),
    resume: () => pb.resume(),
    reset: () => pb.reset(),
    setSpeed: (s) => pb.setSpeed(s),
    destroy: () => pb.destroy(),
    get running() {
      return pb.running;
    },
    get paused() {
      return pb.paused;
    },
  };
}
