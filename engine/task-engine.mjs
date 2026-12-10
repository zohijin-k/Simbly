// Task Completion: start / running / waiting / completed states of a job and its tiles,
// reconstructed from either a DES trace (model) or a recorded tile timeline (measurement).
import { desFrameAt } from "./core.mjs";

/** @typedef {{tile:number,worker:number,start:number,end:number|null}} TileTiming */
/** @typedef {{mode:"none",end:null}|{mode:"measured-completion",end:number|null}|{mode:"measured-replay",end:number|null,tiles:TileTiming[]}|{mode:"model",end:number|null,tiles:TileTiming[],trace:import("./shared/des.mjs").Trace}} Timeline */
export const JOB_STATES = ["waiting", "running", "completed"];

/** Per-tile start/end from DES events (tile-start / tile-end, thread id "job#w"). */
/** @param {import("./shared/des.mjs").Trace} trace */
export function tilesFromTrace(trace) {
  /** @type {Map<number, TileTiming>} */
  const tiles = new Map();
  for (const e of trace.events) {
    if (e.job !== "job") continue;
    if (e.type === "tile-start") tiles.set(e.tile, { tile: e.tile, worker: Number(e.thread.split("#")[1]), start: e.t, end: null });
    if (e.type === "tile-end") /** @type {TileTiming} */ (tiles.get(e.tile)).end = e.t;
  }
  return [...tiles.values()].sort((a, b) => a.tile - b.tile);
}

/**
 * State of a timeline at time t (seconds since the shared start signal).
 * @param {Timeline} timeline
 * @param {number} t
 * timeline.mode: "model" | "measured-replay" | "measured-completion" | "none"
 */
export function lifecycleAt(timeline, t, tileCount = 32) {
  if (timeline.mode === "none" || timeline.end === null)
    return { jobState: "unknown", done: 0, running: 0, queued: tileCount, progress: null, tiles: Array.from({ length: tileCount }, () => ({ state: "unknown", progress: 0 })), notes: ["근거 없음"] };
  if (t < 0) return { jobState: "waiting", done: 0, running: 0, queued: tileCount, progress: 0, tiles: Array.from({ length: tileCount }, () => ({ state: "queued", progress: 0 })), notes: [] };
  const completed = t >= timeline.end;
  if (timeline.mode === "measured-completion") {
    return {
      jobState: completed ? "completed" : "running",
      done: completed ? tileCount : 0,
      running: completed ? 0 : null,
      queued: completed ? 0 : null,
      progress: completed ? 1 : null,
      tiles: Array.from({ length: tileCount }, () => ({ state: completed ? "done" : "opaque", progress: completed ? 1 : 0 })),
      notes: ["타일별 진행 기록 없음 — 완료 시점만 실측"],
    };
  }
  let tiles;
  const notes = [];
  if (timeline.mode === "model") {
    // Exact model state (rates are piecewise constant), including time-shared waiting.
    const fr = desFrameAt(timeline.trace, t);
    const running = new Map(fr.threads.filter((th) => th.owner === "job").map((th) => [th.tile, th]));
    tiles = timeline.tiles.map((x) => {
      if (t >= /** @type {number} */ (x.end)) return { state: "done", progress: 1 };
      const th = running.get(x.tile);
      if (th && t >= x.start) return { state: "running", progress: th.progress ?? 0 };
      return { state: "queued", progress: 0 };
    });
    if (fr.resources?.oversubscribed)
      notes.push(`스레드 ${fr.resources.threads}개가 코어 ${fr.resources.cores}개를 나눠 써서 각 작업이 시간을 나눠 기다립니다 (모델).`);
    if (fr.resources?.activeE) notes.push(`효율 코어 ${fr.resources.activeE}개 사용 중 (모델).`);
  } else {
    tiles = timeline.tiles
      .slice()
      .sort((a, b) => a.tile - b.tile)
      .map((x) => {
        if (t >= /** @type {number} */ (x.end)) return { state: "done", progress: 1 };
        if (t >= x.start) return { state: "running", progress: (t - x.start) / (/** @type {number} */ (x.end) - x.start) };
        return { state: "queued", progress: 0 };
      });
    notes.push("타일 시작·종료는 실측. 타일 내부 진행 막대는 표시용 보간.");
  }
  const done = tiles.filter((x) => x.state === "done").length;
  const running = tiles.filter((x) => x.state === "running").length;
  return {
    jobState: completed ? "completed" : "running",
    done,
    running,
    queued: tiles.length - done - running,
    progress: tiles.reduce((a, x) => a + x.progress, 0) / tiles.length,
    tiles,
    notes,
  };
}
