import { createFrameInput } from "./frame-input.js";
import { createFrameTimeline } from "./frame-timeline.js";
import { createFrameStatus } from "./frame-status.js";
import { buildFrameViews } from "./frame-views.js";
// Synchronized frame comparison: N lanes, one input log, one display clock.
import { createInputLog, logInput, createLane, createLaneStats, representability, createInputFingerprinter, CAMERA_START, worldAt } from "../../engine/experience.mjs";
import { h } from "../ui.js";
import { drawScene, fitCanvas, refreshPalette } from "./scene.js";

export function laneLabel(c) {
  const parts = [`${c.pacing ? "평균 " : ""}${c.targetFps} fps`];
  if (c.pacing > 0) parts.push("간격 고르지 않음");
  else if (c.jitter >= 0.2 || c.spikeMs > 0) parts.push("불규칙");
  if (c.latencyMs > 0) parts.push(`지연 +${c.latencyMs} ms`);
  return parts.join(" · ");
}

/**
 * @param {HTMLElement} root
 * @param {{conditions:import("../../engine/service/types.d.ts").FrameCondition[], seed?:number,
 * autopilot?:boolean, compact?:boolean, onUpdate?:(stats:import("../../engine/service/types.d.ts").FrameStatsSnapshot)=>void,
 * onInput?:(event:import("../../engine/service/types.d.ts").FrameInput)=>void,onReplayEnd?:()=>void,latencyValidated?:boolean,
 * initialLog?:ReturnType<typeof createInputLog>|null,big?:boolean,detailsStats?:boolean,showLaneWarnings?:boolean,
 * sceneStyle?:string,timing?:boolean}} options
 */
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
    showLaneWarnings = true,
    sceneStyle = "research",
    timing = false,
  } = /** @type {{conditions:import("../../engine/service/types.d.ts").FrameCondition[]}} */ ({}),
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
    rafCount,
    lastTs,
    replaying,
    replayEnd,
    display,
    browser,
    held,
    drawCosts,
    selfLoad,
    inputFingerprintAt;
  const grid = h("div", {
    class: `lanes lanes-${conditions.length}${compact ? " compact" : ""}${big ? " big" : ""}`,
  });
  const status = h("p", { class: "lane-status", "aria-live": "polite" });
  grid.dataset.timing = String(timing);
  const views = [];
  root.append(grid, status);

  function buildViews() {
    buildFrameViews({resizeObserver, grid, views, conditions, laneLabel, compact, detailsStats, showLaneWarnings});
  }

  function start(prefilledLog = null) {
    paused = false;
    suspendedAt = null;
    cancelAnimationFrame(raf);
    log = prefilledLog ?? createInputLog();
    // The status refresh asks for the input fingerprint every 30 refreshes; hash only the new inputs each time.
    inputFingerprintAt = createInputFingerprinter(log);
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
    rafCount = 0;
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
    if (lastTs !== null) {
      rafDeltas.push(ts - lastTs);
      rafCount += 1;
    }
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
      recordRefresh(views[i], lane, r, timing);
    });
    drawCosts.push(performance.now() - c0);
    if (drawCosts.length > 600) drawCosts.shift();
    if (replaying && v > replayEnd) {
      replaying = false;
      refreshStatus();
      onReplayEnd?.();
    }
    // Every 30 refreshes since the scene started. rafDeltas keeps only the latest 600 entries, so its length
    // stops changing after about 10 s and cannot pace this.
    if (rafCount % 30 === 10) refreshStatus();
    raf = requestAnimationFrame(tick);
  }

  const { recordRefresh, drawTimeline } = createFrameTimeline();

  function setTiming(on) {
    timing = on;
    grid.dataset.timing = String(on);
    if (!on) return;
    views.forEach(drawTimeline);
    // The notes were last written while hidden (no width): rewrite them now that the timeline has its size.
    if (lanes && rafDeltas?.length) refreshStatus();
  }

  const { refreshStatus } = createFrameStatus({
    views, latencyValidated, status, getStats, selfLoadWarning, root, onUpdate,
    state: {
      get rafDeltas() { return rafDeltas; },
      get drawCosts() { return drawCosts; },
      get lanes() { return lanes; },
      get replaying() { return replaying; },
      get display() { return display; },
      set display(value) { display = value; },
      get browser() { return browser; },
      set browser(value) { browser = value; },
      get selfLoad() { return selfLoad; },
      set selfLoad(value) { selfLoad = value; },
    },
  });

  function selfLoadWarning() {
    if (!selfLoad || selfLoad.lanes < 2 || selfLoad.fractionOfInterval < 0.5)
      return null;
    return `여러 화면을 함께 그리는 부하(갱신당 ${selfLoad.drawMsP95.toFixed(1)} ms)가 커서 표시가 조건과 달라질 수 있습니다. ‘하나씩 보기’를 권장합니다.`;
  }

  /** @returns {import("../../engine/service/types.d.ts").FrameStatsSnapshot} */
  function getStats() {
    const now = (suspendedAt ?? performance.now()) - t0;
    const fingerprint = inputFingerprintAt(now);
    return {
      t: now,
      display,
      browser,
      selfLoad,
      selfLoadWarning: selfLoadWarning(),
      replaying,
      inputEvents: log.events.length,
      rafSamples: rafDeltas.length,
      inputFingerprint: fingerprint,
      lanes: lanes.map((lane, i) => ({
        id: lane.id,
        condition: lane.condition,
        representability: display
          ? representability(lane.condition, display.hz)
          : null,
        stats: stats[i].summary(),
        inputFingerprint: fingerprint,
      })),
    };
  }

  /** @param {import("../../engine/service/types.d.ts").FrameAction} ev @param {number} inputTs */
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

  const { onKey, onPointerDown, onPointerMove, onPointerUp } = createFrameInput({
    grid, resume, push,
    state: {
      get paused() { return paused; },
      get held() { return held; },
      set held(value) { held = value; },
    },
  });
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
