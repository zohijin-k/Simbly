import { h, cssVar } from "../ui.js";
import { fitCanvas } from "./scene.js";

export function createFrameTimeline() {
  const HISTORY = 48;
  function recordRefresh(view, lane, r, timing) {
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

  return { recordRefresh, drawTimeline };
}
