import { experienceTable } from "./experience-dialog.js";
import { gpuComparison } from "../../engine/experience.mjs";
import { h, evTag, fmtMs, fmtPct } from "../ui.js";
import { save } from "../store/index.js";
import { sv, enoughPicker, num } from "./common.js";
import { L } from "./gpu-controls.js";
export function createGpuResults({
  ctx, st, numbers, enoughSlot, stage, state,
}) {
  function renderNumbers() {
    state.lastNumbersAt = performance.now();
    const hz = state.lastStats?.display?.hz ?? null;
    const shown = st.view === "side" ? st.lanes : [st.lanes[state.cur]];
    const cmp = gpuComparison(
      ctx.svc,
      st.lanes.length >= 2 ? st.lanes : [...st.lanes, st.lanes[0]],
      { displayHz: hz },
    );
    const live = (i) => {
      if (!state.lastStats) return null;
      const idx = st.view === "side" ? i : i === state.cur ? 0 : -1;
      return idx >= 0 ? state.lastStats.lanes[idx]?.stats : null;
    };
    numbers.replaceChildren(
      h("h3", {}, "프레임 간격 비교"),
      experienceTable(
        "화면별 프레임 간격",
        h(
          "table",
          { class: "c-svc-table", "data-table": "gpu" },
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
            st.lanes.map((l, i) => {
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
                  `${L[i]} 화면`,
                  r.representable === false
                    ? h(
                        "span",
                        { class: "c-svc-warn-chip" },
                        " 이 화면에서 볼 수 없음",
                      )
                    : null,
                ),
                h(
                  "td",
                  { class: "c-text--mono" },
                  fmtMs(r.intervalMeanMs.value),
                  " ",
                  evTag("Illustrative"),
                ),
                h("td", { class: "c-text--mono" }, `±${num(r.intervalSdMs.value, 1)} ms`),
                h("td", { class: "c-text--mono" }, `${r.longFrames}회`),
                h(
                  "td",
                  {
                    class: "c-text--mono",
                    "data-input-ms": r.inputToFrameMedianMs.value.toFixed(0),
                  },
                  `${r.inputToFrameMedianMs.value.toFixed(0)} ms`,
                ),
                h(
                  "td",
                  { class: "c-text--mono" },
                  m
                    ? [
                        fmtMs(m.presentedIntervalMedianMs),
                        ` · 반복 ${fmtPct(m.repeatFraction, 0)} `,
                        evTag("Measured"),
                      ]
                    : shown.includes(l)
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
        { class: "c-text--small c-text--muted muted" },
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

  function renderEnough() {
    const choice = sv(ctx).choices.gpu;
    enoughSlot.replaceChildren(
      enoughPicker({
        name: "gpu",
        legend: "편한 쪽 선택",
        options: st.lanes.map((l, i) => ({
          value: l,
          label: `${L[i]} · ${laneDescription(l).title}`,
        })),
        value: choice?.lane ?? null,
        onPick: (lane) => {
          sv(ctx).choices.gpu = {
            lane,
            compared: st.lanes.map((x) => ({ ...x })),
          };
          save();
          stage
            .querySelectorAll(".c-frame__lane")
            .forEach(
              (node, i) =>
                (node.dataset.chosen = String(
                  JSON.stringify(st.lanes[i]) === JSON.stringify(lane),
                )),
            );
        },
        journey: { ctx, exp: "gpu" },
      }),
    );
  }

  return { renderNumbers, laneDescription, renderEnough };
}
