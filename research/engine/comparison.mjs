// Comparison Engine: run the SAME job definition and condition on several packs, then compare.
import { fingerprint, EXPERIENCE_ENGINE_VERSION } from "../../engine/core.mjs";
import { evaluateRender } from "./performance-model.mjs";
import { validateCondition, jobDefinition } from "./workload.mjs";

export function synchronizedRun({ packs, condition, registry, workload = "render-tile-32", sessions = {} }) {
  if (!packs?.length) throw Error("select at least one pack");
  const cond = validateCondition(workload, condition);
  const job = jobDefinition(workload, cond);
  const jobFingerprint = fingerprint(job);
  const lanes = packs.map((pack) => ({ pack, result: evaluateRender(pack, cond, registry, workload, { session: pack.anchor ? sessions[pack.anchor.device] : undefined }) }));
  for (const l of lanes)
    if (l.result.jobFingerprint !== jobFingerprint) throw Error("lanes are not running the same job"); // invariant
  const known = lanes.map((l) => l.result.completion.value).filter((v) => v !== null);
  const fastest = known.length ? Math.min(...known) : null;
  const rows = lanes.map(({ pack, result: r }) => ({
    packId: pack.id,
    tier: pack.tier,
    headline: pack.headline,
    completion: r.completion,
    relativeToFastest: r.completion.value !== null && fastest ? r.completion.value / fastest : null,
    measured: r.measured,
    otherSessions: r.otherSessions,
    model: r.model,
    modelError: r.modelError,
    timelineMode: r.timeline.mode,
  }));
  return {
    engine: EXPERIENCE_ENGINE_VERSION,
    workload,
    condition: cond,
    job,
    jobFingerprint,
    lanes,
    rows,
    runFingerprint: fingerprint({ job, packs: packs.map((p) => p.id), rows: rows.map((r) => [r.packId, r.completion.value, r.completion.class]) }),
  };
}

/** Two runs are comparable only when they executed the same job definition. */
export function comparable(a, b) {
  if (a.jobFingerprint !== b.jobFingerprint) return { comparable: false, reason: "서로 다른 작업 조건은 비교하지 않습니다." };
  return { comparable: true };
}

/** Frame lanes are comparable when they consumed the same input log over the same span. */
export function compareFrameLanes(lanes) {
  const logs = new Set(lanes.map((l) => l.inputFingerprint));
  return {
    synchronized: logs.size === 1,
    rows: lanes.map((l) => ({
      id: l.id,
      condition: l.condition,
      representable: l.representability,
      presented: l.stats,
    })),
  };
}

// ------------------------------------------------------------------ before / after comparability

const STRONG = new Set(["Measured", "Modeled"]);

/**
 * Judge whether a "before" and "after" lane result may be read as a real performance change.
 * side = { simulation, engine, jobFingerprint, packId, completion: evidenced, session?, recordIds? }
 * verdicts:
 *   not-comparable           different simulation, job definition or engine version
 *   unknown                  either side has no evidenced value
 *   illustrative-only        at least one side is Illustrative → the difference is a demo setting, not a real change
 *   comparable-with-caveats  both evidenced but from different devices/sessions/evidence classes
 *   comparable               both Measured/Modeled from the same device and session
 */
export function judgeChange(before, after) {
  const reasons = [];
  if (!before || !after) return { verdict: "not-comparable", reasons: ["비교할 이전 실행이 없습니다."], delta: null };
  if (before.simulation !== after.simulation) return { verdict: "not-comparable", reasons: ["서로 다른 시뮬레이션입니다."], delta: null };
  if (before.engine !== after.engine) return { verdict: "not-comparable", reasons: [`엔진 버전이 다릅니다 (${before.engine} → ${after.engine}).`], delta: null };
  if (before.jobFingerprint !== after.jobFingerprint) return { verdict: "not-comparable", reasons: ["작업 조건이 달라 같은 작업의 비교가 아닙니다."], delta: null };
  const a = before.completion,
    b = after.completion;
  if (a?.value === null || a?.value === undefined || b?.value === null || b?.value === undefined)
    return { verdict: "unknown", reasons: ["한쪽 값이 미확인이라 변화를 판단할 수 없습니다."], delta: null };
  const delta = (b.value - a.value) / a.value;
  if (a.class === "Illustrative" || b.class === "Illustrative")
    return { verdict: "illustrative-only", reasons: ["예시 값이 포함되어 있어 실제 성능 변화로 해석할 수 없습니다."], delta };
  if (!STRONG.has(a.class) || !STRONG.has(b.class)) return { verdict: "unknown", reasons: ["근거 등급이 부족합니다."], delta: null };
  if (a.class !== b.class) reasons.push(`근거 등급이 다릅니다 (${a.class} → ${b.class}).`);
  if ((a.device ?? null) !== (b.device ?? null)) reasons.push("서로 다른 기준 기기의 측정입니다. 기기 차이 외의 요인(측정 시점·OS)도 섞여 있습니다.");
  else if ((a.session ?? null) !== (b.session ?? null)) reasons.push("같은 기기의 서로 다른 측정 세션입니다.");
  const diff = observedRange(a, b);
  if (!diff) reasons.push("측정 범위가 겹쳐 차이가 확인되지 않습니다.");
  return { verdict: reasons.length ? "comparable-with-caveats" : "comparable", reasons, delta, rangeSeparated: diff };
}

function observedRange(a, b) {
  if (!a.range || !b.range) return true; // model values carry no range
  return a.range[1] < b.range[0] || b.range[1] < a.range[0];
}
