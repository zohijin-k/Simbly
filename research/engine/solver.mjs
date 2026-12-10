// Specification Solver: from "this was enough for me" to a performance requirement.
//
// Output is a requirement + which packs satisfy it (with the evidence class of the deciding value),
// plus an illustrative exploration of virtual core configurations. Pareto minimality follows the
// dominance semantics of packages/engine-reference/src/solver.ts (no worse in every objective,
// strictly better in one), applied here to (performance cores, efficiency cores).
import { simulate } from "../../engine/core.mjs";
import { evaluateRender } from "./performance-model.mjs";
import { renderScenario, validateCondition } from "./workload.mjs";
import { evaluateDev, validateDevCondition, DEV_WORKLOAD } from "./dev-engine.mjs";

export function dominatesMin(a, b, keys) {
  return keys.every((k) => a[k] <= b[k]) && keys.some((k) => a[k] < b[k]);
}

export function paretoMinimal(items, keys) {
  return items.filter((x) => !items.some((y) => y !== x && dominatesMin(y, x, keys)));
}

/** Virtual configurations derived from a calibrated base model (same derivation as the Performance pack). */
export function exploreConfigurations(baseModel, condition, maxP = 8, maxE = 8, workload = "render-tile-32") {
  const hw0 = baseModel.hardware;
  const p1 = hw0.pSpeed[0],
    pAll = hw0.pSpeed.at(-1);
  const out = [];
  for (let P = 1; P <= maxP; P++)
    for (let E = 0; E <= maxE; E++) {
      const pSpeed = Array.from({ length: P }, (_, i) => (P > 1 ? p1 + ((pAll - p1) * i) / (P - 1) : p1));
      const hw = { id: `virtual-${P}p${E}e`, evidence: "Illustrative", pCores: P, eCores: E, pSpeed, eSpeed: E ? hw0.eSpeed : 0, streamRatePerSpeed: hw0.streamRatePerSpeed, memoryBandwidth: hw0.memoryBandwidth };
      const seconds = simulate(hw, renderScenario(workload, condition, baseModel.work.tile)).summary.makespan;
      out.push({ pCores: P, eCores: E, cores: P + E, seconds });
    }
  return out;
}

export function solveRender({ criterion, packs, registry, workload = "render-tile-32", baseModelId = "model.r1.B" }) {
  const maxSeconds = criterion?.maxSeconds;
  if (!(maxSeconds > 0)) throw Error("criterion.maxSeconds must be positive");
  const cond = validateCondition(workload, criterion);
  const packVerdicts = packs.map((p) => {
    const r = evaluateRender(p, cond, registry, workload);
    const v = r.completion.value;
    return {
      packId: p.id,
      tier: p.tier,
      verdict: v === null ? "unknown" : v <= maxSeconds ? "satisfies" : "does-not-satisfy",
      seconds: v,
      max: r.completion.range?.[1] ?? null,
      class: r.completion.class,
      evidence: r.completion.evidence,
    };
  });
  const base = registry.require(baseModelId);
  const explored = exploreConfigurations(base, cond).filter((c) => c.seconds <= maxSeconds);
  const minimal = paretoMinimal(explored, ["pCores", "eCores"]).sort((a, b) => a.cores - b.cores || a.pCores - b.pCores);
  return {
    requirement: {
      workload,
      condition: cond,
      maxSeconds,
      statement: `동시 작업 ${cond.background}개와 함께 32타일 작업(작업 스레드 ${cond.workers}개)을 ${maxSeconds.toFixed(2)}초 이내에 완료`,
      class: "Measured",
      scope: "자체 제작 CPU 타일 작업 기준. 상용 렌더러 시간이 아닙니다.",
    },
    packs: packVerdicts,
    findings: measuredFindings(packVerdicts, packs, "렌더 작업"),
    exploration: {
      class: "Illustrative",
      basis: `${baseModelId} 보정값에서 파생한 가상 코어 구성 (성능 1–8, 효율 0–8). 구매 사양이 아님.`,
      minimal: minimal.slice(0, 6),
      satisfiedCount: explored.length,
    },
  };
}

/** Facts that follow from Measured verdicts only (never from Illustrative or Unknown). */
function measuredFindings(verdicts, packs, taskLabel) {
  const byId = new Map(packs.map((p) => [p.id, p]));
  const out = [];
  for (const v of verdicts) {
    if (v.class !== "Measured") continue;
    const p = byId.get(v.packId);
    const dev = p.anchor ? `${p.anchor.device}` : "";
    out.push({
      kind: v.verdict === "satisfies" ? "met" : "not-met",
      packId: v.packId,
      text: `${p.tier} (${p.headline}, 기준 기기 ${dev}): ${taskLabel} 목표 ${v.verdict === "satisfies" ? "충족" : "미충족"} — 실측 중앙 ${v.seconds.toFixed(2)} s${v.max !== null ? `, 최대 ${v.max.toFixed(2)} s` : ""}`,
      class: "Measured",
      evidence: v.evidence,
    });
  }
  return out;
}

/** Development task: "a build within X s is enough for me" → requirement + verdicts (Measured only, never estimated). */
export function solveDev({ criterion, packs, registry }) {
  const maxSeconds = criterion?.maxSeconds;
  if (!(maxSeconds > 0)) throw Error("criterion.maxSeconds must be positive");
  const cond = validateDevCondition(criterion);
  const verdicts = packs.map((p) => {
    const r = evaluateDev(p, cond, registry);
    const v = r.completion.value;
    return { packId: p.id, tier: p.tier, verdict: v === null ? "unknown" : v <= maxSeconds ? "satisfies" : "does-not-satisfy", seconds: v, max: r.completion.range?.[1] ?? null, class: r.completion.class, evidence: r.completion.evidence, reason: v === null ? r.completion.reason : null };
  });
  const findings = measuredFindings(verdicts, packs, DEV_WORKLOAD.conditions.scenario.names[cond.scenario]);
  const byId = new Map(packs.map((p) => [p.id, p]));
  // Contrast on the same device: different execution profiles of one reference device, both measured.
  const m = verdicts.filter((v) => v.class === "Measured");
  for (let i = 0; i < m.length; i++)
    for (let j = 0; j < m.length; j++) {
      const a = byId.get(m[i].packId),
        b = byId.get(m[j].packId);
      if (i === j || a.anchor?.device !== b.anchor?.device || m[i].verdict !== "satisfies" || m[j].verdict !== "does-not-satisfy") continue;
      findings.push({
        kind: "contrast",
        text: `같은 기기 ${a.anchor.device}에서 ${a.tier}(${a.headline})은 충족, ${b.tier}(${b.headline})은 미충족 — 이 기기·이 작업에서는 사용 가능한 코어의 종류(속도)가 결과를 갈랐습니다.`,
        class: "Measured",
        evidence: [...m[i].evidence, ...m[j].evidence],
      });
    }
  return {
    requirement: {
      workload: "dev-tsc",
      condition: cond,
      maxSeconds,
      statement: `고정된 TypeScript 프로젝트(${DEV_WORKLOAD.project})의 ${DEV_WORKLOAD.conditions.scenario.names[cond.scenario]}를 동시 작업 ${DEV_WORKLOAD.conditions.background.names[cond.background]} 조건에서 ${maxSeconds.toFixed(2)}초 이내에 완료`,
      class: "Measured",
      scope: "이 프로젝트·이 TypeScript 버전에서만. 다른 프로젝트의 빌드 시간으로 일반화하지 않습니다.",
    },
    packs: verdicts,
    findings,
  };
}

/** Frame preference → requirement. GPU evidence does not exist, so pack satisfaction stays Unknown. */
export function solveFrame({ chosen, packs, display = null }) {
  const steady = (chosen.jitter ?? 0) < 0.2 && !(chosen.spikeMs > 0) && !(chosen.pacing > 0);
  return {
    requirement: {
      statement: `프레임 간격 약 ${(1000 / chosen.targetFps).toFixed(1)} ms (${chosen.targetFps} fps 수준)${steady ? ", 간격이 고르게 유지" : ", 간격 불규칙도 허용"}, 추가 입력 지연 ${chosen.latencyMs} ms 이하를 선호`,
      condition: chosen,
      class: "Illustrative",
      scope: `체험한 조건(예시)에 대한 선호입니다${display ? ` · 체험한 화면 약 ${Math.round(display.hz)} Hz` : ""}. 특정 게임·그래픽카드의 성능이 아닙니다.`,
    },
    findings: [],
    packs: packs.map((p) => ({ packId: p.id, tier: p.tier, verdict: "unknown", class: "Unknown", reason: "GPU 처리 성능 근거 없음" })),
  };
}
