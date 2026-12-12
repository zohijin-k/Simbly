import { experienceTable } from "./experience-dialog.js";
import { gpuComparison } from "../../engine/experience.mjs";
import { h, evTag, fmtMs, fmtPct } from "../ui.js";
import { num } from "./common.js";
import { L } from "./gpu-controls.js";

/** Words for one condition, led by the setting the comparison item changes. */
export function describeGpuLane(lane, axis) {
  const pace = lane.pacing === "irregular" ? "간격 불규칙" : "간격 일정";
  const delay = lane.latencyMs
    ? `${lane.latencyMs / 1000}초 추가 지연`
    : "추가 지연 없음";
  return axis === "latency"
    ? { title: delay, detail: `초당 ${lane.fps}장 · ${pace}` }
    : axis === "pacing"
      ? {
          title:
            lane.pacing === "irregular" ? "불규칙한 간격" : "일정한 간격",
          detail: `초당 ${lane.fps}장 · ${delay}`,
        }
      : { title: `초당 ${lane.fps}장`, detail: `${pace} · ${delay}` };
}

export function createGpuResults({
  ctx, st, numbers, enoughSlot, state,
}) {
  // Rows of the numbers table. In "단계로 찾기" only answered steps are listed, so an open step shows no numbers.
  const rows = () =>
    state.stepping
      ? state.steps.revealed().map((r) => ({ lane: r.lane, label: r.label, live: r.shown ? 0 : -1 }))
      : st.lanes.map((lane, i) => ({
          lane,
          label: `${L[i]} 화면`,
          live: st.view === "side" ? i : i === state.cur ? 0 : -1,
        }));

  function renderNumbers() {
    state.lastNumbersAt = performance.now();
    const hz = state.lastStats?.display?.hz ?? null;
    const listed = rows();
    if (!listed.length) {
      numbers.replaceChildren(
        h("h3", {}, "프레임 간격 비교"),
        h("p", { class: "small muted", "data-table-empty": "gpu" }, "답한 단계의 수치가 여기에 표시됩니다."),
      );
      return;
    }
    const lanes = listed.map((r) => r.lane);
    const cmp = gpuComparison(
      ctx.svc,
      lanes.length >= 2 ? lanes : [...lanes, lanes[0]],
      { displayHz: hz },
    );
    const live = (i) =>
      state.lastStats && listed[i].live >= 0
        ? state.lastStats.lanes[listed[i].live]?.stats
        : null;
    numbers.replaceChildren(
      h("h3", {}, "프레임 간격 비교"),
      experienceTable(
        "화면별 프레임 간격",
        h(
          "table",
          { class: "svc-table", "data-table": "gpu" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", { scope: "col" }, "조건"),
              h("th", { scope: "col" }, "평균 프레임 간격"),
              h("th", { scope: "col" }, "간격 흔들림"),
              h("th", { scope: "col" }, "긴 프레임 (10초)"),
              h("th", { scope: "col" }, "입력→프레임 (엔진)"),
              h("th", { scope: "col" }, "표시 간격 (이 브라우저)"),
            ),
          ),
          h(
            "tbody",
            {},
            listed.map((row, i) => {
              const r = cmp.rows[i];
              const m = live(i);
              return h(
                "tr",
                {
                  "data-lane": String(i),
                  "data-interval": r.intervalMeanMs.value.toFixed(1),
                },
                h(
                  "th",
                  { scope: "row" },
                  row.label,
                  r.representable === false
                    ? h(
                        "span",
                        { class: "svc-warn-chip" },
                        " 이 화면에서 볼 수 없음",
                      )
                    : null,
                ),
                h(
                  "td",
                  { class: "mono" },
                  fmtMs(r.intervalMeanMs.value),
                  " ",
                  evTag("Illustrative"),
                ),
                h("td", { class: "mono" }, `±${num(r.intervalSdMs.value, 1)} ms`),
                h("td", { class: "mono" }, `${r.longFrames}회`),
                h(
                  "td",
                  {
                    class: "mono",
                    "data-input-ms": r.inputToFrameMedianMs.value.toFixed(0),
                  },
                  `${r.inputToFrameMedianMs.value.toFixed(0)} ms`,
                ),
                h(
                  "td",
                  { class: "mono" },
                  m
                    ? [
                        fmtMs(m.presentedIntervalMedianMs),
                        ` · 반복 ${fmtPct(m.repeatFraction, 0)} `,
                        evTag("Measured"),
                      ]
                    : row.live >= 0
                      ? "측정 중"
                      : "이 조건을 보는 중이 아님",
                ),
              );
            }),
          ),
        ),
      ),
      h(
        "p",
        { class: "small muted" },
        "평균 간격·흔들림·긴 프레임·입력→프레임은 같은 조건과 같은 시드로 엔진이 계산한 값(예시)입니다. 입력→프레임은 입력이 반영된 첫 프레임이 완성되기까지의 엔진 시간이며 모니터·운영체제 지연은 포함하지 않습니다. 표시 간격은 이 브라우저의 화면 갱신 시각으로 잰 값(실측)이며 이 브라우저·이 화면에만 해당합니다.",
      ),
    );
  }

  function laneDescription(lane) {
    const varies = (key) => new Set(st.lanes.map((l) => l[key])).size > 1;
    const axis =
      st.pair === "custom"
        ? varies("fps")
          ? "fps"
          : varies("latencyMs")
            ? "latency"
            : "pacing"
        : st.pair;
    return describeGpuLane(lane, axis);
  }

  // The criterion comes from "단계로 찾기" only. "직접 비교" shows the conditions side by side and saves nothing.
  const directNote = h(
    "p",
    { class: "small muted", "data-direct-note": "" },
    "직접 비교에서는 기준을 저장하지 않습니다. 기준은 ‘단계로 찾기’에서 정합니다.",
  );
  function renderEnough() {
    const next = state.stepping ? state.steps.el : directNote;
    if (enoughSlot.firstChild !== next) enoughSlot.replaceChildren(next);
    if (state.stepping) state.steps.render();
  }

  return { renderNumbers, laneDescription, renderEnough };
}
