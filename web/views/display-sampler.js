import { estimateDisplay } from "../../engine/experience.mjs";

// The scene can stop drawing in reduced-motion mode. Sample the browser clock independently.
export function sampleDisplay(onEstimate, onWaiting) {
  let frame, timeout, last;
  let deltas = [];
  let generation = 0;
  function clear() {
    generation++;
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    last = undefined;
    deltas = [];
  }
  function begin() {
    clear();
    if (document.hidden) return;
    const current = generation;
    function armDeadline() {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        if (current !== generation) return;
        clear();
        onWaiting(true);
      }, 6000);
    }
    armDeadline();
    function tick(now) {
      if (current !== generation || document.hidden) return;
      const delta = now - last;
      last = now;
      if (delta > 2 && delta < 200) deltas.push(delta);
      else if (delta >= 200) {
        deltas = [];
        onWaiting(false);
      }
      if (deltas.length === 40) {
        const estimate = estimateDisplay(deltas);
        deltas = [];
        if (estimate) {
          armDeadline();
          onEstimate(estimate.hz);
        }
      }
      if (current === generation) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function visibility() {
    begin();
    onWaiting(false);
  }
  document.addEventListener("visibilitychange", visibility);
  begin();
  return () => {
    clear();
    document.removeEventListener("visibilitychange", visibility);
  };
}
