import { CATEGORIES, KINDS, STARTER_PRIORITY, FRAME_PRESETS, resolveSimulation, synchronizedRun, synchronizedDevRun, packsForSimulation, goalBasedPicks } from "../../engine/index.mjs";
import { currentGoal } from "./packs.js";
import { h, segmented, evTag } from "../../../web/ui.js";
import { createFrameLanes } from "../../../web/components/frame-lanes.js";
import { createRenderLanes } from "../../../web/components/render-lanes.js";
import { createDevLanes } from "../components/dev-lanes.js";
import { createBlenderLanes } from "../components/blender-lanes.js";
import { blenderLaneSpecs } from "./studio-blender.js";
import { evaluateBlender, BLENDER_WORKLOAD } from "../../engine/index.mjs";
import { renderLaneSpecs, devLaneSpecs } from "./lane-specs.js";
import { save } from "../../../web/store/index.js";

const P = Object.fromEntries(FRAME_PRESETS.map((p) => [p.id, p]));
const FRAME_PAIRS = {
  frames: { label: "프레임 수", pair: [P["steady-60"], P["low-30"]] },
  pacing: { label: "고르지 않은 간격", pair: [P["low-30"], P["paced-30"]] },
  latency: { label: "입력 지연", pair: [P["steady-60"], P["laggy-60"]] },
};
const rank = (c) => STARTER_PRIORITY.indexOf(c.kind ?? "virtual");
const available = () => CATEGORIES.filter((c) => c.status === "available").sort((a, b) => rank(a) - rank(b));
const kindChip = (c) => (c.kind ? h("span", { class: `c-chip c-kind--${c.kind}`, "data-kind": c.kind, title: KINDS[c.kind].note }, KINDS[c.kind].label) : null);
const notYet = () => CATEGORIES.filter((c) => c.status !== "available");

/** Open a category in Studio with evidence-first suggested packs (minimal steps: one click). */
export function openCategory(ctx, id) {
  const r = resolveSimulation(id);
  if (!r.ok) return false;
  const sim = r.simulation.id;
  ctx.state.simulation = sim;
  if (sim !== "frame-experience") {
    const cond = { ...ctx.state.conditions[sim], ...r.preset };
    ctx.state.conditions[sim] = cond;
    // With a goal for this task, compare by the goal (closest meeting + a contrast); otherwise evidence-first.
    const goal = currentGoal(ctx, sim, cond);
    const g = goal ? goalBasedPicks({ simulation: sim, condition: cond, maxSeconds: goal.maxSeconds, packs: ctx.packs, registry: ctx.registry }) : null;
    const s = packsForSimulation(sim, ctx.packs, ctx.registry, cond);
    if (g?.picks.length >= 2) ctx.state.packSel[sim] = g.picks.map((x) => x.packId);
    else if (s.suggested.length >= 2) ctx.state.packSel[sim] = s.suggested;
  }
  save();
  location.hash = `#/studio/${sim}`;
  return true;
}

export function categoryList(ctx) {
  return h(
    "ul",
    { class: "r-research__cat-list" },
    CATEGORIES.map((c) => {
      const available = c.status === "available";
      return h(
        "li",
        { class: `r-research__cat ${available ? "" : "r-research__cat-off"}`, "data-category": c.id, "data-status": c.status },
        h(
          "button",
          { type: "button", class: "r-research__cat-btn", disabled: !available, "aria-describedby": `cat-${c.id}-note`, onclick: () => openCategory(ctx, c.id) },
          h("span", { class: "r-research__cat-name" }, c.label, " ", kindChip(c)),
          h("span", { class: "r-research__cat-q" }, c.question),
          h("span", { class: `r-research__cat-status c-status--${c.status}` }, available ? "체험하기 →" : c.status === "pending" ? "검증 대기" : "준비 중"),
        ),
        h("p", { class: "r-research__cat-note", id: `cat-${c.id}-note` }, available ? [evTag(c.evidenceClass), " ", c.evidence] : c.status === "pending" ? "실제 측정 검증이 판정되기 전이라 아직 제공하지 않습니다." : c.scopeNote),
      );
    }),
  );
}

function facts(c) {
  return h(
    "dl",
    { class: "r-research__facts" },
    h("div", {}, h("dt", {}, "프로그램·작업"), h("dd", {}, kindChip(c), " ", c.kind ? c.program.replace(/\s*\(실제 프로그램\)/, "") : c.program)),
    h("div", {}, h("dt", {}, "체험"), h("dd", {}, c.experience)),
    h("div", {}, h("dt", {}, "확인할 수 있는 차이"), h("dd", {}, c.difference)),
    h("div", {}, h("dt", {}, "지원 상태·근거"), h("dd", {}, h("span", { class: "c-status--ok" }, "작동함"), " · ", evTag(c.evidenceClass), " ", c.evidence)),
  );
}

export function renderStarter(root, ctx) {
  const AVAILABLE = available();
  const PLANNED = notYet();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let cat = AVAILABLE[0]?.id ?? "gaming"; // verified real program first when available
  let frameMode = "frames";
  let comp = null;
  let loopTimer = null;
  const stage = h("div", { class: "r-research__preview-stage" });
  const sub = h("div", { class: "r-research__preview-sub" });
  const factsBox = h("div", { class: "preview-facts" });
  const status = h("p", { class: "r-research__preview-note c-text--small c-text--muted muted", "aria-live": "polite" });

  function stop() {
    clearTimeout(loopTimer);
    comp?.destroy();
    comp = null;
  }
  function autoLoop() {
    if (reduced) return;
    clearTimeout(loopTimer);
    loopTimer = setTimeout(() => comp?.run(), 2600);
  }

  function mount() {
    stop();
    stage.replaceChildren();
    sub.replaceChildren();
    const c = AVAILABLE.find((x) => x.id === cat);
    factsBox.replaceChildren(facts(c));
    stage.dataset.kind = c.simulation;
    if (c.simulation === "frame-experience") {
      comp = createFrameLanes(stage, { conditions: FRAME_PAIRS[frameMode].pair, autopilot: true, compact: true, seed: 7 });
      sub.append(
        segmented({
          label: "비교할 차이",
          value: frameMode,
          options: Object.entries(FRAME_PAIRS).map(([value, x]) => ({ value, label: x.label })),
          onChange: (v) => ((frameMode = v), mount()),
        }),
        h("p", { class: "c-hint" }, "장면을 드래그하거나 W A S D · 방향키로 움직여 보세요. 두 화면은 같은 입력을 받습니다."),
      );
      status.textContent =
        frameMode === "pacing"
          ? "두 화면의 평균 프레임 수는 같습니다(30 fps). 오른쪽은 프레임 간격이 번갈아 짧고 길어집니다. 예시 조건이며 특정 게임·그래픽카드의 성능이 아닙니다."
          : "예시 조건입니다. 특정 게임이나 그래픽카드의 성능을 예측하지 않습니다. 화면 주사율보다 높은 프레임은 표시할 수 없습니다.";
      return;
    }
    const sim = c.simulation;
    if (sim === "blender-render") {
      // Real Blender 4.5.17 records on R1: the same preset with and without concurrent CPU work (BLD-1 presets only).
      const preset = ctx.validation?.["blender.activation"]?.presets?.[0];
      const r1 = ctx.packs.find((p) => p.anchor?.device === "R1" && p.profiles?.["blender-scene"]);
      const rows = BLENDER_WORKLOAD.conditions.background.values.map((b) => ({ id: `R1-b${b}`, pack: r1, result: evaluateBlender(r1, { preset, background: b }, ctx.registry) }));
      comp = createBlenderLanes(stage, { lanes: blenderLaneSpecs(ctx, rows, { titleOf: (p, r) => `${p.tier} · 동시 작업 ${BLENDER_WORKLOAD.conditions.background.names[r.condition.background]}` }), onFinish: autoLoop });
      status.textContent = `실제 Blender 4.5.17 렌더 기록(${BLENDER_WORKLOAD.conditions.preset.names[preset]})을 재생합니다. 기준 기기 R1 한 대의 기록이며 다른 장면·GPU·뷰포트는 다루지 않습니다.`;
      sub.append(h("button", { type: "button", class: "c-button", "data-action": "preview-run", onclick: () => (clearTimeout(loopTimer), comp?.run()) }, "다시 재생"));
      if (!reduced) comp.run();
      return;
    }
    const cond = { ...ctx.state.conditions[sim], ...(c.preset ?? {}) };
    const s = packsForSimulation(sim, ctx.packs, ctx.registry, cond);
    const ids = s.suggested.slice(0, sim === "dev-build" ? 2 : 3);
    const packs = ids.map((id) => ctx.packsById.get(id));
    if (packs.length < 2) {
      stage.append(h("p", { class: "c-empty empty" }, "이 작업은 아직 비교할 실측 기록이 부족합니다."));
      comp = null;
      return;
    }
    if (sim === "dev-build") {
      const run = synchronizedDevRun({ packs, condition: cond, registry: ctx.registry });
      comp = createDevLanes(stage, { lanes: devLaneSpecs(ctx, run), compact: true, onFinish: autoLoop });
      status.textContent = "실제 tsc 실행을 기록한 그대로 재생합니다. 같은 기기(R1)에서 사용할 수 있는 코어 종류만 다르게 한 두 프로파일입니다.";
    } else {
      const run = synchronizedRun({ packs, condition: cond, registry: ctx.registry });
      comp = createRenderLanes(stage, { lanes: renderLaneSpecs(ctx, run), compact: true, onFinish: autoLoop });
      status.textContent = c.id === "multitasking" ? `다른 작업 ${cond.background}개를 함께 돌리는 조건입니다. 자체 CPU 부하이며 실제 프로그램 부하가 아닙니다.` : "자체 제작 CPU 타일 작업입니다. Blender 등 상용 렌더러의 시간이 아닙니다.";
    }
    sub.append(
      h("button", { type: "button", class: "c-button", "data-action": "preview-run", onclick: () => (clearTimeout(loopTimer), comp?.run()) }, "다시 재생"),
      h("p", { class: "c-hint" }, "모든 화면이 같은 시작 신호로 함께 출발합니다."),
    );
    if (!reduced) comp.run();
  }

  root.append(
    h(
      "section",
      { class: "l-page page r-research__starter" },
      h(
        "div",
        { class: "r-research__hero" },
        h("h1", {}, "작업으로 사양 차이 보기"),
        h("p", { class: "c-lede" }, "하고 싶은 작업을 고르고, 서로 다른 사양에서 어떻게 달라지는지 직접 보고 움직여 보세요. 부품 이름을 몰라도 됩니다."),
      ),
      h(
        "div",
        { class: "c-preview" },
        h(
          "div",
          { class: "r-research__preview-bar" },
          segmented({ label: "작업 고르기", value: cat, options: AVAILABLE.map((c) => ({ value: c.id, label: c.label })), onChange: (v) => ((cat = v), mount()) }),
        ),
        stage,
        sub,
        status,
        factsBox,
        h(
          "div",
          { class: "l-actions" },
          h("button", { type: "button", class: "c-button c-button--primary", "data-action": "open-studio", onclick: () => openCategory(ctx, cat) }, "시뮬레이션에서 자세히 비교하기"),
          h("a", { class: "c-button c-button--text text", href: "#/simulations" }, "모든 시뮬레이션과 지원 범위"),
        ),
      ),
      h("p", { class: "r-research__planned c-text--small c-text--muted muted", "data-planned": PLANNED.map((c) => c.id).join(",") }, `준비 중: ${PLANNED.map((c) => (c.status === "pending" ? `${c.label}(측정 전)` : c.label)).join(" · ")} — 측정 근거를 확보한 뒤 지원합니다.`),
    ),
  );
  mount();
  return stop;
}
