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
} from "../../engine/index.mjs";
import { h, evTag, fmtMs, fmtPct } from "../ui.js";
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

export function createFrameLanes(root, { conditions, seed = 1, autopilot = false, compact = false, onUpdate, latencyValidated = false, initialLog = null, big = false } = {}) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let log, lanes, stats, t0, raf, rafDeltas, lastTs, replaying, replayEnd, display, browser, held, drawCosts, selfLoad;
  const grid = h("div", { class: `lanes lanes-${conditions.length}${compact ? " compact" : ""}${big ? " big" : ""}` });
  const status = h("p", { class: "lane-status", "aria-live": "polite" });
  const views = [];
  root.append(grid, status);

  function buildViews() {
    grid.replaceChildren();
    views.length = 0;
    conditions.forEach((c, i) => {
      const canvas = h("canvas", { class: "scene", "aria-label": `장면 ${i + 1}: ${laneLabel(c)}`, role: "img" });
      const statLine = h("p", { class: "lane-stats mono" }, "측정 중…");
      const warn = h("p", { class: "lane-warn", hidden: true });
      const fig = h(
        "figure",
        { class: "lane", "data-lane": String(i) },
        h("div", { class: "lane-media" }, canvas, h("figcaption", { class: "lane-cap" }, h("strong", {}, c.label ?? `조건 ${i + 1}`), h("span", {}, laneLabel(c)), evTag("Illustrative"))),
        compact ? null : statLine,
        warn,
      );
      grid.append(fig);
      views.push({ canvas, statLine, warn });
    });
  }

  function start(prefilledLog = null) {
    cancelAnimationFrame(raf);
    log = prefilledLog ?? createInputLog();
    replaying = Boolean(prefilledLog);
    replayEnd = replaying ? (log.events.at(-1)?.t ?? 0) + 1500 : null;
    lanes = conditions.map((c, i) => createLane({ id: `lane-${i}`, condition: c, seed, log, autopilot: autopilot && !prefilledLog }));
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
  }

  function tick(ts) {
    if (lastTs !== null) rafDeltas.push(ts - lastTs);
    if (rafDeltas.length > 600) rafDeltas.shift();
    lastTs = ts;
    const v = ts - t0;
    const c0 = performance.now();
    lanes.forEach((lane, i) => {
      const r = lane.present(v);
      stats[i].onRefresh(v, r);
      if (r.changed) {
        const { ctx, w, h: hh } = fitCanvas(views[i].canvas);
        drawScene(ctx, w, hh, r.state);
      }
    });
    drawCosts.push(performance.now() - c0);
    if (drawCosts.length > 600) drawCosts.shift();
    if (replaying && v > replayEnd) {
      replaying = false;
      refreshStatus();
    }
    if (rafDeltas.length % 30 === 10) refreshStatus();
    raf = requestAnimationFrame(tick);
  }

  function refreshStatus() {
    display = estimateDisplay(rafDeltas) ?? display;
    browser = assessBrowser(rafDeltas, display?.intervalMs);
    selfLoad = drawCosts.length >= 30 && display ? { lanes: lanes.length, drawMsP50: quantile(drawCosts, 0.5), drawMsP95: quantile(drawCosts, 0.95), fractionOfInterval: quantile(drawCosts, 0.95) / display.intervalMs } : selfLoad;
    const snapshot = getStats();
    snapshot.lanes.forEach((l, i) => {
      const s = l.stats;
      views[i].statLine.textContent = `표시 간격 ${fmtMs(s.presentedIntervalMedianMs)} · 간격 편차 ${fmtMs(s.presentedIntervalSdMs)} · 반복 표시 ${fmtPct(s.repeatFraction, 0)} · 브라우저 입력→화면 갱신 ${fmtMs(s.inputLatencyMedianMs, 0)}${s.inputLatencySamples ? ` (n=${s.inputLatencySamples})` : ""}${latencyValidated ? "" : " (미검증)"} · 실제 입력→빛: 미확인`;
      const msg = l.representability?.message;
      views[i].warn.hidden = !msg;
      views[i].warn.textContent = msg ?? "";
    });
    status.textContent = [
      display ? `화면 갱신 약 ${Math.round(display.hz)} Hz (이 브라우저에서 측정)` : "화면 갱신 속도 측정 중",
      browser.degraded ? browser.message : null,
      selfLoadWarning(),
      replaying ? "기록한 입력을 다시 재생 중 — 직접 입력은 잠시 무시됩니다" : null,
    ]
      .filter(Boolean)
      .join(" · ");
    root.classList.toggle("degraded", Boolean(browser.degraded));
    onUpdate?.(snapshot);
  }

  function selfLoadWarning() {
    if (!selfLoad || selfLoad.lanes < 2 || selfLoad.fractionOfInterval < 0.5) return null;
    return `여러 화면을 함께 그리는 부하(갱신당 ${selfLoad.drawMsP95.toFixed(1)} ms)가 커서 표시가 조건과 달라질 수 있습니다. ‘하나씩 보기’를 권장합니다.`;
  }

  function getStats() {
    const now = performance.now() - t0;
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
        representability: display ? representability(lane.condition, display.hz) : null,
        stats: stats[i].summary(),
        inputFingerprint: inputFingerprint(log, now),
      })),
    };
  }

  function push(ev, inputTs) {
    if (replaying) return;
    const t = performance.now() - t0;
    const e = logInput(log, { ...ev, t });
    const its = Math.min(inputTs - t0, e.t);
    lanes.forEach((lane, i) => stats[i].onInput(its, e.t + lane.condition.latencyMs));
  }

  function onKey(e) {
    const m = KEYMAP[e.code];
    if (!m || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    e.preventDefault();
    const val = e.type === "keydown" ? m[1] : 0;
    if (e.repeat || held[m[0]] === val) return;
    held = { ...held, [m[0]]: val };
    push({ kind: "axes", ...held }, e.timeStamp);
  }
  let drag = null;
  function onPointerDown(e) {
    if (!(e.target instanceof HTMLCanvasElement)) return;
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
  const onPointerUp = () => (drag = null);
  const onVisibility = () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else start(); // rAF pauses in hidden tabs; restart instead of reporting a corrupted span
  };
  const onTheme = () => refreshPalette();

  buildViews();
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
  grid.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("simbly:theme", onTheme);
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", onTheme);
  if (initialLog) start({ events: initialLog.events.map((e) => ({ ...e })) });
  else if (!(reduced && autopilot)) start();
  else {
    start();
    cancelAnimationFrame(raf);
    status.textContent = "움직임 줄이기 설정이 켜져 있어 자동 재생하지 않습니다. 장면을 드래그하거나 키를 누르면 시작합니다.";
    const resume = () => (start(), grid.removeEventListener("pointerdown", resume));
    grid.addEventListener("pointerdown", resume);
  }

  return {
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
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("simbly:theme", onTheme);
    },
  };
}
