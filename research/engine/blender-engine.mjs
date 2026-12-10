// Blender Render Engine: replay and compare REAL recorded Blender Cycles CPU renders (BLD-1) of one fixed scene.
//
// There is no performance model for this workload. A pack gets a value only when a Measured record exists for
// exactly (anchor device, Blender profile, preset, background) with device CPU. Everything else is Unknown —
// no estimate, no illustrative number, and never anything derived from the self-made tile render job
// (workload "render-tile-32"), which is a different program.
//
// Replay modes:
//   measured-progress-replay   the representative run's own Blender progress events passed the BLD-1 progress rule;
//                              progress is a step function of those events (held, never interpolated)
//   measured-completion-only   only start and completion are measured; the lifecycle reports running / completed only
//   none                       no measurement → Unknown
//
// Status today: no BLD-1 measurement exists (Blender is not installed on R1). Every pack evaluates to Unknown.
// Pure module: no DOM, no Node APIs, no I/O. Runs in Node and the browser.
import { fingerprint, median, cv } from "../../engine/core.mjs";
import { evidenced, unknown } from "../../engine/evidence.mjs";

export const BLENDER_ENGINE_VERSION = "simbly-blender-0.1.0";
/** Registry workload id (same value as BLENDER_WORKLOAD_ID in research/measure/blender/adapter.mjs). */
export const BLENDER_WORKLOAD_ID = "blender-scene";

/** Same preset ids as research/measure/blender/adapter.mjs BLENDER_PRESETS (checked by tests). */
export const BLENDER_WORKLOAD = {
  id: BLENDER_WORKLOAD_ID,
  label: "Blender 렌더 (Cycles · CPU)",
  program: "Blender (공식 배포본, 버전은 측정 기록에 고정) · Cycles 렌더러 · CPU",
  project: "Simbly가 직접 만든 절차 생성 장면 (scene.py, 외부 에셋 없음)",
  device: "CPU",
  conditions: {
    preset: {
      values: ["res360-s32", "res360-s128", "res720-s32", "res720-s128"],
      default: "res360-s32",
      label: "해상도 · 샘플",
      names: { "res360-s32": "640×360 · 32 샘플", "res360-s128": "640×360 · 128 샘플", "res720-s32": "1280×720 · 32 샘플", "res720-s128": "1280×720 · 128 샘플" },
    },
    background: { values: [0, 4], default: 0, label: "동시 작업", names: { 0: "없음", 4: "보통" }, note: "자체 CPU 연산 스레드. 실제 프로그램 부하가 아님." },
  },
  unsupported: ["다른 장면·다른 Blender 버전의 렌더 시간", "GPU 렌더 (Cycles GPU · OptiX · Metal · HIP)", "Eevee · Workbench", "애니메이션·뷰포트 반응", "측정 기록이 없는 기기의 렌더 시간", "자체 타일 렌더 작업 결과로부터의 추정"],
};

export function validateBlenderCondition(c) {
  for (const k of Object.keys(c ?? {})) if (!(k in BLENDER_WORKLOAD.conditions)) throw Error(`${BLENDER_WORKLOAD_ID}: unknown condition ${k}`);
  const out = {};
  for (const [k, spec] of Object.entries(BLENDER_WORKLOAD.conditions)) {
    const v = c?.[k] ?? spec.default;
    if (!spec.values.includes(v)) throw Error(`${BLENDER_WORKLOAD_ID}: ${k}=${v} is not a supported condition`);
    out[k] = v;
  }
  return out;
}

/** The logical job: lanes are comparable only if this is identical. Device is always CPU. */
export function blenderJobDefinition(condition, workload) {
  const c = validateBlenderCondition(condition);
  return { workload: BLENDER_WORKLOAD_ID, sceneSha256: workload?.sceneSha256 ?? null, blender: workload?.blender ?? null, device: "CPU", ...c };
}

function blenderMeasurement(registry, device, profile, cond, session) {
  const hits = registry
    .list(
      (r) =>
        r.kind === "measurement" &&
        r.class === "Measured" &&
        r.workload === BLENDER_WORKLOAD_ID &&
        r.device === device &&
        r.condition?.device === "CPU" &&
        r.condition?.profile === profile &&
        r.condition?.preset === cond.preset &&
        r.condition?.background === cond.background,
    )
    .filter((r) => (r.preference ?? 0) > 0 || r.deviation === null) // non-conforming attempts are kept for audit, never shown as values
    .sort((a, b) => (b.preference ?? 0) - (a.preference ?? 0) || (a.id < b.id ? -1 : 1));
  return { shown: (session && hits.find((m) => m.source.session === session)) || hits[0] || null, all: hits };
}

/** Timeline of a measurement record (its representative run). Progress only if the record carries measured points. */
export function blenderTimeline(meas) {
  if (!meas?.timeline || !Number.isFinite(meas.timeline.wallSeconds)) return { mode: "none", progress: [], events: [], end: null, evidence: [] };
  const tl = meas.timeline;
  const base = { end: tl.wallSeconds, events: tl.events ?? [], renderFinished: tl.renderFinishedSeconds ?? null, command: tl.command ?? null, representativeRun: tl.run, evidence: [meas.id] };
  const pts = Array.isArray(tl.progress) ? tl.progress.filter((p) => Number.isFinite(p?.t) && Number.isFinite(p?.fraction)) : [];
  if (tl.progressMode === "measured-progress" && pts.length) return { mode: "measured-progress-replay", progress: pts.map((p) => ({ t: p.t, fraction: p.fraction })), ...base };
  return { mode: "measured-completion-only", progress: [], ...base };
}

export function evaluateBlender(pack, condition, registry, options = {}) {
  const cond = validateBlenderCondition(condition);
  const profile = pack.profiles?.[BLENDER_WORKLOAD_ID] ?? null;
  const wl = registry.doc?.workloads?.[BLENDER_WORKLOAD_ID] ?? null;
  const job = blenderJobDefinition(cond, wl);
  const { shown: meas, all } = pack.anchor && profile ? blenderMeasurement(registry, pack.anchor.device, profile, cond, options.session) : { shown: null, all: [] };
  const completion = meas
    ? evidenced(meas.stats.median, "Measured", [meas.id], { range: [meas.stats.min, meas.stats.max], n: meas.stats.n, cv: meas.stats.cv, device: meas.device, session: meas.source.session, blender: meas.environment?.blender ?? null, quality: meas.quality ?? null })
    : unknown(
        !pack.anchor
          ? "예시 구성입니다. Blender 렌더에는 성능 모델이 없어 값을 만들지 않습니다."
          : !profile
            ? "이 구성으로 Blender 렌더를 측정한 기록이 없습니다."
            : "이 조건으로 측정한 Blender 기록이 없습니다.",
      );
  return {
    packId: pack.id,
    workload: BLENDER_WORKLOAD_ID,
    condition: cond,
    job,
    jobFingerprint: fingerprint(job),
    profile,
    completion,
    measured: meas ? { id: meas.id, ...meas.stats, session: meas.source.session, quality: meas.quality ?? null } : null,
    otherSessions: all.filter((m) => m !== meas).map((m) => ({ id: m.id, session: m.source.session, median: m.stats.median, n: m.stats.n })),
    timeline: blenderTimeline(meas),
  };
}

export function synchronizedBlenderRun({ packs, condition, registry, sessions = {} }) {
  if (!packs?.length) throw Error("select at least one pack");
  const cond = validateBlenderCondition(condition);
  const job = blenderJobDefinition(cond, registry.doc?.workloads?.[BLENDER_WORKLOAD_ID]);
  const jobFingerprint = fingerprint(job);
  const lanes = packs.map((pack) => ({ pack, result: evaluateBlender(pack, cond, registry, { session: pack.anchor ? sessions[pack.anchor.device] : undefined }) }));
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
  return { engine: BLENDER_ENGINE_VERSION, workload: BLENDER_WORKLOAD_ID, condition: cond, job, jobFingerprint, lanes, rows, runFingerprint: fingerprint({ job, packs: packs.map((p) => p.id), rows: rows.map((r) => [r.packId, r.completion.value, r.completion.class]) }) };
}

/**
 * State of a recorded Blender run at time t (seconds after the shared start signal).
 * completion-only: { jobState: running|completed, progress: null } — no fake fraction.
 * progress replay: progress = fraction of the LAST recorded event at or before t (step function, never interpolated).
 */
export function blenderLifecycleAt(timeline, t) {
  if (!timeline || timeline.mode === "none" || timeline.end === null || timeline.end === undefined) return { jobState: "unknown", progress: null, progressAt: null, elapsed: null, notes: ["근거 없음"] };
  const replay = timeline.mode === "measured-progress-replay";
  if (t < 0) return { jobState: "waiting", progress: replay ? 0 : null, progressAt: null, elapsed: 0, notes: [] };
  const end = timeline.end;
  if (t >= end) return { jobState: "completed", progress: replay ? 1 : null, progressAt: replay ? end : null, elapsed: end, notes: [] };
  if (!replay) return { jobState: "running", progress: null, progressAt: null, elapsed: t, notes: ["진행률은 측정되지 않았습니다 (시작·완료 시각만 실측)."] };
  let last = null;
  for (const p of timeline.progress) {
    if (p.t <= t) last = p;
    else break;
  }
  return {
    jobState: "running",
    progress: last ? last.fraction : 0,
    progressAt: last ? last.t : null,
    elapsed: t,
    notes: ["진행률은 Blender가 출력한 진행 줄의 실측값입니다. 줄 사이 값은 직전 값을 유지하며 보간하지 않습니다."],
  };
}

/** Replay fidelity (BLD-1 B3): every recorded point and the completion are reproduced exactly. */
export function replayMatchesRecording(timeline) {
  if (!timeline || timeline.mode === "none") return false;
  for (const p of timeline.progress) if (p.t < timeline.end && blenderLifecycleAt(timeline, p.t).progress !== p.fraction) return false;
  const done = blenderLifecycleAt(timeline, timeline.end);
  return done.jobState === "completed" && done.elapsed === timeline.end;
}

/**
 * Convert one raw BLD-1 recording (record-blender.mjs output) into evidence records (pure; the caller reads the file
 * and supplies `source` = { path, sha256 }). Non-conforming recordings yield preference 0 + deviation → never shown.
 */
export function blenderRecordsFromRecording(doc, source) {
  if (doc?.schema !== "simbly-v3-blender-recording-1") throw Error("not a BLD-1 recording");
  if (!/^[0-9a-f]{64}$/.test(source?.sha256 ?? "")) throw Error("source.sha256 required");
  const conforming = doc.conformance?.conforming === true;
  const cells = new Map();
  for (const r of doc.runs ?? []) {
    if (r.exitCode !== 0) continue;
    const k = `${r.preset}.${r.profile}.b${r.background}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(r);
  }
  const out = [];
  for (const [k, runs] of cells) {
    const vals = runs.map((r) => r.wallSeconds);
    const med = median(vals);
    const rep = [...runs].sort((a, b) => Math.abs(a.wallSeconds - med) - Math.abs(b.wallSeconds - med) || a.rep - b.rep)[0];
    const measuredProgress = rep.progress?.mode === "measured-progress" && (rep.progressPoints ?? []).length > 0;
    out.push({
      id: `m.${String(doc.device).toLowerCase()}.${doc.session}.${k}`,
      kind: "measurement",
      class: "Measured",
      device: doc.device,
      workload: BLENDER_WORKLOAD_ID,
      condition: { preset: rep.preset, profile: rep.profile, background: rep.background, device: "CPU" },
      metric: "wallSeconds",
      metricLabel: "렌더 시간 (Blender 실행 시작 → 이미지 저장·종료)",
      unit: "s",
      stats: { n: vals.length, values: vals, median: med, min: Math.min(...vals), max: Math.max(...vals), cv: cv(vals) },
      timeline: {
        run: rep.rep,
        wallSeconds: rep.wallSeconds,
        renderFinishedSeconds: rep.renderFinishedSeconds ?? null,
        progressMode: measuredProgress ? "measured-progress" : "completion-only",
        progress: measuredProgress ? rep.progressPoints.map((p) => ({ t: p.t, fraction: p.fraction })) : [],
        events: (rep.events ?? []).filter((e) => e.type === "start" || e.type === "exit" || e.finished).map((e) => ({ type: e.finished ? "finished" : e.type, t: e.t, ...(e.type === "exit" ? { code: e.code } : {}) })),
        command: rep.command ?? null,
      },
      timelineNote: "중앙값에 가장 가까운 반복의 실제 기록. 진행률은 BLD-1 진행 규칙을 통과한 경우에만 Blender 진행 줄 그대로 사용.",
      cellProgress: { measuredProgressRuns: runs.filter((r) => r.progress?.mode === "measured-progress").length, runs: runs.length },
      output: { sha256: [...new Set(runs.map((r) => r.output?.sha256 ?? null))], pixelSha256: [...new Set(runs.map((r) => r.output?.pixelSha256 ?? null))] },
      preference: conforming ? 1 : 0,
      quality: { protocol: doc.protocol, repeatability: "not-evaluated", cellCv: cv(vals) },
      sessionDate: doc.startedAt,
      source: { path: source.path, sha256: source.sha256, protocol: doc.protocol, protocolSha256: doc.protocolSha256, scenario: k, session: doc.session, role: "BLD-1 attempt" },
      environment: { identity: doc.environment?.identity ?? null, power: doc.power?.before?.source ?? null, blender: doc.blender ?? null, runtime: `Blender ${doc.blender?.version ?? "?"} child process` },
      deviation: conforming ? null : (doc.conformance?.reasons?.length ? doc.conformance.reasons : ["non-conforming"]).join("; "),
      scope: "이 기기에서 이 장면을 이 Blender 버전의 Cycles CPU로 렌더한 시간. 다른 장면·버전·GPU·Eevee·기기로 일반화하지 않음.",
      rights: { owner: "project owner", basis: "Self-generated measurement on an owned device; self-authored scene; Blender (GPL) run unmodified, not redistributed", internalUse: "permitted", publicRedistribution: "pending owner decision (no license selected for this repository)" },
      uncertainty: { cv: cv(vals), n: vals.length, note: "같은 세션 반복의 변동계수." },
    });
  }
  return out;
}

/**
 * Suggested catalog wiring (NOT applied here; research/engine/catalog.mjs is edited by its owner).
 * status "pending": implemented, but no registered validation has passed — never offered as working.
 */
export const SUGGESTED_BLENDER_CATALOG_ENTRY = Object.freeze({
  category: {
    id: "blender",
    label: "Blender 렌더",
    question: "Blender로 이미지 한 장을 렌더하는 데 얼마나 걸릴까?",
    status: "pending",
    simulation: "blender-render",
    program: "Blender (실제 프로그램) · Cycles CPU · Simbly 자체 제작 장면",
    experience: "실제로 기록된 Blender 렌더를 사양팩별로 동시에 재생 (진행률은 측정된 경우에만)",
    difference: "해상도·샘플 수에 따른 렌더 시간, 동시 작업의 영향",
    evidence: "Blender 4.5.17 · 기준 기기 R1 실측 (BLD-1 판정 범위만) · 다른 기기 기록 없음",
    kind: "real-program",
    evidenceClass: "Measured",
    scopeNote: "이 장면을 이 Blender 버전의 CPU 렌더로 측정한 기록만 사용합니다. 다른 장면·GPU·Eevee는 예측하지 않습니다. 자체 타일 렌더 작업과는 별개입니다.",
  },
  simulation: {
    id: "blender-render",
    label: "Blender 렌더 (Cycles CPU)",
    kind: "blender",
    status: "pending",
    workload: BLENDER_WORKLOAD_ID,
    evidenceSummary: "실제 Blender 실행의 실측 기록만 사용합니다. 기록이 없는 구성·조건은 미확인입니다.",
    packBinding: "packs",
    unsupported: BLENDER_WORKLOAD.unsupported,
  },
  gate: { "blender-render": { element: "blender.activation", pendingNote: "Blender 4.5.17로 측정한 검증(BLD-1)이 아직 판정되지 않았거나 통과하지 못해 준비 중입니다. 판정 전에는 작동하는 것처럼 보여주지 않습니다." } },
});
