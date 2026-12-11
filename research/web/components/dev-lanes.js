// Development task lanes: a terminal per lane showing a REAL recorded tsc run (or a live run on this device).
// Phase boundaries come from tsc's own timers in the recording. Nothing is interpolated except the
// elapsed-time counter and the bar position inside the current phase (display only).
import { devLifecycleAt } from "../../engine/index.mjs";
import { h, evTag, fmtS, cssVar } from "../../../web/ui.js";
import { createPlayback } from "../../../web/components/playback.js";

const MODE_TEXT = {
  "measured-replay": "실측 기록 재생",
  live: "실제 실행 · 이 기기",
  none: "기록 없음",
};
const PHASE_COLOR = { startup: "--muted", program: "--job-2", bind: "--job-3", check: "--job-1", emit: "--job-4", exit: "--muted" };

function drawBar(canvas, phases, end, t) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth,
    hh = canvas.clientHeight;
  if (!w || !hh) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
  }
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = cssVar("--idle");
  g.fillRect(0, 0, w, hh);
  if (!end || !phases.length) return;
  for (const p of phases) {
    const x0 = (p.start / end) * w,
      x1 = (Math.min(p.end, Math.max(0, t)) / end) * w;
    if (x1 <= x0) continue;
    g.fillStyle = cssVar(PHASE_COLOR[p.id] ?? "--muted");
    g.fillRect(x0, 0, x1 - x0, hh);
  }
  g.fillStyle = cssVar("--surface");
  for (const p of phases.slice(1)) g.fillRect((p.start / end) * w, 0, 1, hh);
}

/**
 * lanes: [{ id, title, subtitle, completion, timeline: {mode, phases, end, log, command}, control? }]
 */
export function createDevLanes(root, { lanes, speed = 1, onFinish, compact = false, focus = null }) {
  const list = h("div", { class: `r-research__dlanes${compact ? " c-compact" : ""}` });
  root.append(list);
  let views = [];
  const clock = createPlayback({
    speed,
    onFrame: paint,
    isDone: (t) => lanes.every((l) => (l.timeline.mode === "live" ? l.timeline.end !== null && t >= l.timeline.end : l.timeline.end === null || t >= l.timeline.end)),
    onFinish: () => onFinish?.(),
  });

  function build() {
    list.replaceChildren();
    views = lanes.map((l) => {
      const term = h("div", { class: "r-research__term c-text--mono", role: "log", "aria-label": `${l.title} 터미널` });
      const bar = h("canvas", { class: "r-research__phasebar", role: "img", "aria-label": `${l.title} 빌드 단계 진행` });
      const time = h("span", { class: "c-render__rl-time c-text--mono" }, "0.00 s");
      const result = h("span", { class: "c-render__rl-result" });
      const logBox = h("pre", { class: "r-research__term-log c-text--mono" });
      const logDetails = l.timeline.log ? h("details", { class: "c-prov" }, h("summary", {}, "기록된 tsc 출력 전체 보기"), logBox) : null;
      const row = h(
        "article",
        { class: "r-research__dlane", "data-lane": l.id, "data-mode": l.timeline.mode, hidden: focus !== null && focus !== l.id },
        h("header", { class: "c-render__rl-head" }, h("div", {}, h("h3", {}, l.title), compact ? null : h("p", { class: "c-text--muted muted" }, l.subtitle), l.control ?? null), evTag(l.completion.class)),
        term,
        bar,
        h("div", { class: "c-render__rl-foot" }, h("span", { class: "c-render__rl-mode" }, MODE_TEXT[l.timeline.mode] ?? l.timeline.mode), time, result),
        compact ? null : logDetails,
      );
      if (logDetails) logBox.textContent = l.timeline.log;
      list.append(row);
      return { term, bar, time, result, row, key: "" };
    });
    paint(clock.time);
  }

  function termLines(l, life) {
    const out = [{ cls: "cmd", text: `$ ${l.timeline.command ?? "tsc -p tsconfig.json"}` }];
    if (l.timeline.mode === "none") {
      out.push({ cls: "muted", text: "이 구성으로 측정한 기록이 없습니다." }, { cls: "muted", text: "값을 만들어 내지 않습니다 (미확인)." });
      return out;
    }
    if (life.jobState === "waiting") {
      out.push({ cls: "muted", text: "시작 신호 대기 중" });
      return out;
    }
    for (const ln of life.lines) {
      const p = l.timeline.phases.find((x) => x.id === ln.phase);
      out.push({ cls: "ok", text: `✓ ${p.label}`, right: `${(p.end - p.start).toFixed(2)} s` });
    }
    if (life.jobState === "running") out.push({ cls: "run", text: `… ${life.phase?.label ?? "실행 중"}` });
    if (life.jobState === "completed") out.push({ cls: "done", text: `빌드 완료 · exit ${l.timeline.exitCode ?? 0}`, right: fmtS(l.timeline.end) });
    return out;
  }

  function paint(simT) {
    lanes.forEach((l, i) => {
      const v = views[i];
      if (!v) return;
      const life = devLifecycleAt(l.timeline, simT);
      const lines = termLines(l, life);
      const key = lines.map((x) => x.text).join("|");
      if (key !== v.key) {
        v.key = key;
        v.term.replaceChildren(...lines.map((x) => h("div", { class: `c-tl ${x.cls === "muted" ? "c-text--muted" : ""}`, "data-state": x.cls }, h("span", {}, x.text), x.right ? h("span", { class: "c-terminal--r" }, x.right) : null)));
      }
      drawBar(v.bar, l.timeline.phases ?? [], l.timeline.end, simT);
      const end = l.timeline.end;
      const finished = end !== null && simT >= end;
      v.time.textContent = l.timeline.mode === "none" ? "—" : `${Math.max(0, end !== null ? Math.min(simT, end) : simT).toFixed(2)} s`;
      v.row.classList.toggle("c-finished", finished);
      v.result.textContent = finished ? `완료 ${fmtS(l.completion.value ?? end)}` : l.timeline.mode === "none" ? "미확인" : "";
    });
  }

  build();
  const onResize = () => paint(clock.time);
  window.addEventListener("resize", onResize);
  return {
    run: () => clock.run(),
    pause: () => clock.pause(),
    resume: () => clock.resume(),
    reset: () => clock.reset(),
    redraw: () => clock.redraw(),
    setLanes(next) {
      lanes = next;
      build();
    },
    setFocus(id) {
      focus = id;
      views.forEach((v, i) => (v.row.hidden = focus !== null && focus !== lanes[i].id));
    },
    setSpeed: (s) => clock.setSpeed(s),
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
      clock.destroy();
      window.removeEventListener("resize", onResize);
    },
  };
}
