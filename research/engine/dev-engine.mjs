// Development Task Engine: replay and compare REAL recorded runs of a developer task (TypeScript compile).
//
// There is no performance model for this workload. A pack gets a value only when a measurement exists for
// exactly (anchor device, execution profile, scenario, background). Everything else is Unknown — no estimate,
// no illustrative number. Phase boundaries come from tsc's own timers (--extendedDiagnostics) recorded per run.
import { fingerprint } from "../../engine/core.mjs";
import { evidenced, unknown } from "../../engine/evidence.mjs";

export const DEV_ENGINE_VERSION = "simbly-dev-0.1.0";
export const DEV_WORKLOAD_ID = "dev-tsc";

export const DEV_WORKLOAD = {
  id: DEV_WORKLOAD_ID,
  label: "TypeScript 컴파일",
  program: "TypeScript 컴파일러 tsc (이 저장소에 설치된 버전, 그대로 실행)",
  project: "Simbly 자체 TypeScript 코드 (고정 사본)",
  conditions: {
    scenario: { values: ["full", "incremental"], default: "full", label: "작업", names: { full: "전체 빌드", incremental: "파일 하나 수정 후 다시 빌드" } },
    background: { values: [0, 4], default: 0, label: "동시 작업", names: { 0: "없음", 4: "보통" }, note: "자체 CPU 연산 스레드. 실제 프로그램 부하가 아님." },
  },
  unsupported: ["다른 프로젝트·다른 TypeScript 버전의 빌드 시간", "에디터 자동완성·언어 서버 응답", "npm install 등 네트워크 작업", "다른 기기의 빌드 시간 (기록 없음)"],
};

export function validateDevCondition(c) {
  const out = {};
  for (const [k, spec] of Object.entries(DEV_WORKLOAD.conditions)) {
    const v = c?.[k] ?? spec.default;
    if (!spec.values.includes(v)) throw Error(`dev-tsc: ${k}=${v} is not a supported condition`);
    out[k] = v;
  }
  return out;
}

/** The logical job: what every lane runs. Lanes are comparable only if this is identical. */
export function devJobDefinition(condition, workload) {
  const c = validateDevCondition(condition);
  return { workload: DEV_WORKLOAD_ID, fixtureSha256: workload?.fixtureSha256 ?? null, typescript: workload?.typescript ?? null, ...c };
}

function devMeasurement(registry, device, profile, cond, session) {
  const hits = registry
    .list((r) => r.kind === "measurement" && r.workload === DEV_WORKLOAD_ID && r.device === device && r.condition?.profile === profile && r.condition?.scenario === cond.scenario && r.condition?.background === cond.background)
    .filter((r) => (r.preference ?? 0) > 0 || r.deviation === null) // non-conforming attempts are kept for audit, never shown as values
    .sort((a, b) => (b.preference ?? 0) - (a.preference ?? 0) || (a.id < b.id ? -1 : 1));
  return { shown: (session && hits.find((m) => m.source.session === session)) || hits[0] || null, all: hits };
}

export function evaluateDev(pack, condition, registry, options = {}) {
  const cond = validateDevCondition(condition);
  const profile = pack.profiles?.[DEV_WORKLOAD_ID] ?? null;
  const wl = registry.doc.workloads?.[DEV_WORKLOAD_ID] ?? null;
  const job = devJobDefinition(cond, wl);
  const { shown: meas, all } = pack.anchor && profile ? devMeasurement(registry, pack.anchor.device, profile, cond, options.session) : { shown: null, all: [] };
  const completion = meas
    ? evidenced(meas.stats.median, "Measured", [meas.id], { range: [meas.stats.min, meas.stats.max], n: meas.stats.n, cv: meas.stats.cv, device: meas.device, session: meas.source.session, quality: meas.quality ?? null })
    : unknown(!pack.anchor ? "예시 구성입니다. 개발 작업에는 성능 모델이 없어 값을 만들지 않습니다." : !profile ? "이 구성으로 개발 작업을 측정한 기록이 없습니다." : "이 조건으로 측정한 기록이 없습니다.");
  const timeline = meas
    ? { mode: "measured-replay", phases: meas.timeline.phases, events: meas.timeline.events, end: meas.timeline.wallSeconds, log: meas.timeline.log, command: meas.timeline.command, representativeRun: meas.timeline.run, evidence: [meas.id] }
    : { mode: "none", phases: [], events: [], end: null, log: "", evidence: [] };
  return {
    packId: pack.id,
    workload: DEV_WORKLOAD_ID,
    condition: cond,
    job,
    jobFingerprint: fingerprint(job),
    profile,
    completion,
    measured: meas ? { id: meas.id, ...meas.stats, session: meas.source.session, quality: meas.quality ?? null, phaseMedians: meas.phaseMedians ?? null } : null,
    otherSessions: all.filter((m) => m !== meas).map((m) => ({ id: m.id, session: m.source.session, median: m.stats.median, n: m.stats.n })),
    timeline,
  };
}

export function synchronizedDevRun({ packs, condition, registry, sessions = {} }) {
  if (!packs?.length) throw Error("select at least one pack");
  const cond = validateDevCondition(condition);
  const job = devJobDefinition(cond, registry.doc.workloads?.[DEV_WORKLOAD_ID]);
  const jobFingerprint = fingerprint(job);
  const lanes = packs.map((pack) => ({ pack, result: evaluateDev(pack, cond, registry, { session: pack.anchor ? sessions[pack.anchor.device] : undefined }) }));
  for (const l of lanes) if (l.result.jobFingerprint !== jobFingerprint) throw Error("lanes are not running the same job");
  const known = lanes.map((l) => l.result.completion.value).filter((v) => v !== null);
  const fastest = known.length ? Math.min(...known) : null;
  const rows = lanes.map(({ pack, result: r }) => ({
    packId: pack.id,
    tier: pack.tier,
    headline: pack.headline,
    completion: r.completion,
    relativeToFastest: r.completion.value !== null && fastest ? r.completion.value / fastest : null,
    measured: r.measured,
    timelineMode: r.timeline.mode,
  }));
  return {
    engine: DEV_ENGINE_VERSION,
    workload: DEV_WORKLOAD_ID,
    condition: cond,
    job,
    jobFingerprint,
    lanes,
    rows,
    runFingerprint: fingerprint({ job, packs: packs.map((p) => p.id), rows: rows.map((r) => [r.packId, r.completion.value, r.completion.class]) }),
  };
}

/** State of a recorded (or live) dev run at time t seconds after the shared start signal. */
export function devLifecycleAt(timeline, t) {
  if (timeline.mode === "none" || (timeline.end === null && timeline.mode !== "live"))
    return { jobState: "unknown", phase: null, progress: null, elapsed: null, lines: [], notes: ["근거 없음"] };
  if (t < 0) return { jobState: "waiting", phase: null, progress: 0, elapsed: 0, lines: [], notes: [] };
  const end = timeline.end;
  const completed = end !== null && t >= end;
  const phases = timeline.phases ?? [];
  const cur = completed ? null : (phases.find((p) => t >= p.start && t < p.end) ?? (timeline.mode === "live" ? { id: "running", label: "실행 중" } : null));
  const lines = phases.filter((p) => t >= p.end && p.id !== "exit").map((p) => ({ phase: p.id, text: `${p.label} 완료`, at: p.end }));
  return {
    jobState: completed ? "completed" : "running",
    phase: cur ? { id: cur.id, label: cur.label } : null,
    progress: end ? Math.min(1, t / end) : null,
    elapsed: completed ? end : t,
    lines,
    notes: timeline.mode === "measured-replay" ? ["단계 경계는 tsc 자체 타이머(--extendedDiagnostics) 기록. 시작·종료 시각은 실측."] : [],
  };
}

/** Phase medians across runs (for Compare). */
export function phaseMedians(runs) {
  const ids = runs[0]?.phases.map((p) => p.id) ?? [];
  const med = (xs) => {
    const a = [...xs].sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  return Object.fromEntries(ids.map((id) => [id, med(runs.map((r) => {
    const p = r.phases.find((x) => x.id === id);
    return p ? p.end - p.start : 0;
  }))]));
}

/**
 * Display rule DEV-1 "difference": a difference is observed only when min–max ranges do not overlap.
 * Same rule is used for render measurements.
 */
export function observedDifference(a, b) {
  if (!a?.range || !b?.range || a.value === null || b.value === null) return { observed: false, reason: "비교할 실측이 없습니다." };
  const [a0, a1] = a.range,
    [b0, b1] = b.range;
  if (a1 < b0) return { observed: true, faster: "a", ratio: b.value / a.value };
  if (b1 < a0) return { observed: true, faster: "b", ratio: a.value / b.value };
  return { observed: false, reason: "측정 범위가 겹쳐 차이를 확인할 수 없습니다." };
}

/** A live run on the user's device is comparable with a recording only for an identical job (DEV-1 display rule). */
export function liveComparable(live, recording) {
  const reasons = [];
  if (!live || !recording) return { comparable: false, reasons: ["기록 없음"] };
  if (live.fixtureSha256 !== recording.fixtureSha256) reasons.push("작업 입력(코드)이 다릅니다");
  if (live.typescript !== recording.typescript) reasons.push(`TypeScript 버전이 다릅니다 (${live.typescript} vs ${recording.typescript})`);
  if (live.scenario !== recording.scenario) reasons.push("작업 종류가 다릅니다");
  if ((live.background ?? 0) !== (recording.background ?? 0)) reasons.push("동시 작업 조건이 다릅니다");
  return { comparable: reasons.length === 0, reasons };
}
