import { sampleDisplay } from "./display-sampler.js";
// GPU "단계로 찾기": the step ladder of one comparison item, one scene at a time, best condition first.
// The criterion is the last step answered 괜찮음. A stored criterion stays until a new run produces one.
import {
  gpuCondition, gpuSteps, representability, sameGpuLane,
  stepAnswer, stepCriterion, stepDone, stepIndex, stepOutcome, stepRun,
} from "../../engine/experience.mjs";
import { saveGpuChoice } from "../store/index.js";
import { sv } from "./common.js";
import { createStepPanel } from "./step-panel.js";

const ANSWER = { ok: "괜찮음", bad: "불편함", skipped: "이 화면에서 볼 수 없어 건너뜀" };
/**
 * @param {{ctx:import("../../engine/service/types.d.ts").ServiceContext,
 * describe:(lane:import("../../engine/service/types.d.ts").GpuLane,axis:string)=>{title:string,detail:string},
 * remount:()=>void, restartButton:HTMLElement}} options
 */
export function createGpuSteps({ ctx, describe, remount, restartButton }) {
  /** @type {import("../../engine/service/types.d.ts").GpuAxis|null} null until a comparison item is opened */
  let axis = null;
  /** @type {import("../../engine/service/types.d.ts").GpuLane[]} */
  let steps = [];
  /** @type {import("../../engine/service/steps.mjs").StepRun|null} null while the stored criterion is shown */
  let run = null;
  let moved = false;
  let hz = null;
  let timedOut = false;
  let stopSampling = () => {};
  const ready = () => moved && (axis !== "fps" || (hz !== null && !document.hidden));
  const panel = createStepPanel({
    ctx,
    exp: "gpu",
    question: "이 정도면 괜찮나요?",
    hint: "장면을 움직여 본 뒤 답할 수 있습니다.",
    onAnswer,
  });
  const choices = () => sv(ctx).choices;
  const saved = () => choices().gpu?.[axis];
  const title = (lane) => describe(lane, axis).title;
  const asking = () => Boolean(run) && !stepDone(run);
  // Existing display rule: a frame rate above the refresh rate cannot be shown on this screen.
  const displayable = (lane) =>
    !(axis === "fps" && hz && !representability(gpuCondition(ctx.svc, lane), hz).representable);

  function skipUndisplayable(next) {
    while (!stepDone(next) && !displayable(steps[stepIndex(next)])) next = stepAnswer(next, "skipped");
    const criterion = stepCriterion(next);
    if (criterion !== null) saveGpuChoice(choices(), steps, steps[criterion]);
    return next;
  }

  function resultText() {
    if (!run) return `저장된 기준: ${title(saved().lane)}`;
    const criterion = stepCriterion(run);
    if (criterion !== null) return `내 기준: ${title(steps[criterion])}`;
    const kept = saved() ? " 이전에 저장한 기준은 그대로 있습니다." : "";
    if (stepOutcome(run) === "undisplayable")
      return `이 화면에서 표시할 수 있는 단계가 없어 기준을 저장하지 않았습니다.${kept}`;
    return `${run.answers.includes("skipped") ? "이 화면에서 볼 수 있는" : "이 체험의"} 가장 좋은 조건도 불편했습니다. 기준을 저장하지 않았습니다.${kept}`;
  }
  const stateText = () =>
    asking() ? `${stepIndex(run) + 1}단계입니다. 전체 ${steps.length}단계.` : resultText();

  function onAnswer(ok) {
    if (!asking() || !ready()) return;
    run = skipUndisplayable(stepAnswer(run, ok ? "ok" : "bad"));
    moved = false;
    measure();
    remount();
    panel.announce(stateText());
  }

  function measure() {
    stopSampling();
    timedOut = false;
    hz = null;
    if (axis !== "fps" || !asking()) return;
    stopSampling = sampleDisplay((value) => api.setHz(value), (failed) => {
      timedOut = failed;
      hz = null;
      moved = false;
      if (document.hidden) remount();
      api.render();
    });
  }

  const api = {
    leave() {
      stopSampling();
      axis = null;
    },
    el: panel.el,
    get axis() {
      return axis;
    },
    asking,
    /** Open one comparison item: show its stored criterion, or start at the first step. */
    enter(nextAxis) {
      axis = nextAxis;
      steps = gpuSteps(ctx.svc, axis);
      run = saved() ? null : stepRun(steps.length);
      measure();
      moved = false;
      panel.announce("");
    },
    restart() {
      run = stepRun(steps.length);
      measure();
      moved = false;
      panel.announce(stateText());
    },
    /** The user moved the scene or started the sample movement in this step. */
    moved() {
      if (!asking() || moved) return;
      moved = true;
      this.render();
    },
    setHz(value) {
      if (!asking() || axis !== "fps") return;
      const waiting = hz === null;
      hz = value;
      const untouched = run.answers.every((a) => a === "skipped");
      // Never save an earlier OK from a faster screen after moving to a slower one.
      const invalid = run.answers.some((a, i) => a === "ok" && !displayable(steps[i]));
      const from = invalid ? 0 : run.answers.length;
      const next = skipUndisplayable(untouched || invalid ? stepRun(steps.length) : run);
      const to = next.answers.length;
      if (!invalid && to === from) {
        if (waiting) this.render();
        return;
      }
      run = next;
      if (!asking()) stopSampling();
      moved = false;
      remount();
      const skipped = steps.slice(from, to).map((_, i) => `${from + i + 1}단계`).join("·");
      panel.announce(
        to > from
          ? `이 화면은 초당 약 ${Math.round(hz)}번만 새로 그려 ${skipped}를 표시할 수 없어 건너뛰었습니다. ${stateText()}`
          : stateText(),
      );
    },
    /** The condition to show now: the open step, then the criterion (or the first step asked). */
    lane() {
      if (!run) return saved().lane;
      if (asking()) return steps[stepIndex(run)];
      const criterion = stepCriterion(run);
      const asked = run.answers.findIndex((a) => a !== "skipped");
      return steps[criterion ?? (asked >= 0 ? asked : steps.length - 1)];
    },
    /** Caption of the scene. The numbers of the open step stay hidden until it is answered. */
    caption() {
      const lane = this.lane();
      if (asking()) {
        const n = stepIndex(run) + 1;
        return {
          id: null,
          title: `${n}단계`,
          detail: "조건은 답한 뒤에 보여 줍니다",
          label: `장면: ${n}단계. 드래그 또는 W A S D와 방향키로 움직이기`,
          chosen: false,
        };
      }
      const criterion = !run || stepCriterion(run) !== null;
      return {
        id: criterion ? "기준" : `${steps.findIndex((s) => sameGpuLane(s, lane)) + 1}단계`,
        ...describe(lane, axis),
        label: null,
        chosen: criterion,
      };
    },
    /** Conditions whose numbers may be shown: answered or skipped steps, or the stored criterion. */
    revealed() {
      if (!run) return [{ lane: saved().lane, label: "저장된 기준", shown: true }];
      const shown = asking() ? null : this.lane();
      return run.answers.map((_, i) => ({
        lane: steps[i],
        label: `${i + 1}단계`,
        shown: Boolean(shown) && sameGpuLane(steps[i], shown),
      }));
    },
    render() {
      const lines = run ? run.answers.map((a, i) => `${i + 1}단계 · ${title(steps[i])} · ${ANSWER[a]}`) : [];
      if (asking())
        panel.update({
          asking: true,
          countText: `${stepIndex(run) + 1}단계 / 전체 ${steps.length}단계`,
          ready: ready(),
          hintText: axis !== "fps" || hz !== null ? undefined : timedOut
            ? "화면 갱신 빈도를 확인하지 못했습니다. 이전 기록은 유지됩니다. ‘다시 시작’을 눌러 주세요."
            : "화면 갱신 빈도를 확인하고 있습니다. 확인이 끝나면 답할 수 있습니다.",
          lines,
        });
      else
        panel.update({
          asking: false,
          resultText: resultText(),
          lines,
          saved: Boolean(saved()),
          focusFallback: restartButton,
        });
    },
  };
  return api;
}
