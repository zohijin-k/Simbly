import { estimateDisplay, assessBrowser } from "../../engine/experience.mjs";
import { fmtMs, fmtPct } from "../ui.js";
import { quantile } from "../../engine/core.mjs";

export function createFrameStatus({
  views, latencyValidated, status, getStats, selfLoadWarning, root, onUpdate, state,
}) {
  function refreshStatus() {
    state.display = estimateDisplay(state.rafDeltas) ?? state.display;
    state.browser = assessBrowser(state.rafDeltas, state.display?.intervalMs);
    state.selfLoad =
      state.drawCosts.length >= 30 && state.display
        ? {
            lanes: state.lanes.length,
            drawMsP50: quantile(state.drawCosts, 0.5),
            drawMsP95: quantile(state.drawCosts, 0.95),
            fractionOfInterval: quantile(state.drawCosts, 0.95) / state.display.intervalMs,
          }
        : state.selfLoad;
    const snapshot = getStats();
    snapshot.lanes.forEach((l, i) => {
      const s = l.stats;
      views[i].statLine.textContent =
        `표시 간격 ${fmtMs(s.presentedIntervalMedianMs)} · 간격 편차 ${fmtMs(s.presentedIntervalSdMs)} · 반복 표시 ${fmtPct(s.repeatFraction, 0)} · 브라우저 입력→화면 갱신 ${fmtMs(s.inputLatencyMedianMs, 0)}${s.inputLatencySamples ? ` (n=${s.inputLatencySamples})` : ""}${latencyValidated ? "" : " (미검증)"} · 실제 입력→빛: 미확인`;
      const cond = state.lanes[i].condition;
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
      const warning = views[i].warn;
      if (warning) {
        const message = l.representability?.message;
        warning.hidden = !message;
        warning.textContent = message ?? "";
      }
    });
    status.textContent = [
      state.display
        ? `화면 갱신 약 ${Math.round(state.display.hz)} Hz (이 브라우저에서 측정)`
        : "화면 갱신 속도 측정 중",
      state.browser.degraded ? state.browser.message : null,
      selfLoadWarning(),
      state.replaying
        ? "기록한 입력을 다시 재생 중 — 직접 입력은 잠시 무시됩니다"
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    root.classList.toggle("degraded", Boolean(state.browser.degraded));
    onUpdate?.(snapshot);
  }

  return { refreshStatus };
}
