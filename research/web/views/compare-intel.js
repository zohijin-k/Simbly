// Compare decision helper: target verdicts with uncertainty, measured differences (absolute / relative),
// per-pack strengths and weaknesses in this task, and what cannot be compared. Every number is recomputed by the
// engine from evidence; Illustrative and Unknown values never produce a verdict or a difference.
import { performanceTarget, exploreSpecs, profileDifference, strengthsAndWeaknesses, conditionText } from "../../engine/index.mjs";
import { h, evTag, fmtS, fmtPct } from "../../../web/ui.js";

export const VERDICT_TEXT = {
  meets: "충족",
  uncertain: "불확실",
  "does-not-meet": "미충족",
  illustrative: "예시 — 판정 안 함",
  unknown: "판단 불가",
  "not-comparable": "비교 불가",
};
const VERDICT_HELP = {
  meets: "반복 측정 모두 목표 이내",
  uncertain: "목표가 측정 범위(가장 빠른–가장 느린 반복) 안에 걸쳐 있음",
  "does-not-meet": "가장 빠른 반복도 목표를 넘음",
  illustrative: "예시 구성의 값은 실제 성능이 아니므로 판정하지 않음",
};

/** Verdicts of every pack against the user's current target. Returns { el, exploration }. */
export function targetVerdicts(ctx, { simulation, condition, maxSeconds }) {
  const target = performanceTarget({ simulation, maxSeconds, condition });
  const x = exploreSpecs({ targets: [target], packs: ctx.packs, registry: ctx.registry, scopes: ctx.scopes });
  const el = h(
    "div",
    { class: "r-research__intel-verdicts" },
    h("p", {}, h("strong", {}, "내 목표: "), target.statement, " ", h("span", { class: "c-chip" }, "내가 정한 목표")),
    h(
      "ul",
      { class: "r-research__verdicts" },
      x.matrix.map((m) => {
        const c = m.cells[0];
        const p = c.profile;
        return h(
          "li",
          { "data-pack": m.packId, "data-verdict": c.verdict },
          h("strong", {}, `${m.tier}: `),
          h("span", { class: `c-verdict c-verdict--${c.verdict}` }, VERDICT_TEXT[c.verdict]),
          p.value !== null ? ` · ${fmtS(p.value)}${p.range ? ` (범위 ${p.range[0].toFixed(2)}–${p.range[1].toFixed(2)} s, n=${p.n})` : ""}` : "",
          " ",
          evTag(p.class),
          c.verdict === "meets" || c.verdict === "does-not-meet" ? h("span", { class: "c-text--small c-text--muted muted" }, ` 여유 ${fmtPct(c.margin, 0)}`) : null,
          VERDICT_HELP[c.verdict] || c.reason ? h("div", { class: "c-text--small c-text--muted muted" }, c.reason ?? VERDICT_HELP[c.verdict]) : null,
        );
      }),
    ),
    x.gaps.length ? h("p", { class: "c-notice", "data-section": "gaps" }, x.gaps.map((g) => g.text).join(" ")) : null,
  );
  return { el, exploration: x, target };
}

/** Pairwise measured differences between the selected packs, for the current condition. */
export function differencePanel(ctx, { simulation, condition, packIds, maxSeconds }) {
  const target = performanceTarget({ simulation, maxSeconds: maxSeconds ?? 1, condition });
  const x = exploreSpecs({ targets: [target], packs: packIds.map((id) => ctx.packsById.get(id)).filter(Boolean), registry: ctx.registry, scopes: ctx.scopes });
  const profs = x.matrix.map((m) => m.cells[0].profile);
  const pairs = [];
  for (let i = 0; i < profs.length; i++) for (let j = i + 1; j < profs.length; j++) pairs.push([profs[i], profs[j]]);
  const label = (p) => `${p.tier}`;
  return h(
    "section",
    { class: "r-research__intel diff-panel", "data-section": "differences" },
    h("h2", {}, "두 사양팩의 차이"),
    h("p", { class: "c-text--small c-text--muted muted" }, `같은 작업(${conditionText(simulation, condition)})의 실측값에서만 계산합니다. 측정 범위가 겹치면 ‘확인된 차이 없음’입니다.`),
    pairs.length
      ? h(
          "div",
          { class: "c-table-wrap" },
          h(
            "table",
            { class: "c-diff-table" },
            h("thead", {}, h("tr", {}, ["비교", "시간 차이", "상대 차이", "판단", "주의"].map((t) => h("th", { scope: "col" }, t)))),
            h(
              "tbody",
              {},
              pairs.map(([a, b]) => {
                const d = profileDifference(a, b);
                const fast = d.comparable && d.observed ? (d.faster === a.packId ? a : b) : null;
                return h(
                  "tr",
                  { "data-pair": `${a.packId}|${b.packId}`, "data-observed": String(Boolean(d.comparable && d.observed)) },
                  h("th", { scope: "row" }, `${label(a)} ↔ ${label(b)}`),
                  h("td", { class: "c-num" }, d.comparable ? `${d.absoluteSeconds >= 0 ? "+" : ""}${d.absoluteSeconds.toFixed(3)} s` : "—"),
                  h("td", { class: "c-num" }, d.comparable ? `${d.relative >= 0 ? "+" : ""}${(d.relative * 100).toFixed(1)}%` : "—"),
                  h("td", {}, !d.comparable ? h("span", { class: "c-text--muted muted" }, `비교 안 함: ${d.reason}`) : d.observed ? `${fast.tier}이(가) ${((d.ratio - 1) * 100).toFixed(0)}% 빠름` : `확인된 차이 없음 (${d.reason})`),
                  h("td", { class: "c-text--small c-text--muted muted" }, d.caveats?.join(" ") || "—"),
                );
              }),
            ),
          ),
        )
      : h("p", { class: "c-text--muted muted" }, "비교할 사양팩을 2개 이상 고르세요."),
    h("p", { class: "c-text--small c-text--muted muted" }, "시간 차이 = 오른쪽 − 왼쪽 (중앙값). 상대 차이 = 시간 차이 ÷ 왼쪽. 가격 정보가 없어 가격 대비 성능이나 비용 절감액은 계산하지 않습니다."),
  );
}

/** Strengths / weaknesses in this task (Measured only) and what cannot be compared. */
export function prosConsPanel(ctx, { simulation, condition }) {
  const sw = strengthsAndWeaknesses({ simulation, packs: ctx.packs, registry: ctx.registry });
  const target = performanceTarget({ simulation, maxSeconds: 1, condition });
  const x = exploreSpecs({ targets: [target], packs: ctx.packs, registry: ctx.registry, scopes: ctx.scopes });
  const cannot = x.matrix.filter((m) => ["unknown", "illustrative", "not-comparable"].includes(m.cells[0].verdict));
  const fmtAdv = (a, dir) => `${a.conditionText}: ${a.vsTier}${dir === "s" ? "보다" : "에 비해"} ${((a.ratio - 1) * 100).toFixed(0)}% ${dir === "s" ? "빠름" : "느림"}`;
  return h(
    "section",
    { class: "r-research__intel r-research__proscons", "data-section": "pros-cons" },
    h("h2", {}, "이 작업에서의 장단점"),
    h("p", { class: "c-text--small c-text--muted muted" }, "모든 조건을 통틀어, 다른 실측 구성과 측정 범위가 겹치지 않게 빠르거나 느렸던 경우만 적습니다. 예시 구성은 장단점을 갖지 않습니다."),
    h(
      "ul",
      { class: "c-text--small" },
      ctx.packs.map((p) => {
        const s = sw.get(p.id);
        return h(
          "li",
          { "data-pack": p.id },
          h("strong", {}, p.tier),
          p.anchor ? h("span", { class: "c-chip c-kind c-ref" }, `실측 참조 기기 ${p.anchor.device}`) : h("span", { class: "c-chip c-kind c-virtual" }, "가상 사양팩"),
          s.strengths.length || s.weaknesses.length
            ? h(
                "div",
                {},
                s.strengths.length ? h("div", {}, "장점 ", evTag("Measured"), " ", s.strengths.slice(0, 3).map((a) => fmtAdv(a, "s")).join(" · ")) : null,
                s.weaknesses.length ? h("div", {}, "단점 ", evTag("Measured"), " ", s.weaknesses.slice(0, 3).map((a) => fmtAdv(a, "w")).join(" · ")) : null,
                h("div", { class: "c-text--muted muted" }, [...new Set([...s.strengths, ...s.weaknesses].map((a) => a.caveat))].join(" · ")),
              )
            : h("div", { class: "c-text--muted muted" }, p.anchor ? "확인된 장단점 없음" : "예시 구성 — 장단점 없음"),
        );
      }),
    ),
    h("h3", {}, "비교할 수 없는 것"),
    h(
      "ul",
      { class: "c-text--small", "data-section": "not-comparable" },
      cannot.map((m) => h("li", { "data-pack": m.packId }, h("strong", {}, m.tier), ` — ${m.cells[0].reason ?? "근거 없음"} `, evTag(m.cells[0].profile.class))),
      h("li", {}, "측정하지 않은 조건(예: 다른 스레드 수, 다른 프로젝트·장면) — 값을 만들지 않습니다."),
      ctx.excluded.map((e) => h("li", { "data-pack": e.id }, h("strong", {}, e.tier), ` — 제공하지 않음: ${e.reason}`)),
    ),
    h("div", { class: "l-actions" }, h("a", { class: "c-button", href: `#/studio/${simulation}`, "data-action": "replay-same" }, "같은 조건으로 다시 실행")),
  );
}
