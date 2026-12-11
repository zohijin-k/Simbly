import { drawTiles, drawCores, drawPhotos } from "./render-lane-art.js";
import { observePlayback } from "./playback-visibility.js";
// Synchronized task lanes: every lane starts on the same signal and is drawn from its own evidence.
import { lifecycleAt } from "../../engine/experience.mjs";
import { h, evTag, fmtS } from "../ui.js";
import { createPlayback } from "./playback.js";

const MODE_TEXT = {
  "measured-replay": "실측 재생 · 타일별 기록",
  "measured-completion": "실측 · 완료 시점만 기록",
  model: "모델 기반 재현",
  live: "실제 실행 · 이 기기",
  none: "근거 없음",
};
export function createRenderLanes(
  root,
  {
    lanes,
    speed = 1,
    onFinish = undefined,
    compact = false,
    focus = null,
    modeText = null,
    headingLevel = 3,
    idlePreview = false,
    progressLabel = "타일",
    scene = "tiles",
    secondUnit = " s",
    progressText = null,
    view = "photos",
  },
) {
  const list = h("div", { class: `c-render__rlanes${compact ? " c-compact" : ""}` });
  root.append(list);
  let views = [];
  const live = (l) => l.timeline.mode === "live";
  const clock = createPlayback({
    speed,
    onFrame: paint,
    isDone: (t) =>
      lanes.every((l) =>
        l.timeline.end === null ? !live(l) : t >= l.timeline.end,
      ),
    onFinish: () => onFinish?.(),
  });

  const visibility = idlePreview ? observePlayback(root, clock) : null;

  function build() {
    list.replaceChildren();
    views = lanes.map((l) => {
      const canvas = h("canvas", {
        class: "c-render__tiles",
        role: "img",
        "aria-label": scene === "photos"
          ? `${l.title} 사진 32장 보정·내보내기 과정`
          : idlePreview
          ? `${l.title} 작업 이미지 완성 과정`
          : `${l.title} 타일 진행`,
      });
      const time = h(
        "span",
        { class: "c-render__rl-time c-text--mono", "aria-live": "off" },
        "0.00 s",
      );
      const prog = h("span", { class: "c-render__rl-prog c-text--mono" }, "");
      const result = h("span", { class: "c-render__rl-result" });
      const note = h("p", { class: "c-render__rl-note" });
      const row = h(
        "article",
        {
          class: "c-render__rlane",
          "data-lane": l.id,
          "data-mode": l.timeline.mode,
          hidden: focus !== null && focus !== l.id,
        },
        h(
          "header",
          { class: "c-render__rl-head" },
          h(
            "div",
            {},
            h(/** @type {keyof HTMLElementTagNameMap} */ (`h${headingLevel}`), {}, l.title),
            compact ? null : h("p", { class: "c-text--muted muted" }, l.subtitle),
            l.control ?? null,
          ),
          evTag(l.completion.class),
        ),
        canvas,
        h(
          "div",
          { class: "c-render__rl-foot" },
          h(
            "span",
            { class: "c-render__rl-mode" },
            modeText?.[l.timeline.mode] ??
              MODE_TEXT[l.timeline.mode] ??
              l.timeline.mode,
          ),
          prog,
          time,
          result,
        ),
        compact ? null : note,
      );
      canvas.dataset.label = canvas.getAttribute("aria-label");
      list.append(row);
      return { canvas, time, prog, result, note, row };
    });
    paint(clock.time);
  }

  // Shared time axis for the core view: the slowest lane's finish.
  const span = () => Math.max(1, ...lanes.map((l) => l.timeline.end ?? 0));

  function paint(simT) {
    lanes.forEach((l, i) => {
      const v = views[i];
      if (!v) return;
      const life = live(l)
        ? liveLifecycle(l.timeline, simT)
        : lifecycleAt(l.timeline, simT);
      if (scene === "photos" && view === "cores")
        drawCores(v.canvas, l.timeline, simT, span());
      else if (scene === "photos")
        drawPhotos(v.canvas, life, simT, idlePreview, () => paint(clock.time));
      else drawTiles(v.canvas, life, l.timeline.mode, simT, idlePreview);
      const end = l.timeline.end;
      const finished = end !== null && simT >= end;
      v.row.dataset.phase = simT < 0 ? "ready" : finished ? "done" : "running";
      v.time.textContent =
        idlePreview && simT < 0
          ? "작업 준비"
          : end === null && !live(l)
            ? "—"
            : `${Math.max(0, Math.min(simT, end ?? simT)).toFixed(2)}${secondUnit}`;
      const done = life.tiles.filter((x) => x.state === "done").length;
      v.prog.textContent =
        l.timeline.mode === "none"
          ? ""
          : l.timeline.mode === "measured-completion" && !finished
            ? "진행 기록 없음"
            : progressText
              ? progressText(done, 32)
              : `${progressLabel} ${done}/32`;
      v.row.classList.toggle("c-finished", finished);
      v.result.textContent = finished
        ? `완료 ${fmtS(l.completion.value ?? end)}`
        : l.timeline.mode === "none"
          ? "미확인"
          : "";
      if (v.note) v.note.textContent = life.notes?.[0] ?? "";
    });
  }

  function liveLifecycle(tl, t) {
    const tiles = Array.from({ length: 32 }, (_, i) => {
      const r = tl.tiles.find((x) => x.tile === i);
      if (!r) return { state: "queued", progress: 0 };
      if (t >= r.end) return { state: "done", progress: 1 };
      if (t >= r.start)
        return {
          state: "running",
          progress: (t - r.start) / (r.end - r.start),
        };
      return { state: "queued", progress: 0 };
    });
    return {
      tiles,
      notes:
        t < 0
          ? []
          : tl.end === null
            ? ["이 기기에서 실제로 계산하는 중"]
            : ["이 기기 실제 실행 기록"],
    };
  }

  build();
  const onResize = () => paint(clock.time);
  window.addEventListener("resize", onResize);
  const resizeObserver = idlePreview ? new ResizeObserver(onResize) : null;
  resizeObserver?.observe(root);
  return {
    run: () => clock.run(),
    pause: () => clock.pause(),
    resume: () => clock.resume(),
    reset: () => clock.reset(),
    setLanes(next) {
      lanes = next;
      build();
    },
    setFocus(id) {
      focus = id;
      views.forEach(
        (v, i) => (v.row.hidden = focus !== null && focus !== lanes[i].id),
      );
    },
    setSpeed: (s) => clock.setSpeed(s),
    /** "photos" (the work itself) or "cores" (the engine's per-core schedule) in the same canvas. */
    setView(next) {
      view = next;
      list.dataset.view = view;
      views.forEach((v) =>
        v.canvas.setAttribute(
          "aria-label",
          view === "cores"
            ? "코어별 작업 배치: 사진 32장이 어느 코어에서 언제 처리되는지"
            : v.canvas.dataset.label,
        ),
      );
      paint(clock.time);
    },
    get running() {
      return clock.running;
    },
    get paused() {
      return clock.paused;
    },
    get time() {
      return clock.time;
    },
    destroy() {
      visibility?.destroy();
      clock.destroy();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", onResize);
    },
  };
}
