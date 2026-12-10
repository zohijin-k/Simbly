// Runs the 32-tile job for real in this browser. Result class: Measured (this device, this browser, n=1).
// Expected checksum of one tile (82.5M iterations, default seed) — asserted against Node in tests/live-kernel.test.mjs.
export const TILE_ITERATIONS = 82_500_000;
export const EXPECTED_TILE_CHECKSUM = 1735417422;

export async function runLive({ workers = 8, background = 0, tiles = 32, onTile, onStart } = {}) {
  const url = new URL("./tile-worker.js", import.meta.url);
  const spawn = (role, id) => {
    const w = new Worker(url, { type: "module" });
    const ready = new Promise((res, rej) => {
      w.onerror = (e) => rej(new Error(e.message || "worker failed to start"));
      w.onmessage = (m) => m.data.type === "ready" && res();
    });
    w.postMessage({ type: "init", role, iterations: TILE_ITERATIONS, id });
    return { w, ready };
  };
  const bg = Array.from({ length: background }, (_, i) => spawn("background", i));
  const pool = Array.from({ length: workers }, (_, i) => spawn("pool", i));
  await Promise.all([...bg, ...pool].map((x) => x.ready));
  bg.forEach((b) => b.w.postMessage({ type: "go" }));
  if (bg.length) await new Promise((r) => setTimeout(r, 150)); // same settle time as the reference harness

  let next = 0;
  const results = [];
  const go = performance.timeOrigin + performance.now();
  onStart?.(); // all comparison lanes start on the same signal as the real computation
  const done = new Promise((resolve) => {
    let finished = 0;
    pool.forEach(({ w }) => {
      w.onmessage = ({ data }) => {
        if (data.type === "result") {
          const r = { tile: data.tile, worker: data.worker, start: (data.start - go) / 1000, end: (data.end - go) / 1000, checksum: data.checksum };
          results.push(r);
          onTile?.(r);
        }
        if (data.type === "need") {
          if (next < tiles) w.postMessage({ type: "tile", tile: next++ });
          else if (++finished === pool.length) resolve();
        }
      };
      w.postMessage({ type: "go" });
    });
  });
  await done;
  bg.forEach((b) => b.w.postMessage({ type: "stop" }));
  [...bg, ...pool].forEach((x) => setTimeout(() => x.w.terminate(), 50));
  const jobSeconds = Math.max(...results.map((r) => r.end));
  return {
    class: "Measured",
    scope: "이 기기 · 이 브라우저 · 1회 실행. 브라우저 런타임은 기준 측정(Node)과 다르며 그 차이는 검증되지 않음.",
    condition: { workers, background },
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    jobSeconds,
    checksumOk: results.every((r) => r.checksum === EXPECTED_TILE_CHECKSUM),
    tiles: results.sort((a, b) => a.tile - b.tile).map(({ checksum: _c, ...r }) => r),
  };
}
