// Compare: link what the user just watched in Studio to the numbers (Phase 5 §8).
// One row per lane, same order as Studio: the completion time the replay ended at, its measured min–max range, and
// the user's goal as a vertical line. Example values are drawn hatched and Unknown rows have no bar — nothing is
// invented. Not a decorative chart: every mark is a value from the engine row it sits on.
import { h, evTag, fmtS } from "../../../web/ui.js";

// CSP (style-src 'self') forbids style attributes; CSSOM properties set from script are allowed.
const placed = [];
const css = (el, props) => (placed.push([el, props]), Object.assign(el.style, props()), el);

export function experienceLink({ rows, goal = null, studioHref, unitWord = "완료" }) {
  const vals = rows.flatMap((r) => [r.value, ...(r.range ?? [])]).filter((x) => typeof x === "number");
  let scale = Math.max(...vals, goal ?? 0) * 1.12 || 1;
  const goalLines = [];
  const pct = (x) => `${Math.min(100, (x / scale) * 100).toFixed(2)}%`;
  const list = h(
    "ol",
    { class: "r-research__xlink-rows" },
    rows.map((r) => {
      const line = h("span", { class: "r-research__xlink-goal", "aria-hidden": "true" });
      goalLines.push(line);
      const track =
        r.value === null
          ? h("span", { class: "r-research__xlink-track" }, h("span", { class: "r-research__xlink-none c-text--small c-text--muted muted" }, "값 없음 — 근거가 없어 재생하지 않음"), line)
          : h(
              "span",
              { class: "r-research__xlink-track" },
              css(h("span", { class: `r-research__xlink-bar ${r.class === "Illustrative" ? "c-illustrative" : ""}` }), () => ({ width: pct(r.value) })),
              r.range ? css(h("span", { class: "r-research__xlink-range", title: "측정 범위 (최소–최대)" }), () => ({ left: pct(r.range[0]), width: `calc(${pct(r.range[1])} - ${pct(r.range[0])})` })) : null,
              line,
            );
      return h(
        "li",
        { class: "r-research__xlink-row", "data-pack": r.packId, "data-class": r.class },
        h("span", { class: "xlink-name" }, h("strong", {}, r.label), " ", evTag(r.class)),
        track,
        h("span", { class: "r-research__xlink-val c-text--mono" }, r.value === null ? "—" : `${unitWord} ${fmtS(r.value)}`, r.range ? h("span", { class: "c-text--small c-text--muted muted" }, ` (${r.range[0].toFixed(2)}–${r.range[1].toFixed(2)})`) : null),
      );
    }),
  );
  const mine = placed.splice(0); // positions created while building this panel's rows
  const goalText = h("span", { class: "c-text--small" });
  function setGoal(v) {
    goal = v;
    scale = Math.max(...vals, v ?? 0) * 1.12 || 1;
    for (const [el, props] of mine) Object.assign(el.style, props());
    for (const l of goalLines) {
      l.hidden = !(v > 0);
      l.style.left = pct(v ?? 0);
    }
    goalText.textContent = v > 0 ? `세로선 = 내 목표 ${v.toFixed(2)} s` : "";
  }
  const el = h(
    "section",
    { class: "r-research__xlink", "data-section": "experience-link" },
    h("h2", {}, "방금 본 재생을 숫자로"),
    h("p", { class: "c-text--muted muted" }, "시뮬레이션에서 각 화면이 끝난 시각이 아래 시간입니다. 막대 위 옅은 구간은 반복 측정의 최소–최대 범위입니다. 범위가 겹치면 차이를 확인하지 못한 것입니다."),
    list,
    h("p", { class: "xlink-foot" }, goalText, " ", h("a", { class: "c-button c-button--text text", href: studioHref }, "시뮬레이션에서 다시 보기")),
  );
  setGoal(goal);
  return { el, setGoal };
}
