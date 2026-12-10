// Specification Intelligence: turns satisfaction criteria chosen during an experience into requirements,
// keeping three layers strictly apart.
//
//   Performance Target                  what the user wants (completion time, frame pacing, latency) under a task condition.
//                                       A user choice. Never evidence, never hardware.
//   Validated Performance Profile       task performance of a profile that was measured (Measured) or produced by a model
//                                       whose registered validation passed (Modeled). Illustrative/Unknown never validate.
//   Hardware Specification Requirement  a hardware statement that validated evidence can actually support.
//                                       General requirements only inside an APPROVED support scope (data/support-scopes.json,
//                                       none approved today). Otherwise only device-scoped observations of the reference
//                                       devices, explicitly not a minimum spec for other computers.
//
// Never: derive a market-wide minimum from two measured devices; infer performance from core count, RAM or VRAM;
// invent prices; turn an Illustrative or Unknown value into a verdict.
import { fingerprint } from "../../engine/core.mjs";
import { evaluateRender } from "./performance-model.mjs";
import { WORKLOADS, validateCondition } from "./workload.mjs";
import { evaluateDev, validateDevCondition, DEV_WORKLOAD, observedDifference } from "./dev-engine.mjs";
import { observedAdvantages, conditionText } from "./insights.mjs";
import { evaluateBlender, validateBlenderCondition, BLENDER_WORKLOAD, BLENDER_WORKLOAD_ID } from "./blender-engine.mjs";

export const SPEC_INTEL_VERSION = "simbly-specintel-0.1.0";

// ------------------------------------------------------------------ workloads the layer understands

/**
 * Per simulation: how to evaluate a pack, which condition validator applies, and what the task demands.
 * `demand` is a design fact of the task (cited), used to name the trait a pack shows in that task when — and only
 * when — a Measured advantage exists. It is not a statement about any hardware.
 */
const TASKS = {
  "render-job": {
    workload: "render-tile-32",
    label: "타일 렌더 작업",
    program: "Simbly 자체 제작 CPU 타일 렌더 (Blender 아님)",
    metric: "completion-seconds",
    validate: (c) => validateCondition("render-tile-32", c),
    evaluate: (pack, c, registry) => evaluateRender(pack, c, registry).completion,
    demand: { trait: "parallel", basis: "32개 타일을 여러 작업 스레드가 동시에 계산하는 작업 (작업 정의 research/engine/workload.mjs)" },
    unverified: ["gpu", "memory", "storage", "cpuModel", "price"],
  },
  "dev-build": {
    workload: "dev-tsc",
    label: "TypeScript 빌드",
    program: "TypeScript 컴파일러 tsc (실제 프로그램)",
    metric: "completion-seconds",
    validate: (c) => validateDevCondition(c),
    evaluate: (pack, c, registry) => evaluateDev(pack, c, registry).completion,
    demand: { trait: "cpu-speed", basis: "tsc는 한 프로세스의 단일 스레드에서 컴파일한다 (TypeScript 5.9 동작)" },
    unverified: ["gpu", "memory", "storage", "cpuModel", "price"],
  },
  // Real Blender (Cycles CPU) on a self-made scene. Pending: no measurement exists, so every value is Unknown.
  "blender-render": {
    workload: BLENDER_WORKLOAD_ID,
    label: "Blender 렌더 (Cycles CPU)",
    program: BLENDER_WORKLOAD.program,
    metric: "completion-seconds",
    validate: (c) => validateBlenderCondition(c),
    evaluate: (pack, c, registry) => evaluateBlender(pack, c, registry).completion,
    demand: { trait: "parallel", basis: "Cycles CPU 렌더는 여러 스레드가 이미지 영역을 나눠 계산한다" },
    unverified: ["gpu", "memory", "storage", "cpuModel", "price"],
  },
  "frame-experience": {
    workload: null,
    label: "프레임 체험",
    program: "Simbly 자체 3D 장면 (실제 게임 아님)",
    metric: "frame",
    validate: (c) => c,
    evaluate: () => ({ value: null, class: "Unknown", evidence: [], reason: "그래픽 처리 성능(GPU)을 측정한 근거가 없습니다." }),
    demand: { trait: "graphics", basis: "화면 그리기는 그래픽 처리 능력에 좌우된다" },
    unverified: ["gpu", "memory", "storage", "cpuModel", "display", "price"],
  },
};

/** Later simulations (e.g. Blender) register here once their engine exists. */
export function registerTask(simulation, spec) {
  for (const k of ["label", "metric", "validate", "evaluate", "unverified"]) if (!spec[k]) throw Error(`registerTask ${simulation}: ${k} required`);
  TASKS[simulation] = spec;
}
export const taskInfo = (simulation) => TASKS[simulation] ?? null;

const SPEC_ITEMS = {
  gpu: { item: "그래픽 성능 (GPU)", reason: "그래픽 처리 성능을 측정한 근거가 없습니다." },
  memory: { item: "메모리 용량", reason: "메모리 용량을 바꿔 측정한 기록이 없습니다. 측정한 작업은 용량에 좌우되지 않도록 설계되었습니다." },
  storage: { item: "저장장치 속도·용량", reason: "저장장치 성능을 측정하지 않았습니다." },
  cpuModel: { item: "특정 CPU 모델명·제품", reason: "기준 기기 2대의 결과를 다른 CPU로 옮기는 검증이 실패했습니다 (2.0 G5)." },
  display: { item: "모니터 주사율·표시 지연", reason: "실제 디스플레이를 측정하지 않았습니다 (헤드리스 브라우저 타이밍만)." },
  price: { item: "가격·가격 대비 성능", reason: "가격 데이터를 다루지 않습니다. 비용 절감액도 계산하지 않습니다." },
};

// ------------------------------------------------------------------ layer 1: Performance Target

/**
 * input = { simulation, maxSeconds, condition }               for completion-time tasks
 *       = { simulation, frame: { targetFps, steady, latencyMs, conditionId } }   for the frame experience
 * Returns a target or { outOfScope: true, reason } when the condition is not one the task supports.
 */
export function performanceTarget(input) {
  const task = TASKS[input?.simulation];
  if (!task) return { layer: "performance-target", outOfScope: true, simulation: input?.simulation ?? null, reason: "지원하지 않는 작업입니다." };
  if (task.metric === "completion-seconds") {
    if (!(input.maxSeconds > 0)) throw Error("maxSeconds must be positive");
    let condition;
    try {
      condition = task.validate(input.condition ?? {});
    } catch (e) {
      return { layer: "performance-target", outOfScope: true, simulation: input.simulation, condition: input.condition ?? null, reason: `측정 범위 밖의 조건입니다 (${e.message}).` };
    }
    const t = { layer: "performance-target", source: "user-choice", simulation: input.simulation, workload: task.workload, metric: task.metric, limit: input.maxSeconds, unit: "s", condition };
    return { ...t, id: `target-${fingerprint(t).slice(0, 10)}`, statement: `${task.label} · ${conditionText(input.simulation, condition)} · ${input.maxSeconds.toFixed(2)}초 이내 완료` };
  }
  const f = input.frame ?? {};
  if (!(f.targetFps > 0)) throw Error("frame.targetFps must be positive");
  const t = { layer: "performance-target", source: "user-choice", simulation: input.simulation, workload: null, metric: "frame", limit: { frameIntervalMs: 1000 / f.targetFps, steady: Boolean(f.steady), addedLatencyMs: f.latencyMs ?? null }, unit: "ms", condition: { conditionId: f.conditionId ?? null } };
  return {
    ...t,
    id: `target-${fingerprint(t).slice(0, 10)}`,
    statement: `프레임 간격 약 ${(1000 / f.targetFps).toFixed(1)} ms (${f.targetFps} fps 수준)${f.steady ? " · 간격이 고르게" : ""}${f.latencyMs !== undefined && f.latencyMs !== null ? ` · 추가 입력 지연 ${f.latencyMs} ms 이하` : ""}`,
  };
}

/** Convert criteria saved by Compare (solver output) into targets. Latest per (simulation, condition). */
export function targetsFromSpecs(specs) {
  const latest = new Map();
  for (const s of specs ?? []) {
    const r = s.result?.requirement;
    if (!r) continue;
    let t;
    if (s.simulation === "frame-experience") {
      const c = r.condition ?? {};
      const steady = (c.jitter ?? 0) < 0.2 && !(c.spikeMs > 0) && !(c.pacing > 0);
      t = performanceTarget({ simulation: s.simulation, frame: { targetFps: c.targetFps, steady, latencyMs: c.latencyMs, conditionId: c.id ?? null } });
    } else if (r.maxSeconds) t = performanceTarget({ simulation: s.simulation, maxSeconds: r.maxSeconds, condition: r.condition });
    if (!t) continue;
    latest.set(`${s.simulation}|${JSON.stringify(t.condition ?? {})}`, { ...t, savedAt: s.createdAt ?? null, specId: s.id ?? null });
  }
  return [...latest.values()];
}

// ------------------------------------------------------------------ layer 2: Validated Performance Profile

const VALIDATED = new Set(["Measured", "Modeled"]);

/** Task performance of one pack for a target, with its evidence class. Only Measured/Modeled count as validated. */
export function performanceProfile(target, pack, registry) {
  const task = TASKS[target.simulation];
  const base = { layer: "performance-profile", packId: pack.id, tier: pack.tier, headline: pack.headline, kind: pack.anchor ? "reference" : "virtual", device: pack.anchor?.device ?? null };
  if (target.outOfScope) return { ...base, value: null, class: "Unknown", evidence: [], validated: false, reason: target.reason };
  const c = task.evaluate(pack, target.condition, registry);
  return {
    ...base,
    value: c.value,
    range: c.range ?? null,
    n: c.n ?? null,
    cv: c.cv ?? null,
    errorBand: c.errorBand ?? null,
    class: c.class,
    evidence: c.evidence ?? [],
    session: c.session ?? null,
    quality: c.quality ?? null,
    validated: VALIDATED.has(c.class) && c.value !== null,
    reason: c.reason ?? null,
  };
}

/**
 * Verdict of one profile against one target. Uncertainty is explicit:
 *   meets          every repetition within the limit (Measured: max <= limit; Modeled: value·(1+max held-out error) <= limit)
 *   does-not-meet  no repetition within the limit (Measured: min > limit; Modeled: value·(1−max error) > limit)
 *   uncertain      the limit falls inside the measured range / model error band
 *   illustrative   an example value — shown, never judged
 *   unknown        no validated value
 *   not-comparable the target itself is outside the task's measured conditions
 */
export function judgeTarget(target, profile) {
  if (target.outOfScope) return { verdict: "not-comparable", reason: target.reason };
  if (target.metric !== "completion-seconds") return { verdict: "unknown", reason: profile.reason ?? "이 목표를 판정할 성능 근거가 없습니다." };
  if (profile.class === "Illustrative") return { verdict: "illustrative", reason: "예시 구성의 값이라 목표 충족을 판정하지 않습니다.", value: profile.value };
  if (!profile.validated) return { verdict: "unknown", reason: profile.reason ?? "검증된 값이 없습니다." };
  const L = target.limit;
  let lo, hi;
  if (profile.class === "Measured") [lo, hi] = profile.range ?? [profile.value, profile.value];
  else {
    const e = profile.errorBand?.heldOutMaxApe;
    if (!(e >= 0)) return { verdict: "unknown", reason: "모델 오차 범위가 없어 판정하지 않습니다." };
    [lo, hi] = [profile.value * (1 - e), profile.value * (1 + e)];
  }
  const margin = (L - profile.value) / L;
  if (hi <= L) return { verdict: "meets", margin, worst: hi, basis: profile.class === "Measured" ? "모든 반복이 목표 이내" : "모델 오차 범위 전체가 목표 이내" };
  if (lo > L) return { verdict: "does-not-meet", margin, best: lo, basis: profile.class === "Measured" ? "가장 빠른 반복도 목표 초과" : "모델 오차 범위 전체가 목표 초과" };
  return { verdict: "uncertain", margin, range: [lo, hi], basis: profile.class === "Measured" ? "목표가 측정 범위(최소–최대) 안에 있음" : "목표가 모델 오차 범위 안에 있음" };
}

// ------------------------------------------------------------------ exploration over several targets

const OVERALL_ORDER = ["meets-all", "uncertain", "insufficient-evidence", "fails"];

function overallOf(cells) {
  if (cells.some((c) => c.verdict === "does-not-meet")) return "fails";
  if (cells.some((c) => ["unknown", "illustrative", "not-comparable"].includes(c.verdict))) return "insufficient-evidence";
  if (cells.some((c) => c.verdict === "uncertain")) return "uncertain";
  return "meets-all";
}

/** Differences that the measurements support (range-separated only); absolute and relative. */
export function profileDifference(a, b) {
  if (!a.validated || !b.validated) return { comparable: false, reason: "한쪽에 검증된 값이 없어 비교하지 않습니다." };
  const caveats = [];
  if (a.class !== b.class) caveats.push(`근거 등급이 다릅니다 (${a.class} / ${b.class}).`);
  if (a.device !== b.device) caveats.push("서로 다른 기준 기기의 측정입니다 (기기·측정 시점·OS 차이가 함께 섞여 있음).");
  else if (a.session !== b.session) caveats.push("같은 기기의 다른 측정 세션입니다.");
  const absolute = b.value - a.value;
  const relative = absolute / a.value;
  if (a.class === "Measured" && b.class === "Measured") {
    const d = observedDifference({ value: a.value, range: a.range }, { value: b.value, range: b.range });
    return { comparable: true, observed: d.observed, faster: d.observed ? (d.faster === "a" ? a.packId : b.packId) : null, absoluteSeconds: absolute, relative, ratio: d.observed ? d.ratio : null, caveats, reason: d.observed ? null : d.reason };
  }
  // Modeled on either side: separated only if error bands do not overlap.
  const band = (p) => (p.class === "Measured" ? p.range : [p.value * (1 - (p.errorBand?.heldOutMaxApe ?? Infinity)), p.value * (1 + (p.errorBand?.heldOutMaxApe ?? Infinity))]);
  const [ra, rb] = [band(a), band(b)];
  const sep = ra[1] < rb[0] || rb[1] < ra[0];
  return { comparable: true, observed: sep, faster: sep ? (a.value < b.value ? a.packId : b.packId) : null, absoluteSeconds: absolute, relative, ratio: sep ? Math.max(a.value, b.value) / Math.min(a.value, b.value) : null, caveats, reason: sep ? null : "오차 범위가 겹쳐 차이를 확인할 수 없습니다." };
}

/**
 * Explore profiles against one or more targets.
 * Returns the matrix (pack × target), candidates meeting every target with validated evidence, trade-offs between
 * packs (one observed faster on one target, the other on another), gaps, layer-3 statements and the recommendation state.
 */
export function exploreSpecs({ targets, packs, registry, scopes = null }) {
  const ts = targets ?? [];
  const matrix = packs.map((p) => {
    const cells = ts.map((t) => {
      const prof = performanceProfile(t, p, registry);
      return { targetId: t.id, profile: prof, ...judgeTarget(t, prof) };
    });
    return { packId: p.id, tier: p.tier, headline: p.headline, kind: p.anchor ? "reference" : "virtual", device: p.anchor?.device ?? null, cells, overall: ts.length ? overallOf(cells) : "insufficient-evidence" };
  });
  matrix.sort((a, b) => OVERALL_ORDER.indexOf(a.overall) - OVERALL_ORDER.indexOf(b.overall));
  const candidates = matrix.filter((m) => m.overall === "meets-all").map((m) => m.packId);

  const tradeoffs = [];
  for (let i = 0; i < matrix.length; i++)
    for (let j = i + 1; j < matrix.length; j++) {
      const A = matrix[i],
        B = matrix[j];
      const wins = { [A.packId]: [], [B.packId]: [] };
      ts.forEach((t, k) => {
        const d = profileDifference(A.cells[k].profile, B.cells[k].profile);
        if (d.comparable && d.observed) wins[d.faster].push({ targetId: t.id, ratio: d.ratio, caveats: d.caveats });
      });
      if (wins[A.packId].length && wins[B.packId].length) tradeoffs.push({ a: A.packId, b: B.packId, aBetterOn: wins[A.packId], bBetterOn: wins[B.packId] });
    }

  const gaps = ts.map((t, k) => {
    const cells = matrix.map((m) => m.cells[k]);
    if (t.outOfScope) return { targetId: t.id, kind: "not-comparable", text: t.reason };
    if (cells.some((c) => c.verdict === "meets")) return null;
    if (cells.some((c) => c.verdict === "uncertain")) return { targetId: t.id, kind: "uncertain", text: "목표가 측정 범위 안에 걸쳐 있어 충족 여부가 불확실합니다. 측정 범위 전체가 목표 이내인 구성이 없습니다." };
    if (cells.some((c) => c.verdict === "does-not-meet")) return { targetId: t.id, kind: "not-met", text: "측정된 어떤 구성도 이 목표를 충족하지 못했습니다. 측정 범위 밖의 사양이 필요할 수 있으나 근거가 없어 제시하지 않습니다." };
    return { targetId: t.id, kind: "no-evidence", text: "이 목표를 판정할 검증된 성능 근거가 없습니다. 성능 목표만 제공합니다." };
  }).filter(Boolean);

  const hardware = hardwareRequirements({ targets: ts, matrix, packs, registry, scopes });
  return { engine: SPEC_INTEL_VERSION, targets: ts, matrix, candidates, tradeoffs, gaps, hardware, recommendation: limitedRecommendation({ targets: ts, matrix, scopes, registry }) };
}

// ------------------------------------------------------------------ layer 3: Hardware Specification Requirement

function deviceFacts(registry, device) {
  const topo = registry.list((r) => r.kind === "device-fact" && r.device === device && r.value && typeof r.value === "object")[0];
  const meta = registry.doc.devices?.[device];
  return { device, label: meta?.label ?? device, identity: meta?.identity ?? null, plain: meta?.plain ?? null, topology: topo?.value ?? null, evidence: topo ? [topo.id] : [] };
}

/**
 * Hardware statements from validated evidence.
 *   requirements            purchase-grade requirements — only from an approved support scope (none today)
 *   referenceObservations   "reference device R1 (facts…) met / did not meet this target" — device-scoped, Measured
 *   sameDeviceContrasts     two profiles of ONE device, one met and one did not: what differed on that device
 *   unverified              spec items no evidence speaks to, per target
 */
export function hardwareRequirements({ targets, matrix, packs, registry, scopes = null }) {
  const byId = new Map(packs.map((p) => [p.id, p]));
  const referenceObservations = [];
  const sameDeviceContrasts = [];
  targets.forEach((t, k) => {
    const measured = matrix.map((m) => ({ m, c: m.cells[k] })).filter(({ c }) => c.profile.class === "Measured" && ["meets", "does-not-meet", "uncertain"].includes(c.verdict));
    for (const { m, c } of measured) {
      const f = deviceFacts(registry, m.device);
      const word = { meets: "충족", "does-not-meet": "미충족", uncertain: "불확실 (목표가 측정 범위 안)" }[c.verdict];
      const profile = byId.get(m.packId)?.profiles?.[t.workload] ?? null;
      referenceObservations.push({
        targetId: t.id,
        packId: m.packId,
        device: m.device,
        profile,
        verdict: c.verdict,
        facts: f,
        class: "Measured",
        evidence: [...c.profile.evidence, ...f.evidence],
        text: `${f.label} (${f.plain ?? f.identity ?? ""})${profile && profile !== "default" ? ` · 제한 실행 프로파일 ${profile}` : ""}: 목표 ${word}`,
        scopeNote: "이 기준 기기 한 대에서의 관찰입니다. 다른 컴퓨터의 최소 사양이나 권장 사양이 아닙니다.",
      });
    }
    for (const a of measured)
      for (const b of measured) {
        if (a === b || a.m.device !== b.m.device || a.c.verdict !== "meets" || b.c.verdict !== "does-not-meet") continue;
        const pa = byId.get(a.m.packId),
          pb = byId.get(b.m.packId);
        sameDeviceContrasts.push({
          targetId: t.id,
          device: a.m.device,
          met: a.m.packId,
          notMet: b.m.packId,
          class: "Measured",
          evidence: [...a.c.profile.evidence, ...b.c.profile.evidence],
          text: `같은 기기 ${a.m.device}에서 ${pa.tier}(${pa.headline})은 충족, ${pb.tier}(${pb.headline})은 미충족. 이 기기·이 작업에서는 실행 조건(${pa.anchor?.relation ?? ""} / ${pb.anchor?.relation ?? ""})의 차이가 결과를 갈랐습니다.`,
          scopeNote: "같은 기기 안의 대조입니다. 다른 제품의 코어 수·종류 요구조건으로 일반화하지 않습니다.",
        });
      }
  });
  const unverified = [];
  const seen = new Set();
  for (const t of targets)
    for (const key of TASKS[t.simulation]?.unverified ?? Object.keys(SPEC_ITEMS))
      if (!seen.has(key)) {
        seen.add(key);
        unverified.push({ key, ...SPEC_ITEMS[key], class: "Unknown" });
      }
  const approved = approvedScopes(scopes, registry);
  const requirements = []; // purchase-grade requirements exist only inside approved scopes
  for (const s of approved)
    targets.forEach((t, k) => {
      if (!scopeCovers(s, t)) return;
      const meets = matrix.filter((m) => m.cells[k].verdict === "meets" && m.cells[k].profile.class !== "Illustrative");
      if (meets.length) requirements.push({ scopeId: s.id, targetId: t.id, statement: s.requirementStatement, class: "Measured", evidence: [...s.evidence, ...meets.flatMap((m) => m.cells[k].profile.evidence)] });
    });
  const status = requirements.length ? "approved-scope" : referenceObservations.length ? "reference-observations-only" : "performance-target-only";
  return {
    status,
    statusText: {
      "approved-scope": "승인된 지원 범위 안에서만 하드웨어 요구조건을 제시합니다.",
      "reference-observations-only": "실제 하드웨어 요구조건으로 연결할 근거가 없습니다. 기준 기기에서의 관찰만 제공합니다.",
      "performance-target-only": "실제 하드웨어와 연결할 근거가 없어 성능 목표만 제공합니다.",
    }[status],
    requirements,
    referenceObservations,
    sameDeviceContrasts,
    unverified,
  };
}

// ------------------------------------------------------------------ support scopes (approval structure)

/**
 * A support scope authorises limited hardware recommendations for ONE workload family and condition range.
 * Approval requires, all at once: status "approved", an approver and date, a cited transfer validation that passed
 * (registry record kind "transfer-validation", class Measured, result "pass"), at least 3 measured devices,
 * and an explicit list of conditions. Anything else is ignored (and reported by validateScopes).
 */
export function validateScopes(doc, registry) {
  const errs = [];
  if (!doc) return errs;
  if (doc.schema !== "simbly-support-scopes-1") errs.push("schema");
  for (const s of doc.scopes ?? []) {
    if (s.status !== "approved") continue;
    if (!s.approvedBy || !s.approvedAt) errs.push(`${s.id}: approval record missing`);
    const tv = (s.evidence ?? []).map((id) => registry.get(id)).filter((r) => r?.kind === "transfer-validation" && r.class === "Measured" && r.result === "pass");
    if (!tv.length) errs.push(`${s.id}: no passed transfer validation`);
    if (!((s.devices ?? []).length >= 3)) errs.push(`${s.id}: at least 3 measured devices required`);
    if (!s.workload || !Array.isArray(s.conditions) || !s.conditions.length) errs.push(`${s.id}: workload and conditions required`);
    if (!s.requirementStatement) errs.push(`${s.id}: requirementStatement required`);
  }
  return errs;
}

export function approvedScopes(doc, registry) {
  if (!doc) return [];
  return (doc.scopes ?? []).filter((s) => s.status === "approved" && validateScopes({ schema: doc.schema, scopes: [s] }, registry).length === 0);
}

const scopeCovers = (s, t) => s.workload === t.workload && s.conditions.some((c) => JSON.stringify(c) === JSON.stringify(t.condition));

/**
 * Limited recommendation: only for targets covered by an approved scope; every other target stays
 * requirement-only. With no approved scope (today) it returns mode "requirement-only" and purchaseRecommendation null.
 */
export function limitedRecommendation({ targets, matrix, scopes, registry }) {
  const approved = approvedScopes(scopes, registry);
  const covered = (targets ?? []).filter((t) => approved.some((s) => scopeCovers(s, t)));
  const reasons = [];
  if (!approved.length) reasons.push("승인된 지원 범위가 없습니다 (data/support-scopes.json). 실제 하드웨어 추천은 지원 범위 승인 후에만 가능합니다.");
  reasons.push("사양팩은 가상 프로파일이며 실제 구매용으로 검증되지 않았습니다 (purchaseValidated=false).");
  reasons.push("기준 기기 측정을 다른 하드웨어로 옮기는 검증(2.0 G5)이 실패했습니다.");
  if (!covered.length) return { mode: "requirement-only", purchaseRecommendation: null, coveredTargets: [], reasons };
  return {
    mode: "limited",
    purchaseRecommendation: {
      scopes: approved.map((s) => s.id),
      targets: covered.map((t) => t.id),
      note: "승인된 지원 범위 안의 목표에만 해당합니다. 나머지 목표는 성능 목표로만 남습니다.",
    },
    coveredTargets: covered.map((t) => t.id),
    uncoveredTargets: targets.filter((t) => !covered.includes(t)).map((t) => t.id),
    reasons: reasons.slice(1),
    matrixSize: matrix?.length ?? 0,
  };
}

// ------------------------------------------------------------------ spec-pack traits per task

export const TRAITS = {
  "cpu-speed": { label: "CPU 처리 능력 중심", plain: "한 번에 하나씩 처리하는 작업을 빨리 끝내는 쪽" },
  parallel: { label: "병렬 작업 중심", plain: "여러 일을 동시에 처리할 때 버티는 쪽" },
  memory: { label: "메모리 용량 중심", plain: "큰 데이터를 한꺼번에 올려 두는 쪽" },
  graphics: { label: "그래픽 처리 중심", plain: "화면을 그리는 계산이 많은 쪽" },
  balanced: { label: "균형형", plain: "어느 한쪽에 치우치지 않은 쪽" },
};

/**
 * Trait of each pack for one task, decided by evidence, not by its name or tier:
 *   Measured trait      the pack has a Measured, range-separated advantage in this task → the task's demand trait
 *   measured-no-trait   measured, but no confirmed difference against another measured pack → "특성 미확인"
 *   Illustrative trait  an unanchored example pack's declared example trait (data/pack-traits.json), labeled as example
 *   Unknown             no record for this task
 * plus the trait types this task cannot show at all (unsupported) with reasons.
 */
export function packTraits({ simulation, packs, registry, traitDoc }) {
  const task = TASKS[simulation];
  if (!task) throw Error(`unknown simulation ${simulation}`);
  const adv = simulation === "render-job" || simulation === "dev-build" ? observedAdvantages(packs, registry) : new Map();
  const declared = new Map((traitDoc?.examples ?? []).map((e) => [e.packId, e]));
  const rows = packs
    .filter((p) => !p.onlyFor || p.onlyFor.includes(simulation))
    .map((p) => {
      const mine = (adv.get(p.id) ?? []).filter((a) => a.simulation === simulation);
      const classes = task.metric === "completion-seconds" ? new Set(taskConditions(simulation).map((c) => task.evaluate(p, c, registry).class)) : new Set();
      const anyMeasured = classes.has("Measured");
      if (mine.length) {
        const tierOf = new Map(packs.map((x) => [x.id, x.tier]));
        const vs = [...new Set(mine.map((m) => m.vs))];
        const onlySameDevice = vs.every((id) => packs.find((x) => x.id === id)?.anchor?.device === p.anchor?.device);
        const caveats = [...new Set(mine.map((m) => m.caveat))];
        if (onlySameDevice) caveats.push(`같은 기기 ${p.anchor?.device}를 다른 실행 조건으로 돌린 결과와의 비교일 뿐, 다른 컴퓨터와 비교한 특성이 아닙니다`);
        return { packId: p.id, tier: p.tier, trait: task.demand.trait, label: TRAITS[task.demand.trait].label, class: "Measured", basis: mine, sameDeviceOnly: onlySameDevice, why: `${task.demand.basis}에서 ${vs.map((id) => tierOf.get(id) ?? id).join(", ")}보다 측정 범위가 겹치지 않게 빨랐습니다 (${mine.length}개 조건).`, caveats };
      }
      if (anyMeasured) return { packId: p.id, tier: p.tier, trait: null, label: "특성 미확인", class: "Measured", basis: [], why: "실측 기록은 있지만 다른 실측 구성과 확인된 차이가 없습니다. 이름(등급)만으로 우위를 주장하지 않습니다." };
      if (!p.anchor && declared.has(p.id) && classes.has("Illustrative")) {
        const d = declared.get(p.id);
        if (!TRAITS[d.trait]) throw Error(`pack-traits: unknown trait ${d.trait}`);
        return { packId: p.id, tier: p.tier, trait: d.trait, label: `${TRAITS[d.trait].label} (가상 예시)`, class: "Illustrative", basis: [], why: d.why };
      }
      return { packId: p.id, tier: p.tier, trait: null, label: "미확인", class: "Unknown", basis: [], why: p.anchor ? "이 작업으로 측정한 기록이 없습니다." : "이 작업에는 예시 값도 없어 특성을 표시하지 않습니다." };
    });
  const unsupported = (traitDoc?.unsupported ?? []).filter((u) => !u.simulations || u.simulations.includes(simulation));
  return { simulation, demand: task.demand, rows, unsupported };
}

function taskConditions(simulation) {
  if (simulation === "render-job") {
    const w = WORKLOADS["render-tile-32"].conditions;
    return w.workers.values.flatMap((workers) => w.background.values.map((background) => ({ workers, background })));
  }
  if (simulation === "dev-build") return DEV_WORKLOAD.conditions.scenario.values.flatMap((scenario) => DEV_WORKLOAD.conditions.background.values.map((background) => ({ scenario, background })));
  if (simulation === "blender-render") return BLENDER_WORKLOAD.conditions.preset.values.flatMap((preset) => BLENDER_WORKLOAD.conditions.background.values.map((background) => ({ preset, background })));
  return [];
}

/** Strengths / weaknesses of each pack in one task, from Measured advantages only (both directions). */
export function strengthsAndWeaknesses({ simulation, packs, registry }) {
  const adv = observedAdvantages(packs, registry);
  const tier = new Map(packs.map((p) => [p.id, p.tier]));
  const out = new Map(packs.map((p) => [p.id, { strengths: [], weaknesses: [] }]));
  for (const [winner, list] of adv)
    for (const a of list) {
      if (a.simulation !== simulation) continue;
      out.get(winner).strengths.push(a);
      out.get(a.vs)?.weaknesses.push({ ...a, vs: winner, vsTier: tier.get(winner) });
    }
  return out;
}

// ------------------------------------------------------------------ Phase 5: goal-based pack picks

/**
 * Which packs to compare FIRST for a user's own goal on one task (Phase 5 §7).
 * Driven by the selected task and the user's target, never by evidence grade alone:
 *   - a Measured pack that misses the goal is shown as missing it (high evidence ≠ good performance);
 *   - example (Illustrative) and Unknown packs are never picked as meeting a goal;
 *   - among packs that meet the goal, the one closest to the goal comes first ("enough", not "most");
 *   - the closest pack that misses (or is uncertain) is added as a contrast to experience.
 * Without a goal, nothing is judged: mode "no-goal" and the measured reference devices are offered to experience.
 * Returns { mode, target, picks:[{packId, verdict, role, reason}], notJudged:[{packId, reason}], note }.
 */
export function goalBasedPicks({ simulation, condition, maxSeconds = null, packs, registry, max = 3 }) {
  const task = TASKS[simulation];
  if (!task || task.metric !== "completion-seconds") return { mode: "not-supported", target: null, picks: [], notJudged: [], note: "이 체험은 목표 시간 판정을 하지 않습니다." };
  if (!(maxSeconds > 0)) {
    const measured = packs.filter((p) => performanceProfile({ simulation, condition, outOfScope: false }, p, registry).class === "Measured");
    return {
      mode: "no-goal",
      target: null,
      picks: measured.slice(0, max).map((p) => ({ packId: p.id, verdict: null, role: "measured-reference", reason: "실측 기록이 있어 직접 체험해 볼 수 있습니다 (목표 충족 판정 아님)." })),
      notJudged: [],
      note: "목표 시간을 정하면 그 목표를 기준으로 비교할 구성을 고릅니다.",
    };
  }
  const target = performanceTarget({ simulation, maxSeconds, condition });
  if (target.outOfScope) return { mode: "out-of-scope", target, picks: [], notJudged: [], note: target.reason };
  const rows = packs.map((p) => {
    const prof = performanceProfile(target, p, registry);
    return { pack: p, prof, j: judgeTarget(target, prof) };
  });
  const by = (v) => rows.filter((r) => r.j.verdict === v);
  const closest = (list) => [...list].sort((a, b) => Math.abs(a.prof.value - maxSeconds) - Math.abs(b.prof.value - maxSeconds));
  const meets = closest(by("meets"));
  const uncertain = closest(by("uncertain"));
  const misses = closest(by("does-not-meet"));
  const picks = [];
  const add = (r, role, reason) => r && picks.length < max && !picks.some((x) => x.packId === r.pack.id) && picks.push({ packId: r.pack.id, verdict: r.j.verdict, role, reason, value: r.prof.value, class: r.prof.class });
  add(meets[0], "closest-meeting", "목표를 충족한 구성 중 목표에 가장 가깝습니다 (더 빠른 구성이 꼭 필요하지는 않을 수 있습니다).");
  add(uncertain[0], "uncertain", "측정 범위가 목표에 걸쳐 있어 충족 여부가 불확실합니다.");
  add(misses[0], "contrast-missing", "목표에 못 미치는 경우를 직접 비교해 볼 수 있습니다.");
  add(meets[1], "meeting", "목표를 충족한 다른 구성입니다.");
  add(misses[1], "contrast-missing", "목표에 못 미치는 다른 구성입니다.");
  const notJudged = rows
    .filter((r) => ["illustrative", "unknown", "not-comparable"].includes(r.j.verdict))
    .map((r) => ({ packId: r.pack.id, verdict: r.j.verdict, reason: r.j.verdict === "illustrative" ? "예시 구성이라 목표 충족을 판정하지 않습니다." : r.j.reason ?? "검증된 값이 없습니다." }));
  return {
    mode: "goal",
    target,
    picks,
    notJudged,
    note: picks.length ? "근거 등급이 아니라 내 목표 기준으로 골랐습니다. 구매 추천이 아닙니다." : "이 목표를 판정할 실측 구성이 없습니다. 목표만 저장할 수 있습니다.",
  };
}
