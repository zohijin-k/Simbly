// Performance Model: links a spec pack + workload condition to evidence.
//
// Classification rule for the job completion time (in priority order):
//   1. A measurement on the pack's anchor reference device for exactly this condition  -> Measured
//   2. A model whose pre-registered validation PASSED on that device                    -> Modeled
//   3. An illustrative record (unanchored virtual pack)                                 -> Illustrative
//   4. Otherwise (no model, or a model that FAILED validation, e.g. R2 / G5 FAIL)      -> Unknown
//      The failed model's number is kept as `estimate` for the expert view only.
import { simulate, fingerprint } from "../../engine/core.mjs";
import { evidenced, unknown } from "../../engine/evidence.mjs";
import { renderScenario, validateCondition, jobDefinition } from "./workload.mjs";
import { tilesFromTrace } from "../../engine/task-engine.mjs";

/** Class of a model's outputs. A model record is Modeled only if its registry class says so (pre-registered
 *  PASS and no un-restored experience-validation failure; decided by tools/build-evidence.mjs). */
export function modelClassOf(record) {
  if (!record) return "Unknown";
  if (record.kind === "illustrative") return "Illustrative";
  return record.class === "Modeled" && record.validation?.status === "preregistered-pass" ? "Modeled" : "Unknown";
}

/** Run the model (DES) for a pack. Returns null when the pack lacks complete throughput parameters. */
export function runModel(pack, workloadId, condition, registry) {
  const rec = registry.get(pack.models?.[workloadId]);
  const hw = rec?.hardware;
  if (!hw || !Array.isArray(hw.pSpeed) || hw.pSpeed.length !== hw.pCores || !(rec.work?.tile > 0)) return null;
  const scenario = renderScenario(workloadId, condition, rec.work.tile);
  const trace = simulate({ ...hw, id: rec.id, evidence: rec.class }, scenario, { policy: rec.policy ?? "fairShare" });
  const cls = modelClassOf(rec);
  const v = rec.validation;
  return {
    recordId: rec.id,
    class: cls,
    status: rec.kind === "illustrative" ? "illustrative" : v.status,
    classReason: rec.classReason ?? null,
    seconds: trace.summary.makespan,
    trace,
    errorBand: cls === "Modeled" ? { heldOutMedianApe: v.heldOut.medianApe, heldOutMaxApe: v.heldOut.maxApe, familyC: v.families?.C ?? null } : null,
  };
}

export function evaluateRender(pack, condition, registry, workloadId = "render-tile-32", options = {}) {
  const cond = validateCondition(workloadId, condition);
  const job = jobDefinition(workloadId, cond);
  const model = runModel(pack, workloadId, cond, registry);
  // Anchor-device measurements were taken with the default execution profile; they apply only to packs that declare it
  // (a pack built from a different execution profile of the same device must not inherit them).
  const all = pack.anchor && pack.profiles?.[workloadId] === "default" ? registry.findMeasurements(pack.anchor.device, workloadId, cond) : [];
  const meas = (options.session && all.find((m) => m.source.session === options.session)) || all[0] || null;
  const otherSessions = all
    .filter((m) => m !== meas)
    .map((m) => ({ id: m.id, session: m.source.session, median: m.stats.median, cv: m.stats.cv, n: m.stats.n, quality: m.quality ?? null, sessionDate: m.sessionDate ?? null, deltaVsShown: meas ? (m.stats.median - meas.stats.median) / meas.stats.median : null }));

  let completion;
  if (meas)
    completion = evidenced(meas.stats.median, "Measured", [meas.id], {
      range: [meas.stats.min, meas.stats.max],
      n: meas.stats.n,
      cv: meas.stats.cv,
      device: meas.device,
      session: meas.source.session,
      quality: meas.quality ?? null,
    });
  else if (model && model.class !== "Unknown")
    completion = evidenced(model.seconds, model.class, [model.recordId], { errorBand: model.errorBand });
  else
    completion = {
      ...unknown(
        !model
          ? "처리 성능 근거가 없습니다."
          : model.status === "preregistered-fail"
            ? "이 기기의 모델이 사전 등록 검증을 통과하지 못했습니다 (G5 FAIL). 추정값은 근거로 쓰지 않습니다."
            : "체험 검증 EVP-1의 작업 완료 재현(V1)이 실패해 모델 추정을 근거로 쓰지 않습니다.",
        model ? [model.recordId] : [],
      ),
      estimate: model ? model.seconds : null,
    };

  let timeline;
  if (meas?.timeline)
    timeline = {
      mode: "measured-replay",
      tiles: meas.timeline.tiles,
      end: Math.max(...meas.timeline.tiles.map((t) => t.end)),
      evidence: [meas.id],
      note: meas.timelineNote,
    };
  else if (meas) timeline = { mode: "measured-completion", end: meas.stats.median, evidence: [meas.id], note: meas.timelineNote };
  else if (model && model.class !== "Unknown")
    timeline = { mode: "model", tiles: tilesFromTrace(model.trace), end: model.seconds, trace: model.trace, evidence: [model.recordId] };
  else timeline = { mode: "none", end: null, evidence: [] };

  return {
    packId: pack.id,
    workload: workloadId,
    condition: cond,
    job,
    jobFingerprint: fingerprint(job),
    completion,
    measured: meas ? { id: meas.id, ...meas.stats, session: meas.source.session, quality: meas.quality ?? null, sessionDate: meas.sessionDate ?? null } : null,
    otherSessions,
    model: model ? { recordId: model.recordId, class: model.class, status: model.status, classReason: model.classReason, seconds: model.seconds, errorBand: model.errorBand } : null,
    modelError: meas && model ? (model.seconds - meas.stats.median) / meas.stats.median : null,
    timeline,
  };
}
