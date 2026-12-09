// Synchronized task lanes: every lane starts on the same signal and is drawn from its own evidence.
import { lifecycleAt } from "../../engine/index.mjs";
import { h, evTag, fmtS, cssVar } from "../ui.js";
import { createPlayback, IDLE as CLOCK_IDLE } from "./playback.js";

const MODE_TEXT = {
  "measured-replay": "실측 재생 · 타일별 기록",
  "measured-completion": "실측 · 완료 시점만 기록",
  model: "모델 기반 재현",
  live: "실제 실행 · 이 기기",
  none: "근거 없음",
};
const COLS = 8,
  ROWS = 4;

let artCache = null;
function artwork(w, h) {
  const key = `${w}x${h}:${document.documentElement.dataset.theme ?? ""}`;
  if (artCache?.key === key) return artCache.canvas;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  // Original abstract landscape (procedural; no third-party asset).
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#f2b98f");
  sky.addColorStop(0.55, "#f7e3c8");
  sky.addColorStop(1, "#d9e6dc");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#fff4dd";
  g.beginPath();
  g.arc(w * 0.72, h * 0.34, h * 0.13, 0, Math.PI * 2);
  g.fill();
  const layers = [
    ["#9bb8a4", 0.58, 0.07, 1.7],
    ["#6f957f", 0.68, 0.06, 2.6],
    ["#3f6b55", 0.8, 0.05, 3.9],
    ["#2b4a3c", 0.92, 0.035, 6.1],
  ];
  for (const [col, base, amp, freq] of layers) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, h * (base - amp * Math.sin((x / w) * Math.PI * freq + base * 9) - amp * 0.5 * Math.sin((x / w) * Math.PI * freq * 2.3)));
    g.lineTo(w, h);
    g.fill();
  }
  artCache = { key, canvas: c };
  return c;
}

function drawTiles(canvas, life, mode, t) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth,
    hh = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
  }
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const art = artwork(Math.round(w), Math.round(hh));
  g.fillStyle = cssVar("--idle");
  g.fillRect(0, 0, w, hh);
  const tw = w / COLS,
    th = hh / ROWS;
  life.tiles.forEach((tile, i) => {
    const x = (i % COLS) * tw,
      y = Math.floor(i / COLS) * th;
    if (tile.state === "done") g.drawImage(art, x, y, tw, th, x, y, tw, th);
    else if (tile.state === "running") {
      const ph = th * Math.max(0, Math.min(1, tile.progress));
      g.drawImage(art, x, y, tw, ph, x, y, tw, ph);
      g.strokeStyle = cssVar("--accent");
      g.lineWidth = 2;
      g.strokeRect(x + 1, y + 1, tw - 2, th - 2);
    } else if (tile.state === "opaque") {
      const pulse = 0.25 + 0.2 * Math.sin(t * 9 + i * 0.4);
      g.globalAlpha = pulse;
      g.fillStyle = cssVar("--muted");
      g.fillRect(x + 2, y + 2, tw - 4, th - 4);
      g.globalAlpha = 1;
    }
  });
  g.strokeStyle = cssVar("--surface");
  g.lineWidth = 1;
  g.beginPath();
  for (let c = 1; c < COLS; c++) {
    g.moveTo(c * tw, 0);
    g.lineTo(c * tw, hh);
  }
  for (let r = 1; r < ROWS; r++) {
    g.moveTo(0, r * th);
    g.lineTo(w, r * th);
  }
  g.stroke();
  if (mode === "none") {
    g.fillStyle = cssVar("--muted");
    g.font = "14px system-ui";
    g.textAlign = "center";
    g.fillText("근거 부족 — 값을 표시하지 않습니다", w / 2, hh / 2);
  }
}

/**
 * lanes: [{ id, title, subtitle, completion (evidenced), timeline, control? (element placed in the lane header) }]
 * speed: 1 = real time, 0.25 = four times slower (uniform for all lanes)
 */
export function createRenderLanes(root, { lanes, speed = 1, onFinish, compact = false, focus = null, modeText = null }) {
  const list = h("div", { class: `rlanes${compact ? " compact" : ""}` });
  root.append(list);
  let views = [];
  const live = (l) => l.timeline.mode === "live";
  const clock = createPlayback({
    speed,
    onFrame: paint,
    isDone: (t) => lanes.every((l) => (l.timeline.end === null ? !live(l) : t >= l.timeline.end)),
    onFinish: () => onFinish?.(),
  });

  function build() {
    list.replaceChildren();
    views = lanes.map((l) => {
      const canvas = h("canvas", { class: "tiles", role: "img", "aria-label": `${l.title} 타일 진행` });
      const time = h("span", { class: "rl-time mono", "aria-live": "off" }, "0.00 s");
      const prog = h("span", { class: "rl-prog mono" }, "");
      const result = h("span", { class: "rl-result" });
      const note = h("p", { class: "rl-note" });
      const row = h(
        "article",
        { class: "rlane", "data-lane": l.id, "data-mode": l.timeline.mode, hidden: focus !== null && focus !== l.id },
        h("header", { class: "rl-head" }, h("div", {}, h("h3", {}, l.title), compact ? null : h("p", { class: "muted" }, l.subtitle), l.control ?? null), evTag(l.completion.class)),
        canvas,
        h("div", { class: "rl-foot" }, h("span", { class: "rl-mode" }, modeText?.[l.timeline.mode] ?? MODE_TEXT[l.timeline.mode] ?? l.timeline.mode), prog, time, result),
        compact ? null : note,
      );
      list.append(row);
      return { canvas, time, prog, result, note, row };
    });
    paint(clock.time);
  }

  function paint(simT) {
    lanes.forEach((l, i) => {
      const v = views[i];
      if (!v) return;
      const life = live(l) ? liveLifecycle(l.timeline, simT) : lifecycleAt(l.timeline, simT);
      drawTiles(v.canvas, life, l.timeline.mode, simT);
      const end = l.timeline.end;
      const finished = end !== null && simT >= end;
      v.time.textContent = end === null && !live(l) ? "—" : `${Math.max(0, Math.min(simT, end ?? simT)).toFixed(2)} s`;
      const done = life.tiles.filter((x) => x.state === "done").length;
      v.prog.textContent = l.timeline.mode === "none" ? "" : l.timeline.mode === "measured-completion" && !finished ? "진행 기록 없음" : `타일 ${done}/32`;
      v.row.classList.toggle("finished", finished);
      v.result.textContent = finished ? `완료 ${fmtS(l.completion.value ?? end)}` : l.timeline.mode === "none" ? "미확인" : "";
      if (v.note) v.note.textContent = life.notes?.[0] ?? "";
    });
  }

  function liveLifecycle(tl, t) {
    const tiles = Array.from({ length: 32 }, (_, i) => {
      const r = tl.tiles.find((x) => x.tile === i);
      if (!r) return { state: "queued", progress: 0 };
      if (t >= r.end) return { state: "done", progress: 1 };
      if (t >= r.start) return { state: "running", progress: (t - r.start) / (r.end - r.start) };
      return { state: "queued", progress: 0 };
    });
    return { tiles, notes: t < 0 ? [] : tl.end === null ? ["이 기기에서 실제로 계산하는 중"] : ["이 기기 실제 실행 기록"] };
  }

  build();
  const onResize = () => paint(clock.time);
  window.addEventListener("resize", onResize);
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
export { CLOCK_IDLE as IDLE };
