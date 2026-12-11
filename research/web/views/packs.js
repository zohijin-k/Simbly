import { SIMULATIONS, FRAME_PRESETS, PHYSICAL_FIELDS, PARAMETER_FIELDS, MEASURED_FIELDS, resolveField, packsForSimulation, observedAdvantages, conditionText, recommendationGate, packTraits, goalBasedPicks, targetsFromSpecs } from "../../engine/index.mjs";
import { h, evTag, toast, fmtS } from "../../../web/ui.js";
import { save } from "../../../web/store/index.js";
import { laneLabel } from "../../../web/components/frame-lanes.js";

const MAX = 3;

const ROLE = {
  "closest-meeting": "내 목표에 가장 가까운 충족",
  meeting: "목표 충족",
  uncertain: "목표 경계 (불확실)",
  "contrast-missing": "비교용 · 목표 미달",
  "measured-reference": "실측 · 체험 가능",
};

/** The user's goal for this task and condition: set here, or the latest one saved from Compare. */
export function currentGoal(ctx, simId, cond) {
  const own = ctx.state.goals?.[simId];
  if (own && JSON.stringify(own.condition) === JSON.stringify(cond)) return { maxSeconds: own.maxSeconds, source: "packs" };
  const saved = targetsFromSpecs(ctx.state.specs).filter((t) => t.simulation === simId && t.metric === "completion-seconds" && JSON.stringify(t.condition) === JSON.stringify(cond)).at(-1);
  return saved ? { maxSeconds: saved.limit, source: "my-specs" } : null;
}

function goalPanel(ctx, sim, cond, goal, picks, rerender) {
  const input = h("input", { type: "number", min: "0.1", max: "60", step: "0.05", value: goal ? String(goal.maxSeconds) : "", inputmode: "decimal", "aria-label": "목표 완료 시간 (초)", "data-control": "goal" });
  const apply = () => {
    const v = Number(input.value);
    if (!(v > 0)) return toast("목표 시간을 초 단위로 입력하세요.");
    ctx.state.goals = { ...(ctx.state.goals ?? {}), [sim.id]: { maxSeconds: v, condition: cond } };
    save();
    rerender();
  };
  return h(
    "section",
    { class: "r-research__goal-panel", "data-section": "goal", "data-mode": picks.mode },
    h("label", { class: "r-research__goal-row" }, h("span", {}, `내 목표: 이 작업(${conditionText(sim.id, cond)})이`), input, h("span", {}, "초 안에 끝나면 충분"), h("button", { type: "button", class: "c-button", "data-action": "apply-goal", onclick: apply }, "목표로 고르기")),
    h(
      "p",
      { class: "c-text--small c-text--muted muted" },
      picks.mode === "goal"
        ? [goal.source === "my-specs" ? "작업과 기준에 저장한 목표입니다. " : "", picks.note]
        : picks.note,
    ),
    picks.notJudged.length ? h("p", { class: "c-text--small c-text--muted muted", "data-section": "not-judged" }, `판정하지 않은 구성: ${picks.notJudged.map((n) => ctx.packsById.get(n.packId)?.tier ?? n.packId).join(" · ")} — 예시 값이거나 근거가 없습니다.`) : null,
  );
}

function fieldText(key, f, spec) {
  if (f.class === "Unknown") return f.estimateOnly ? (f.validation === "preregistered-fail" ? "미검증 (G5 FAIL)" : "미검증 (EVP-1 V1 FAIL)") : "—";
  if (key === "cpu.performanceCores" && f.evidence?.includes("fact.r1.ecore-clamp")) return "0 (제한 실행)";
  const v = f.value;
  if (key === "cpu.throughputModel") {
    if (typeof v !== "object") return String(v);
    const pc = v.pSpeed.map((x) => x.toFixed(2)).join(" / ");
    return `성능 코어 ${pc} CU/s · 효율 코어 ${v.eCores ? v.eSpeed.toFixed(2) : "—"} CU/s`;
  }
  const unit = f.unit || spec?.unit || "";
  if (typeof v === "number") return `${Number.isInteger(v) ? v : v.toFixed(2)}${unit && unit !== "개" ? " " + unit : ""}`;
  return String(v);
}

function detailTable(ctx, packs) {
  const specOf = { "물리 사양": PHYSICAL_FIELDS, "성능 파라미터": PARAMETER_FIELDS, "직접 측정": MEASURED_FIELDS };
  const row = (group, key, label) =>
    h(
      "tr",
      {},
      h("th", { scope: "row" }, h("span", { class: "c-text--muted muted" }, group), " ", label),
      packs.map((p) => {
        const src = group === "물리 사양" ? p.physical[key] : group === "성능 파라미터" ? p.parameters[key] : p.measured?.[key];
        if (!src) return h("td", {}, h("span", { class: "c-text--muted muted" }, "—"), " ", evTag("Unknown"));
        const f = resolveField(src, ctx.registry);
        return h("td", { "data-field": key, "data-class": f.class }, fieldText(key, f, specOf[group][key]), " ", evTag(f.class));
      }),
    );
  return h(
    "div",
    { class: "c-table-wrap" },
    h(
      "table",
      { class: "spec-table" },
      h("caption", {}, "물리 사양, 모델 입력 파라미터, 직접 측정값을 구분해 표시합니다. 코어 수만으로 처리 성능을 정하지 않습니다. 작업별 실측 성능은 각 시뮬레이션의 비교 화면에서, 근거의 적용 범위는 각 출처에서 확인합니다."),
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "항목"), packs.map((p) => h("th", { scope: "col" }, p.tier)))),
      h(
        "tbody",
        {},
        Object.entries(PHYSICAL_FIELDS).map(([k, s]) => row("물리 사양", k, s.label)),
        Object.entries(PARAMETER_FIELDS).map(([k, s]) => row("성능 파라미터", k, s.label)),
        Object.entries(MEASURED_FIELDS).map(([k, s]) => row("직접 측정", k, s.label)),
      ),
    ),
  );
}

function renderFrameConditions(root, ctx) {
  const sel = new Set(ctx.state.frameConditions);
  const cont = h("button", { type: "button", class: "c-button c-button--primary", onclick: go }, "시뮬레이션에서 비교하기");
  function go() {
    if (sel.size < 2) return toast("비교할 조건을 2개 이상 고르세요.");
    ctx.state.frameConditions = FRAME_PRESETS.filter((p) => sel.has(p.id)).map((p) => p.id);
    ctx.state.simulation = "frame-experience";
    save();
    location.hash = "#/studio/frame-experience";
  }
  root.append(
    h(
      "section",
      { class: "l-page page" },
      h("p", { class: "r-research__crumb" }, h("a", { href: "#/simulations" }, "연구 시뮬레이션"), " / 프레임 체험"),
      h("h1", {}, "비교할 프레임 조건 고르기"),
      h("p", { class: "c-notice" }, SIMULATIONS["frame-experience"].packBindingNote),
      h(
        "ul",
        { class: "r-research__pick-list" },
        FRAME_PRESETS.map((p) =>
          h(
            "li",
            {},
            h(
              "label",
              { class: "r-research__pick" },
              h("input", {
                type: "checkbox",
                value: p.id,
                checked: sel.has(p.id),
                onchange: (e) => {
                  if (e.target.checked && sel.size >= MAX) {
                    e.target.checked = false;
                    return toast(`최대 ${MAX}개까지 비교할 수 있습니다.`);
                  }
                  if (e.target.checked) sel.add(p.id);
                  else sel.delete(p.id);
                },
              }),
              h("span", { class: "r-research__pick-main" }, h("strong", {}, p.label), h("span", {}, laneLabel(p))),
              evTag("Illustrative"),
            ),
          ),
        ),
      ),
      h("div", { class: "l-actions" }, cont),
    ),
  );
}

export function renderPacks(root, ctx, [simId]) {
  const sim = SIMULATIONS[simId ?? ctx.state.simulation];
  if (!sim) {
    location.hash = "#/simulations";
    return;
  }
  if (sim.status !== "available") {
    root.append(h("section", { class: "l-page page" }, h("h1", {}, sim.label), h("p", { class: "c-notice", "data-status": sim.status }, sim.pendingNote ?? "아직 제공하지 않는 시뮬레이션입니다."), h("a", { class: "c-button", href: "#/simulations" }, "지원 범위 보기")));
    return;
  }
  if (sim.packBinding === "conditions") return renderFrameConditions(root, ctx);
  const cond = ctx.state.conditions[sim.id];
  const info = packsForSimulation(sim.id, ctx.packs, ctx.registry, cond);
  const adv = observedAdvantages(ctx.packs, ctx.registry);
  const gate = recommendationGate(ctx.packs);
  const usable = info.offered.filter((r) => r.completion.class !== "Unknown");
  const noEvidence = info.offered.filter((r) => r.completion.class === "Unknown");
  const sel = new Set((ctx.state.packSel[sim.id] ?? []).filter((id) => usable.some((r) => r.pack.id === id)));
  const boxes = new Map();
  const detail = h("div", { class: "detail", hidden: !ctx.state.expert });
  detail.replaceChildren(detailTable(ctx, ctx.packs));
  const unit = sim.id === "dev-build" ? "빌드" : "완료";
  const traits = packTraits({ simulation: sim.id, packs: ctx.packs, registry: ctx.registry, traitDoc: ctx.traitDoc });
  const traitOf = new Map(traits.rows.map((t) => [t.packId, t]));
  const goal = currentGoal(ctx, sim.id, cond);
  const picks = goalBasedPicks({ simulation: sim.id, condition: cond, maxSeconds: goal?.maxSeconds ?? null, packs: ctx.packs, registry: ctx.registry });
  const roleOf = new Map(picks.picks.map((x) => [x.packId, x]));
  const suggested = picks.picks.length >= 2 ? picks.picks.map((x) => x.packId) : info.suggested;
  const rerender = () => {
    root.replaceChildren();
    renderPacks(root, ctx, [sim.id]);
  };

  function row(r) {
    const p = r.pack;
    const mine = (adv.get(p.id) ?? []).filter((a) => a.simulation === sim.id).slice(0, 2);
    const box = h("input", {
      type: "checkbox",
      value: p.id,
      checked: sel.has(p.id),
      onchange: (e) => {
        if (e.target.checked && sel.size >= MAX) {
          e.target.checked = false;
          return toast(`최대 ${MAX}개까지 비교할 수 있습니다.`);
        }
        if (e.target.checked) sel.add(p.id);
        else sel.delete(p.id);
      },
    });
    boxes.set(p.id, box);
    return h(
      "li",
      { "data-pack": p.id, "data-class": r.completion.class },
      h(
        "label",
        { class: "r-research__pick" },
        box,
        h(
          "span",
          { class: "r-research__pick-main" },
          h("strong", {}, p.tier, roleOf.has(p.id) ? h("span", { class: "c-chip", "data-role": roleOf.get(p.id).role }, ROLE[roleOf.get(p.id).role]) : null),
          h("span", {}, p.headline),
          h(
            "span",
            { class: "r-research__trait c-text--small", "data-trait": traitOf.get(p.id)?.trait ?? "none" },
            h("span", { class: `c-chip c-kind ${p.anchor ? "c-ref" : "c-virtual"}` }, p.anchor ? `실측 참조 기기 ${p.anchor.device}` : "가상 사양팩"),
            " 이 작업에서: ",
            h("strong", {}, traitOf.get(p.id)?.label ?? "미확인"),
            traitOf.get(p.id)?.sameDeviceOnly ? h("span", { class: "c-text--muted muted", "data-scope": "same-device" }, " (같은 기기 비교)") : null,
            " ",
            evTag(traitOf.get(p.id)?.class ?? "Unknown"),
          ),
          h("span", { class: "c-text--muted muted" }, p.plain),
          mine.length
            ? h("span", { class: "r-research__adv c-text--small" }, "관측된 장점: ", mine.map((a) => `${a.conditionText}에서 ${a.vsTier}보다 ${((a.ratio - 1) * 100).toFixed(0)}% 빠름`).join(" · "), ` (${mine[0].caveat})`)
            : h("span", { class: "r-research__adv c-text--small c-text--muted muted" }, r.completion.class === "Measured" ? "이 작업에서 다른 실측 구성과 확인된 차이 없음 (측정 범위 겹침)" : "예시 구성 — 관측된 장점 없음"),
        ),
        h("span", { class: "r-research__pick-ev" }, evTag(r.completion.class), " ", r.completion.value !== null ? `${unit} ${fmtS(r.completion.value)}` : ""),
      ),
    );
  }

  root.append(
    h(
      "section",
      { class: "l-page page" },
      h("p", { class: "r-research__crumb" }, h("a", { href: `#/studio/${sim.id}` }, "시뮬레이션"), ` / ${sim.label} 사양팩`),
      h("h1", {}, "비교할 사양팩 고르기"),
      h("p", { class: "c-lede" }, `2–3개를 고르면 같은 작업(${conditionText(sim.id, cond)})을 동시에 실행해 비교합니다.`),
      goalPanel(ctx, sim, cond, goal, picks, rerender),
      h("p", { class: "c-text--small c-text--muted muted" }, picks.picks.length >= 2 ? "목표 기준으로 고른 조합입니다." : info.why, " ", h("button", { type: "button", class: "c-button c-button--text text", "data-action": "use-suggested", onclick: () => { sel.clear(); suggested.forEach((id) => sel.add(id)); boxes.forEach((b, id) => (b.checked = sel.has(id))); } }, "이 조합으로 비교")),
      h("ul", { class: "r-research__pick-list" }, usable.map(row)),
      h("p", { class: "c-text--small c-text--muted muted" }, ctx.packNotice, " ", gate.reasons[1] ?? ""),
      h(
        "details",
        { class: "c-explain", "data-section": "traits" },
        h("summary", {}, "사양팩 유형은 작업마다 다릅니다"),
        h("p", { class: "c-text--small" }, `이 작업은 ${traits.demand.basis}입니다. 유형은 이름이나 등급이 아니라, 이 작업에서 다른 실측 구성보다 측정 범위가 겹치지 않게 빨랐는지로만 정합니다. 확인된 차이가 없으면 ‘특성 미확인’으로 둡니다.`),
        h(
          "ul",
          { class: "c-text--small" },
          traits.rows.map((t) => h("li", { "data-pack": t.packId }, h("strong", {}, t.tier), ` — ${t.label}: ${t.why} `, evTag(t.class), t.caveats?.length ? h("span", { class: "c-text--muted muted" }, ` (${t.caveats.join(", ")})`) : null)),
        ),
        traits.unsupported.length
          ? [h("p", { class: "c-text--small" }, h("strong", {}, "다루지 않는 유형")), h("ul", { class: "c-text--small", "data-section": "unsupported-traits" }, traits.unsupported.map((u) => h("li", { "data-trait": u.trait }, h("strong", {}, u.label), ` — ${u.reason} `, evTag("Unknown", "미지원"))))]
          : null,
      ),
      noEvidence.length || ctx.excluded.length
        ? h(
            "details",
            { class: "c-explain", "data-section": "no-evidence" },
            h("summary", {}, `이 작업의 근거가 없어 비교에서 뺀 구성 ${noEvidence.length + ctx.excluded.length}개`),
            h(
              "ul",
              {},
              noEvidence.map((r) => h("li", { "data-pack": r.pack.id }, h("strong", {}, r.pack.tier), ` — ${r.completion.reason ?? "근거 없음"} `, evTag("Unknown"))),
              ctx.excluded.map((x) => h("li", { "data-pack": x.id }, h("strong", {}, x.tier), ` — 제공하지 않음: ${x.reason}`)),
            ),
          )
        : null,
      h(
        "label",
        { class: "c-toggle" },
        h("input", {
          type: "checkbox",
          checked: ctx.state.expert,
          onchange: (e) => {
            ctx.state.expert = e.target.checked;
            detail.hidden = !e.target.checked;
            save();
          },
        }),
        " 상세 사양과 근거 보기",
      ),
      detail,
      h(
        "div",
        { class: "l-actions" },
        h(
          "button",
          {
            type: "button",
            class: "c-button c-button--primary",
            "data-action": "to-studio",
            onclick: () => {
              if (sel.size < 2) return toast("비교할 사양팩을 2개 이상 고르세요.");
              ctx.state.packSel[sim.id] = usable.map((r) => r.pack.id).filter((id) => sel.has(id));
              ctx.state.simulation = sim.id;
              save();
              location.hash = `#/studio/${sim.id}`;
            },
          },
          "시뮬레이션에서 동시에 실행하기",
        ),
      ),
    ),
  );
}
