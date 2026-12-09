import { observePlayback } from "./playback-visibility.js";
// Synchronized task lanes: every lane starts on the same signal and is drawn from its own evidence.
import { lifecycleAt } from "../../engine/experience.mjs";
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
    for (let x = 0; x <= w; x += 4)
      g.lineTo(
        x,
        h *
          (base -
            amp * Math.sin((x / w) * Math.PI * freq + base * 9) -
            amp * 0.5 * Math.sin((x / w) * Math.PI * freq * 2.3)),
      );
    g.lineTo(w, h);
    g.fill();
  }
  artCache = { key, canvas: c };
  return c;
}

function drawTiles(canvas, life, mode, t, idlePreview = false) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth,
    hh = canvas.clientHeight;
  if (w <= 0 || hh <= 0) return;
  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(hh * dpr)
  ) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
  }
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const art = artwork(Math.round(w), Math.round(hh));
  g.fillStyle = cssVar("--idle");
  g.fillRect(0, 0, w, hh);
  if (idlePreview && t < 0) {
    g.globalAlpha = 1;
    g.drawImage(art, 0, 0, w, hh);
    g.globalAlpha = 1;
    return;
  }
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
  if (idlePreview) return;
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

// Opt-in photo scene: each of the 32 tiles is one photo in a batch correction-and-export job.
// Queued photos are the dull originals, a running photo wipes from before to after, a finished one is corrected.
const PHOTO_SRC = new URL("../assets/work-scenes/mountain-lake.jpg", import.meta.url).href;
let photo = null;
const photoWaiters = new Set();
function photoImage(onReady) {
  if (!photo) {
    photo = new Image();
    photo.decoding = "async";
    photo.addEventListener("load", () => {
      photoWaiters.forEach((fn) => fn());
      photoWaiters.clear();
    });
    photo.src = PHOTO_SRC;
  }
  if (!photo.complete || !photo.naturalWidth) {
    photoWaiters.add(onReady);
    return null;
  }
  return photo;
}
// Deterministic crops so the 32 photos read as different shots of one trip.
function photoCrop(i, img, aspect) {
  const r = (n) => {
    const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  const scale = 0.34 + r(1) * 0.4;
  let cw = img.naturalWidth * scale,
    ch = cw / aspect;
  if (ch > img.naturalHeight) {
    ch = img.naturalHeight;
    cw = ch * aspect;
  }
  return [
    r(2) * (img.naturalWidth - cw),
    r(3) * (img.naturalHeight - ch),
    cw,
    ch,
  ];
}
export function photoGrid(w, hh) {
  const cols = w / hh > 1.2 ? 8 : 4;
  const rows = 32 / cols;
  const gap = w < 160 ? 2 : 4;
  return {
    cols,
    rows,
    gap,
    cw: (w - gap * (cols - 1)) / cols,
    ch: (hh - gap * (rows - 1)) / rows,
  };
}
let sheetCache = null;
function photoSheets(img, w, hh, dpr) {
  const key = `${w}x${hh}@${dpr}`;
  if (sheetCache?.key === key) return sheetCache;
  const grid = photoGrid(w, hh);
  const make = (corrected) => {
    const c = document.createElement("canvas");
    c.width = Math.round(w * dpr);
    c.height = Math.round(hh * dpr);
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < 32; i++) {
      const x = (i % grid.cols) * (grid.cw + grid.gap),
        y = Math.floor(i / grid.cols) * (grid.ch + grid.gap);
      g.save();
      g.beginPath();
      g.roundRect(x, y, grid.cw, grid.ch, Math.min(4, grid.cw / 8));
      g.clip();
      g.drawImage(img, ...photoCrop(i, img, grid.cw / grid.ch), x, y, grid.cw, grid.ch);
      if (corrected) {
        // Corrected: a little more contrast and warmth.
        g.globalCompositeOperation = "soft-light";
        g.fillStyle = "rgba(255, 222, 180, 0.3)";
        g.fillRect(x, y, grid.cw, grid.ch);
      } else {
        // Original: flat, grey and underexposed.
        g.globalCompositeOperation = "saturation";
        g.fillStyle = "rgba(128, 128, 128, 0.75)";
        g.fillRect(x, y, grid.cw, grid.ch);
        g.globalCompositeOperation = "source-over";
        g.fillStyle = "rgba(40, 44, 52, 0.38)";
        g.fillRect(x, y, grid.cw, grid.ch);
      }
      g.restore();
    }
    return c;
  };
  sheetCache = { key, grid, before: make(false), after: make(true) };
  return sheetCache;
}

/**
 * "How it works" view of the CPU experience: the discrete-event engine's own schedule, one row per core.
 * Each bar is one photo from its simulated start to end on the worker that ran it; every lane shares the
 * same time axis (span), so a faster virtual processor visibly finishes the same 32 bars sooner.
 */
function drawCores(canvas, timeline, t, span) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth,
    hh = canvas.clientHeight;
  if (w <= 0 || hh <= 0) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
  }
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hh);
  const tiles = timeline.tiles ?? [];
  const cores = Math.max(1, ...tiles.map((x) => (x.worker ?? 0) + 1));
  const text = cssVar("--text"),
    muted = cssVar("--muted"),
    accent = cssVar("--accent"),
    surface = cssVar("--surface") || "#fff";
  const font = (size, weight = 500) => `${weight} ${size}px system-ui, -apple-system, sans-serif`;
  // Narrow lanes (phones): core numbers only, and axis labels at the start and end.
  const narrow = w < 200;
  const labelW = narrow ? 14 : 44,
    axisH = 20,
    plotW = Math.max(1, w - labelW - 4),
    rowGap = 6,
    rowH = Math.max(8, (hh - axisH - rowGap * (cores - 1)) / cores);
  const X = (sec) => labelW + (Math.max(0, sec) / span) * plotW;
  g.textBaseline = "middle";
  for (let c = 0; c < cores; c++) {
    const y = c * (rowH + rowGap);
    g.fillStyle = muted;
    g.font = font(11);
    g.textAlign = "left";
    g.fillText(narrow ? String(c + 1) : `코어 ${c + 1}`, 0, y + rowH / 2);
    // Track: the whole span the slowest lane needs.
    g.fillStyle = text;
    g.globalAlpha = 0.06;
    g.fillRect(labelW, y, plotW, rowH);
    g.globalAlpha = 1;
    for (const tile of tiles) {
      if ((tile.worker ?? 0) !== c || tile.end == null) continue;
      const x0 = X(tile.start),
        x1 = X(tile.end);
      if (t >= tile.end) {
        g.fillStyle = accent;
        g.fillRect(x0, y, x1 - x0, rowH);
      } else if (t >= tile.start) {
        const xp = X(t);
        g.fillStyle = accent;
        g.globalAlpha = 0.55;
        g.fillRect(x0, y, xp - x0, rowH);
        g.globalAlpha = 1;
        g.strokeStyle = accent;
        g.lineWidth = 1.5;
        g.strokeRect(x0 + 0.75, y + 0.75, x1 - x0 - 1.5, rowH - 1.5);
      } else {
        // Planned by the engine but not started yet.
        g.strokeStyle = muted;
        g.globalAlpha = 0.35;
        g.lineWidth = 1;
        g.strokeRect(x0 + 0.5, y + 0.5, x1 - x0 - 1, rowH - 1);
        g.globalAlpha = 1;
      }
      // A thin gap between photos so each of the 32 stays countable.
      g.fillStyle = surface;
      g.fillRect(x1 - 1, y, 1, rowH);
    }
  }
  // Time axis shared by every lane, one tick per second, and this lane's finish line.
  const axisY = hh - axisH + 4;
  g.fillStyle = muted;
  g.font = font(11);
  const lastSec = Math.floor(span + 1e-9);
  for (let sec = 0; sec <= lastSec; sec++) {
    const x = X(sec);
    g.globalAlpha = 0.5;
    g.fillRect(x, axisY - 4, 1, 4);
    g.globalAlpha = 1;
    // Labels stay inside the plot: the first starts at its tick, the last ends at it.
    g.textAlign = sec === 0 ? "left" : x > labelW + plotW - 14 ? "right" : "center";
    if (!narrow || sec === 0 || sec === lastSec) g.fillText(`${sec}초`, x, axisY + 7);
  }
  if (timeline.end != null && t >= 0) {
    const now = Math.min(t, timeline.end);
    const x = X(now);
    g.fillStyle = t >= timeline.end ? accent : text;
    g.fillRect(x - 1, 0, 2, hh - axisH);
  }
}

function drawPhotos(canvas, life, t, idlePreview, repaint) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth,
    hh = canvas.clientHeight;
  if (w <= 0 || hh <= 0) return;
  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(hh * dpr)
  ) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
  }
  const g = canvas.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  const img = photoImage(repaint);
  if (!img) return;
  const { grid, before, after } = photoSheets(img, Math.round(w), Math.round(hh), dpr);
  g.drawImage(before, 0, 0);
  if (idlePreview && t < 0) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const accent = cssVar("--accent");
  life.tiles.forEach((tile, i) => {
    const x = (i % grid.cols) * (grid.cw + grid.gap),
      y = Math.floor(i / grid.cols) * (grid.ch + grid.gap);
    const sx = x * dpr,
      sy = y * dpr;
    if (tile.state === "done") {
      // A finished photo shows as its corrected version; no badge on top of the image.
      g.drawImage(after, sx, sy, grid.cw * dpr, grid.ch * dpr, x, y, grid.cw, grid.ch);
    } else if (tile.state === "running") {
      const pw = grid.cw * Math.max(0, Math.min(1, tile.progress));
      if (pw > 0)
        g.drawImage(after, sx, sy, pw * dpr, grid.ch * dpr, x, y, pw, grid.ch);
      g.fillStyle = "rgba(255, 255, 255, 0.9)";
      g.fillRect(x + pw - 1, y, 2, grid.ch);
      g.strokeStyle = accent;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(x + 1, y + 1, grid.cw - 2, grid.ch - 2, Math.min(4, grid.cw / 8));
      g.stroke();
    }
  });
}

/**
 * scene: "tiles" (default abstract artwork) or "photos" (batch photo correction; one photo per tile).
 * progressText: optional (done, total) → label for the lane footer.
 * lanes: [{ id, title, subtitle, completion (evidenced), timeline, control? (element placed in the lane header) }]
 * speed: 1 = real time, 0.25 = four times slower (uniform for all lanes)
 */
export function createRenderLanes(
  root,
  {
    lanes,
    speed = 1,
    onFinish,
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
  const list = h("div", { class: `rlanes${compact ? " compact" : ""}` });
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
        class: "tiles",
        role: "img",
        "aria-label": scene === "photos"
          ? `${l.title} 사진 32장 보정·내보내기 과정`
          : idlePreview
          ? `${l.title} 작업 이미지 완성 과정`
          : `${l.title} 타일 진행`,
      });
      const time = h(
        "span",
        { class: "rl-time mono", "aria-live": "off" },
        "0.00 s",
      );
      const prog = h("span", { class: "rl-prog mono" }, "");
      const result = h("span", { class: "rl-result" });
      const note = h("p", { class: "rl-note" });
      const row = h(
        "article",
        {
          class: "rlane",
          "data-lane": l.id,
          "data-mode": l.timeline.mode,
          hidden: focus !== null && focus !== l.id,
        },
        h(
          "header",
          { class: "rl-head" },
          h(
            "div",
            {},
            h(`h${headingLevel}`, {}, l.title),
            compact ? null : h("p", { class: "muted" }, l.subtitle),
            l.control ?? null,
          ),
          evTag(l.completion.class),
        ),
        canvas,
        h(
          "div",
          { class: "rl-foot" },
          h(
            "span",
            { class: "rl-mode" },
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
      v.row.classList.toggle("finished", finished);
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
export { CLOCK_IDLE as IDLE };
