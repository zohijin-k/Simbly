// Shared playback clock for recorded / modeled task lanes. One clock drives every lane of a comparison,
// so all lanes start on the same signal and a pause stops them together. speed applies to all lanes equally.
export const IDLE = -1e-6;

export function createPlayback({ onFrame, isDone, onFinish, speed = 1 }) {
  let raf = null,
    startTs = null,
    base = 0,
    t = IDLE,
    running = false,
    paused = false;
  function frame(ts) {
    if (startTs === null) startTs = ts;
    t = base + ((ts - startTs) / 1000) * speed;
    onFrame(t);
    if (isDone(t)) {
      running = false;
      onFinish?.(t);
      return;
    }
    raf = requestAnimationFrame(frame);
  }
  const cancel = () => cancelAnimationFrame(raf);
  return {
    run() {
      cancel();
      base = 0;
      startTs = null;
      t = 0;
      running = true;
      paused = false;
      raf = requestAnimationFrame(frame);
    },
    pause() {
      if (!running) return false;
      cancel();
      base = t;
      startTs = null;
      running = false;
      paused = true;
      return true;
    },
    resume() {
      if (!paused) return false;
      paused = false;
      running = true;
      raf = requestAnimationFrame(frame);
      return true;
    },
    reset() {
      cancel();
      running = false;
      paused = false;
      base = 0;
      startTs = null;
      t = IDLE;
      onFrame(t);
    },
    setSpeed(s) {
      base = Math.max(0, t);
      startTs = null;
      speed = s;
    },
    redraw() {
      onFrame(t);
    },
    get time() {
      return t;
    },
    get running() {
      return running;
    },
    get paused() {
      return paused;
    },
    destroy() {
      cancel();
    },
  };
}
