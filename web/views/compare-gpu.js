import { gpuComparison, gpuLaneLabel } from "../../engine/experience.mjs";
import { h, evTag, fmtMs } from "../ui.js";
import { save } from "../store/index.js";
import { sv, enoughPicker, num } from "./common.js";
import { table } from "./compare-table.js";
export function gpuTab(el, ctx, refresh) {
  const st = sv(ctx).gpu;
  const hz = ctx.state.lastFrame?.stats?.display?.hz ?? null;
  const cmp = gpuComparison(ctx.svc, st.lanes, { displayHz: hz });
  const live = ctx.state.lastFrame?.stats;
  el.append(
    h(
      "p",
      { class: "c-lede" },
      "선택한 프레임과 응답 조건을 같은 장면에서 비교합니다. 아래 상세 수치는 10초 동안의 엔진 계산입니다.",
    ),
    table(
      "gpu",
      [
        "조건",
        "평균 프레임 간격",
        "간격 흔들림",
        "가장 긴 간격",
        "긴 프레임 (10초)",
        "입력→프레임 (엔진)",
      ],
      cmp.rows.map((r, i) =>
        h(
          "tr",
          {
            "data-lane": String(i),
            "data-interval": r.intervalMeanMs.value.toFixed(1),
          },
          h(
            "th",
            { scope: "row" },
            gpuLaneLabel(r.lane),
            r.representable === false
              ? h("span", { class: "c-svc-warn-chip" }, " 이 화면에서 볼 수 없음")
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
          h("td", { class: "c-text--mono" }, fmtMs(r.intervalMaxMs.value)),
          h("td", { class: "c-text--mono" }, `${r.longFrames}회`),
          h(
            "td",
            {
              class: "c-text--mono",
              "data-input-ms": r.inputToFrameMedianMs.value.toFixed(0),
            },
            `${r.inputToFrameMedianMs.value.toFixed(0)} ms`,
          ),
        ),
      ),
    ),
    h(
      "p",
      {
        class: "c-text--small c-text--muted muted",
        "data-display": hz ? String(Math.round(hz)) : "",
      },
      hz
        ? `이 브라우저의 화면 갱신 약 ${Math.round(hz)} Hz (Studio에서 측정, ${evTag("Measured").textContent}).`
        : "화면 움직임 비교에서 표시 조건을 확인할 수 있습니다.",
      live?.lanes?.length
        ? ` 마지막 체험의 표시 간격: ${live.lanes.map((l) => fmtMs(l.stats.presentedIntervalMedianMs)).join(" · ")}.`
        : "",
    ),
    h(
      "div",
      { class: "l-actions" },
      h(
        "a",
        { class: "c-button", href: "#/studio/gpu", "data-action": "back-gpu" },
        "화면 움직임 다시 비교",
      ),
    ),
    enoughPicker({
      name: "cmp-gpu",
      options: st.lanes.map((l) => ({ value: l, label: gpuLaneLabel(l) })),
      value: sv(ctx).choices.gpu?.lane ?? null,
      onPick: (lane) => (
        (sv(ctx).choices.gpu = {
          lane,
          compared: st.lanes.map((x) => ({ ...x })),
        }),
        save(),
        refresh()
      ),
    }),
  );
  return () => {};
}
