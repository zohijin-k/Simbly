// Synchronized frame comparison: N lanes, one input log, one display clock.
import {
  createInputLog,
  logInput,
  createLane,
  createLaneStats,
  estimateDisplay,
  assessBrowser,
  representability,
  inputFingerprint,
  CAMERA_START,
  worldAt,
} from "../../engine/experience.mjs";
import { h, evTag, fmtMs, fmtPct, cssVar } from "../ui.js";
import { quantile } from "../../engine/core.mjs";
import { drawScene, fitCanvas, refreshPalette } from "./scene.js";

const KEYMAP = {
  KeyW: ["forward", 1],
  ArrowUp: ["forward", 1],
  KeyS: ["forward", -1],
  ArrowDown: ["forward", -1],
  KeyA: ["turn", -1],
  ArrowLeft: ["turn", -1],
  KeyD: ["turn", 1],
  ArrowRight: ["turn", 1],
  KeyQ: ["strafe", -1],
  KeyE: ["strafe", 1],
};

export function laneLabel(c) {
  const parts = [`${c.pacing ? "평균 " : ""}${c.targetFps} fps`];
  if (c.pacing > 0) parts.push("간격 고르지 않음");
  else if (c.jitter >= 0.2 || c.spikeMs > 0) parts.push("불규칙");
  if (c.latencyMs > 0) parts.push(`지연 +${c.latencyMs} ms`);
  return parts.join(" · ");
}

export function createFrameLanes(
  root,
  {
    conditions,
    seed = 1,
    autopilot = false,
    compact = false,
    onUpdate,
    onInput,
    onReplayEnd,
    latencyValidated = false,
    initialLog = null,
    big = false,
    detailsStats = false,
    sceneStyle = "research",
    timing = false,
  } = {},
) {
  refreshPalette();
  // Service scenes (landscape, game) pause off-screen and respect reduced motion the same way.
  const ambientScene = sceneStyle === "landscape" || sceneStyle === "game";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let paused = false;
  let visible = true,
    suspendedAt = null,
    destroyed = false;
  const colorScheme = matchMedia("(prefers-color-scheme: dark)");
  let log,
    lanes,
    stats,
    t0,
    raf,
    rafDeltas,
    lastTs,
    replaying,
    replayEnd,
    display,
    browser,
    held,
    drawCosts,
    selfLoad;
  const grid = h("div", {
    class: `lanes lanes-${conditions.length}${compact ? " compact" : ""}${big ? " big" : ""}`,
  });
  const status = h("p", { class: "lane-status", "aria-live": "polite" });
  grid.dataset.timing = String(timing);
  const views = [];
  root.append(grid, status);

  function buildViews() {
    resizeObserver?.disconnect();
    grid.replaceChildren();
    views.length = 0;
    conditions.forEach((c, i) => {
      const canvas = h("canvas", {
        class: "scene",
        tabindex: 0,
        "aria-label": `장면 ${i + 1}: ${laneLabel(c)}. 드래그 또는 W A S D와 방향키로 움직이기`,
        role: "img",
      });
      const statLine = h("p", { class: "lane-stats mono" }, "측정 중…");
      const warn = h("p", { class: "lane-warn", hidden: true });
      // "How it works": one mark per display refresh, newest on the right (filled: a new frame; outline: the
      // previous frame repeated), and each input linked to the first frame that reflects it.
      const tlCanvas = h("canvas", { class: "lane-timeline", "aria-hidden": "true" });
      const tlNote = h("span", { class: "lane-timeline-note" }, "측정 중");
      const timingEl = h("div", { class: "lane-timing" }, tlCanvas, tlNote);
      const fig = h(
        "figure",
        { class: "lane", "data-lane": String(i) },
        h(
          "div",
          { class: "lane-media" },
          canvas,
          h(
            "figcaption",
            { class: "lane-cap" },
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
                { class: "lane-diagnostics" },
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

  function start(prefilledLog = null) {
    paused = false;
    suspendedAt = null;
    cancelAnimationFrame(raf);
    log = prefilledLog ?? createInputLog();
    replaying = Boolean(prefilledLog);
    replayEnd = replaying ? (log.events.at(-1)?.t ?? 0) + 1500 : null;
    lanes = conditions.map((c, i) =>
      createLane({
        id: `lane-${i}`,
        condition: c,
        seed,
        log,
        autopilot: autopilot && !prefilledLog,
      }),
    );
    stats = lanes.map(() => createLaneStats());
    rafDeltas = [];
    drawCosts = [];
    selfLoad = null;
    lastTs = null;
    held = { forward: 0, strafe: 0, turn: 0 };
    t0 = performance.now();
    display = null;
    browser = { degraded: false };
    raf = requestAnimationFrame(tick);
    updateActivity();
  }

  function tick(ts) {
    if (destroyed || paused || suspendedAt !== null) return;
    if (lastTs !== null) rafDeltas.push(ts - lastTs);
    if (rafDeltas.length > 600) rafDeltas.shift();
    lastTs = ts;
    const v = ts - t0;
    const c0 = performance.now();
    lanes.forEach((lane, i) => {
      const r = lane.present(v);
      stats[i].onRefresh(v, r);
      if (r.changed) {
        views[i].lastState = r.state;
        const { ctx, w, h: hh } = fitCanvas(views[i].canvas);
        drawScene(ctx, w, hh, r.state, sceneStyle);
      }
      recordRefresh(views[i], lane, r);
    });
    drawCosts.push(performance.now() - c0);
    if (drawCosts.length > 600) drawCosts.shift();
    if (replaying && v > replayEnd) {
      replaying = false;
      refreshStatus();
      onReplayEnd?.();
    }
    if (rafDeltas.length % 30 === 10) refreshStatus();
    raf = requestAnimationFrame(tick);
  }

  const HISTORY = 48;
  function recordRefresh(view, lane, r) {
    const entry = { changed: r.changed, input: false, applied: null };
    if (view.markInput !== null) {
      entry.input = true;
      view.pending.push({ t: view.markInput, entry });
      view.markInput = null;
    }
    // The first new frame whose world time reaches input + configured delay is the one that shows the input.
    while (
      r.changed &&
      view.pending.length &&
      r.state.sampleT >= view.pending[0].t + lane.condition.latencyMs
    )
      view.pending.shift().entry.applied = entry;
    view.hist.push(entry);
    if (view.hist.length > HISTORY) view.hist.shift();
    if (timing) drawTimeline(view);
  }

  function drawTimeline(view) {
    const { ctx, w, h: hh } = fitCanvas(view.tlCanvas);
    ctx.clearRect(0, 0, w, hh);
    const text = cssVar("--text"),
      accent = cssVar("--accent");
    // At least 6 px per refresh: a narrow caption shows fewer, still readable, recent refreshes.
    const count = Math.max(12, Math.min(HISTORY, Math.floor(w / 6)));
    const slot = w / count,
      top = 8,
      barH = Math.max(4, hh - top);
    const xOf = (k) => w - (view.hist.length - k) * slot;
    view.hist.forEach((e, k) => {
      if (k < view.hist.length - count) return;
      const x = xOf(k) + 1;
      if (e.changed) {
        ctx.fillStyle = accent;
        ctx.fillRect(x, top, slot - 2, barH);
      } else {
        ctx.strokeStyle = text;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, top + 0.5, slot - 3, barH - 1);
        ctx.globalAlpha = 1;
      }
    });
    // Input → the frame that reflects it: a line over the refreshes in between.
    ctx.strokeStyle = text;
    ctx.fillStyle = text;
    ctx.lineWidth = 1.5;
    view.hist.forEach((e, k) => {
      if (!e.input || k < view.hist.length - count) return;
      const x0 = xOf(k) + slot / 2;
      ctx.beginPath();
      ctx.moveTo(x0 - 3.5, 0);
      ctx.lineTo(x0 + 3.5, 0);
      ctx.lineTo(x0, 5);
      ctx.closePath();
      ctx.fill();
      const j = e.applied ? view.hist.indexOf(e.applied) : -1;
      const x1 = j >= 0 ? xOf(j) + slot / 2 : e.applied ? w : null;
      const end = x1 ?? w;
      if (end - x0 > 2) {
        ctx.beginPath();
        ctx.moveTo(x0, 2.5);
        ctx.lineTo(end, 2.5);
        ctx.stroke();
      }
      if (x1 !== null && j >= 0) {
        ctx.beginPath();
        ctx.arc(x1, 2.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function setTiming(on) {
    timing = on;
    grid.dataset.timing = String(on);
    if (!on) return;
    views.forEach(drawTimeline);
    // The notes were last written while hidden (no width): rewrite them now that the timeline has its size.
    if (lanes && rafDeltas?.length) refreshStatus();
  }

  function refreshStatus() {
    display = estimateDisplay(rafDeltas) ?? display;
    browser = assessBrowser(rafDeltas, display?.intervalMs);
    selfLoad =
      drawCosts.length >= 30 && display
        ? {
            lanes: lanes.length,
            drawMsP50: quantile(drawCosts, 0.5),
            drawMsP95: quantile(drawCosts, 0.95),
            fractionOfInterval: quantile(drawCosts, 0.95) / display.intervalMs,
          }
        : selfLoad;
    const snapshot = getStats();
    snapshot.lanes.forEach((l, i) => {
      const s = l.stats;
      views[i].statLine.textContent =
        `표시 간격 ${fmtMs(s.presentedIntervalMedianMs)} · 간격 편차 ${fmtMs(s.presentedIntervalSdMs)} · 반복 표시 ${fmtPct(s.repeatFraction, 0)} · 브라우저 입력→화면 갱신 ${fmtMs(s.inputLatencyMedianMs, 0)}${s.inputLatencySamples ? ` (n=${s.inputLatencySamples})` : ""}${latencyValidated ? "" : " (미검증)"} · 실제 입력→빛: 미확인`;
      const cond = lanes[i].condition;
      // Narrow captions (phones) keep the numbers and drop the words.
      const short = views[i].tlCanvas.clientWidth > 0 && views[i].tlCanvas.clientWidth < 220;
      views[i].tlNote.textContent = [
        s.presentedIntervalMedianMs != null
          ? short
            ? fmtMs(s.presentedIntervalMedianMs)
            : `${fmtMs(s.presentedIntervalMedianMs)}마다 새 장면`
          : "측정 중",
        s.repeatFraction != null ? `반복 ${fmtPct(s.repeatFraction, 0)}` : null,
        cond.latencyMs ? (short ? `+${cond.latencyMs} ms` : `입력 반영 +${cond.latencyMs} ms`) : null,
      ]
        .filter(Boolean)
        .join(" · ");
      const msg = l.representability?.message;
      views[i].warn.hidden = !msg;
      views[i].warn.textContent = msg ?? "";
    });
    status.textContent = [
      display
        ? `화면 갱신 약 ${Math.round(display.hz)} Hz (이 브라우저에서 측정)`
        : "화면 갱신 속도 측정 중",
      browser.degraded ? browser.message : null,
      selfLoadWarning(),
      replaying
        ? "기록한 입력을 다시 재생 중 — 직접 입력은 잠시 무시됩니다"
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    root.classList.toggle("degraded", Boolean(browser.degraded));
    onUpdate?.(snapshot);
  }

  function selfLoadWarning() {
    if (!selfLoad || selfLoad.lanes < 2 || selfLoad.fractionOfInterval < 0.5)
      return null;
    return `여러 화면을 함께 그리는 부하(갱신당 ${selfLoad.drawMsP95.toFixed(1)} ms)가 커서 표시가 조건과 달라질 수 있습니다. ‘하나씩 보기’를 권장합니다.`;
  }

  function getStats() {
    const now = (suspendedAt ?? performance.now()) - t0;
    return {
      t: now,
      display,
      browser,
      selfLoad,
      selfLoadWarning: selfLoadWarning(),
      replaying,
      inputEvents: log.events.length,
      rafSamples: rafDeltas.length,
      inputFingerprint: inputFingerprint(log, now),
      lanes: lanes.map((lane, i) => ({
        id: lane.id,
        condition: lane.condition,
        representability: display
          ? representability(lane.condition, display.hz)
          : null,
        stats: stats[i].summary(),
        inputFingerprint: inputFingerprint(log, now),
      })),
    };
  }

  function push(ev, inputTs) {
    if (replaying || suspendedAt !== null) return;
    const t = performance.now() - t0;
    const e = logInput(log, { ...ev, t });
    // Mark at most one input every 250 ms on the timeline, so a drag reads as a few steps, not a solid band.
    if (ev.kind === "look" || ev.kind === "axes")
      views.forEach((v) => {
        if (e.t - v.lastMarkT < 250) return;
        v.markInput = e.t;
        v.lastMarkT = e.t;
      });
    const its = Math.min(inputTs - t0, e.t);
    lanes.forEach((lane, i) =>
      stats[i].onInput(its, e.t + lane.condition.latencyMs),
    );
    onInput?.(e);
  }

  function onKey(e) {
    const m = KEYMAP[e.code];
    if (!m || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!grid.contains(document.activeElement)) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
      return;
    e.preventDefault();
    if (paused) resume();
    const val = e.type === "keydown" ? m[1] : 0;
    if (e.repeat || held[m[0]] === val) return;
    held = { ...held, [m[0]]: val };
    push({ kind: "axes", ...held }, e.timeStamp);
  }
  let drag = null;
  function onPointerDown(e) {
    if (!(e.target instanceof HTMLCanvasElement)) return;
    e.target.focus({ preventScroll: true });
    if (paused) resume();
    grid.dataset.dragging = "true";
    drag = { x: e.clientX, y: e.clientY };
    e.target.setPointerCapture?.(e.pointerId);
    push({ kind: "manual" }, e.timeStamp);
  }
  function onPointerMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    drag = { x: e.clientX, y: e.clientY };
    push({ kind: "look", dyaw: dx * 0.006, dmove: -dy * 0.02 }, e.timeStamp);
  }
  const onPointerUp = () => {
    drag = null;
    delete grid.dataset.dragging;
  };
  function updateActivity() {
    if (!ambientScene) return;
    const hidden = document.hidden || !visible;
    if (hidden && suspendedAt === null) {
      if (Object.values(held ?? {}).some(Boolean)) {
        held = { forward: 0, strafe: 0, turn: 0 };
        push({ kind: "axes", ...held }, performance.now());
      }
      suspendedAt = performance.now();
      cancelAnimationFrame(raf);
    } else if (!hidden && suspendedAt !== null) {
      t0 += performance.now() - suspendedAt;
      suspendedAt = null;
      lastTs = null;
      if (!paused && !destroyed) raf = requestAnimationFrame(tick);
    }
    root.dataset.activity = hidden
      ? "suspended"
      : paused
        ? "paused"
        : "running";
  }
  const onVisibility = () => {
    if (ambientScene) updateActivity();
    else if (document.hidden) cancelAnimationFrame(raf);
    else if (!paused) start();
  };
  const visibilityObserver =
    ambientScene && typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          updateActivity();
        })
      : null;
  const redrawPaused = () => {
    if (!paused) return;
    views.forEach((v) => {
      // The route builds its canvases before inserting them into the document.
      // Do not paint a 1×1 backing canvas that will be stretched after mount.
      if (!v.canvas.clientWidth || !v.canvas.clientHeight) return;
      const { ctx, w, h: hh } = fitCanvas(v.canvas);
      drawScene(ctx, w, hh, v.lastState, sceneStyle);
    });
  };
  const resizeObserver = new ResizeObserver(redrawPaused);
  const onTheme = () => {
    refreshPalette();
    redrawPaused();
  };
  function pause() {
    paused = true;
    updateActivity();
    cancelAnimationFrame(raf);
    status.textContent =
      "움직임이 멈췄습니다. 장면을 조작하거나 다시 재생할 수 있습니다.";
  }
  function resume() {
    if (paused) start();
  }

  buildViews();
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
  grid.addEventListener("pointerdown", onPointerDown);
  grid.addEventListener("focusout", (e) => {
    if (e.relatedTarget instanceof Node && grid.contains(e.relatedTarget))
      return;
    if (paused || !Object.values(held).some(Boolean)) return;
    held = { forward: 0, strafe: 0, turn: 0 };
    push({ kind: "axes", ...held }, e.timeStamp);
  });
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("simbly:theme", onTheme);
  window.addEventListener("resize", redrawPaused);
  colorScheme.addEventListener?.("change", onTheme);
  visibilityObserver?.observe(grid);
  if (initialLog) start({ events: initialLog.events.map((e) => ({ ...e })) });
  else if (!(reduced && (autopilot || ambientScene))) start();
  else {
    start();
    pause();
    // A preview is not a measured frame. Use an identical complete still in every
    // lane, with the game drone halfway across the screen instead of off-screen.
    const sampleT = sceneStyle === "game" ? 1200 : 0;
    const still = { sampleT, cam: { ...CAMERA_START }, world: worldAt(sampleT) };
    views.forEach((v) => {
      v.lastState = still;
    });
    redrawPaused();
    status.textContent =
      "움직임 줄이기 설정이 켜져 있어 자동 재생하지 않습니다. 장면을 드래그하거나 키를 누르면 시작합니다.";
  }

  return {
    pause,
    resume,
    get paused() {
      return paused;
    },
    reset() {
      start();
    },
    replay() {
      const recorded = { events: log.events.map((e) => ({ ...e })) };
      start(recorded);
      return recorded.events.length;
    },
    /** Copy of the input log so far (for sequential mode: the next condition receives exactly this input). */
    getLog() {
      return { events: log.events.map((e) => ({ ...e })) };
    },
    get replaying() {
      return replaying;
    },
    setConditions(next) {
      conditions = next;
      buildViews();
      start();
    },
    getStats,
    setTiming,
    /** The lane's timeline element, for callers that rebuild the caption. */
    timingFor: (i) => views[i]?.timingEl ?? null,
    destroy() {
      destroyed = true;
      visibilityObserver?.disconnect();
      resizeObserver.disconnect();
      root.dataset.activity = "destroyed";
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("simbly:theme", onTheme);
      window.removeEventListener("resize", redrawPaused);
      colorScheme.removeEventListener?.("change", onTheme);
    },
  };
}
