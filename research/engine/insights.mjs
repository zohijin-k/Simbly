// Spec-pack insights: observed advantages, comparison suggestions, recommendation gate, personal target spec.
// Only Measured evidence produces an "observed advantage". Illustrative and Unknown never do.
import { evaluateRender } from "./performance-model.mjs";
import { WORKLOADS } from "./workload.mjs";
import { evaluateDev, DEV_WORKLOAD, observedDifference } from "./dev-engine.mjs";
import { BLENDER_WORKLOAD, evaluateBlender } from "./blender-engine.mjs";

const renderGrid = () => {
  const w = WORKLOADS["render-tile-32"].conditions;
  return w.workers.values.flatMap((workers) => w.background.values.map((background) => ({ workers, background })));
};
const devGrid = () => DEV_WORKLOAD.conditions.scenario.values.flatMap((scenario) => DEV_WORKLOAD.conditions.background.values.map((background) => ({ scenario, background })));

export function conditionText(simulation, c) {
  if (simulation === "render-job") return `동시 작업 ${WORKLOADS["render-tile-32"].conditions.background.names[c.background]}${c.workers !== 8 ? ` · 작업 스레드 ${c.workers}` : ""}`;
  if (simulation === "dev-build") return `${DEV_WORKLOAD.conditions.scenario.names[c.scenario]} · 동시 작업 ${DEV_WORKLOAD.conditions.background.names[c.background]}`;
  if (simulation === "blender-render") return `${BLENDER_WORKLOAD.conditions.preset.names[c.preset]} · 동시 작업 ${BLENDER_WORKLOAD.conditions.background.names[c.background]}`;
  return "";
}

/** Measured advantages between packs (range-separated only). Cross-device pairs carry a caveat. */
export function observedAdvantages(packs, registry) {
  const out = new Map(packs.map((p) => [p.id, []]));
  const add = (simulation, cond, evals) => {
    for (let i = 0; i < evals.length; i++)
      for (let j = i + 1; j < evals.length; j++) {
        const [pa, a] = evals[i],
          [pb, b] = evals[j];
        if (a.completion.class !== "Measured" || b.completion.class !== "Measured") continue;
        const d = observedDifference(a.completion, b.completion);
        if (!d.observed) continue;
        const [win, lose] = d.faster === "a" ? [pa, pb] : [pb, pa];
        const sameDevice = a.completion.device === b.completion.device;
        out.get(win.id).push({
          simulation,
          condition: cond,
          conditionText: conditionText(simulation, cond),
          vs: lose.id,
          vsTier: lose.tier,
          ratio: d.ratio,
          class: "Measured",
          caveat: sameDevice ? "같은 기준 기기에서 측정" : "서로 다른 기준 기기의 측정 (기기·측정 시점 차이 포함)",
        });
      }
  };
  for (const cond of renderGrid()) {
    const ev = packs.map((p) => [p, evaluateRender(p, cond, registry)]);
    add("render-job", cond, ev);
  }
  for (const cond of devGrid()) {
    const ev = packs.map((p) => [p, evaluateDev(p, cond, registry)]);
    add("dev-build", cond, ev);
  }
  for (const list of out.values()) list.sort((x, y) => y.ratio - x.ratio);
  return out;
}

/** Which packs a simulation offers and which 2–3 to suggest for a first comparison (evidence first). */
export function packsForSimulation(simulation, packs, registry, condition) {
  const offered = packs.filter((p) => !p.onlyFor || p.onlyFor.includes(simulation));
  const evalOne = (p) =>
    simulation === "render-job" ? evaluateRender(p, condition ?? {}, registry).completion : simulation === "dev-build" ? evaluateDev(p, condition ?? {}, registry).completion : simulation === "blender-render" ? evaluateBlender(p, condition ?? {}, registry).completion : { class: "Unknown" };
  const rank = { Measured: 0, Modeled: 1, Illustrative: 2, Unknown: 3 };
  const rows = offered.map((p) => ({ pack: p, completion: evalOne(p) }));
  const ordered = [...rows].sort((a, b) => rank[a.completion.class] - rank[b.completion.class]);
  const evidencedRows = ordered.filter((r) => r.completion.class !== "Unknown");
  const suggested = evidencedRows.slice(0, 3).map((r) => r.pack.id);
  const measured = rows.filter((r) => r.completion.class === "Measured").length;
  return {
    offered: rows,
    suggested,
    why:
      measured >= 2
        ? `실측 기록이 있는 구성 ${measured}개를 먼저 비교하도록 골랐습니다${suggested.length > measured ? " (나머지는 예시 구성)" : ""}.`
        : "실측 기록이 부족해 예시 구성을 함께 골랐습니다.",
  };
}

/**
 * Purchase recommendation gate. A real-hardware recommendation requires purchase-grade evidence
 * (pack.purchaseValidated === true AND a validated transfer to real products). None exists, so this
 * always returns requirement-only with the reasons.
 */
export function recommendationGate(packs) {
  const validated = packs.filter((p) => p.purchaseValidated === true);
  const reasons = ["사양팩은 가상 프로파일이며 실제 구매용으로 검증되지 않았습니다 (purchaseValidated=false)."];
  if (!validated.length) reasons.push("기준 기기 측정을 다른 하드웨어로 옮기는 검증(2.0 G5)이 실패했습니다.");
  return { mode: "requirement-only", purchaseRecommendation: null, reasons };
}

const UNDETERMINABLE = [
  { item: "그래픽 성능 (GPU)", reason: "그래픽 처리 성능을 측정한 근거가 없습니다. 프레임 체험은 조건(예시)을 직접 비교한 것입니다." },
  { item: "메모리 용량", reason: "측정한 작업들은 메모리 용량에 좌우되지 않았고, 용량별 측정이 없습니다." },
  { item: "저장장치 속도·용량", reason: "저장장치 성능을 측정하지 않았습니다." },
  { item: "특정 CPU 모델명·제품", reason: "기준 기기 2대의 결과를 다른 CPU로 옮기는 검증이 실패했습니다 (2.0 G5)." },
  { item: "가격", reason: "가격 정보를 다루지 않습니다." },
];

/**
 * Personal performance target spec from saved criteria. Never a purchase spec.
 * spec = { simulation, result } as saved by Compare (result from solveRender / solveDev / solveFrame).
 */
export function buildTargetSpec(specs, packs) {
  const gate = recommendationGate(packs);
  const latest = new Map();
  for (const s of specs) latest.set(s.simulation, s); // the latest criterion per simulation
  const targets = [],
    resources = [],
    headroom = [],
    evidence = new Set();
  for (const s of latest.values()) {
    const r = s.result;
    targets.push({ simulation: s.simulation, statement: r.requirement.statement, class: r.requirement.class ?? "Measured", scope: r.requirement.scope ?? null });
    for (const f of r.findings ?? []) resources.push({ simulation: s.simulation, ...f });
    for (const p of r.packs ?? []) if (p.class === "Measured" || p.class === "Modeled") for (const e of p.evidence ?? []) evidence.add(e);
    if (r.requirement.maxSeconds) {
      const sat = (r.packs ?? []).filter((p) => p.verdict === "satisfies" && p.class === "Measured" && p.seconds !== null);
      if (sat.length) {
        const best = sat.reduce((a, b) => (a.seconds < b.seconds ? a : b));
        headroom.push({ simulation: s.simulation, target: r.requirement.maxSeconds, best: best.seconds, worstRun: best.max ?? null, packId: best.packId, tier: best.tier, margin: (r.requirement.maxSeconds - (best.max ?? best.seconds)) / r.requirement.maxSeconds, class: "Measured" });
      } else headroom.push({ simulation: s.simulation, target: r.requirement.maxSeconds, best: null, margin: null, class: "Unknown", note: "목표를 충족한 실측 구성이 없습니다." });
    }
  }
  return {
    kind: "personal-performance-target",
    title: "개인 성능 목표 명세서",
    notPurchaseSpec: true,
    recommendation: gate,
    targets,
    resources,
    headroom,
    evidence: [...evidence].sort(),
    undeterminable: UNDETERMINABLE,
  };
}
