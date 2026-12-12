// CPU "단계로 찾기": one virtual processor at a time, fastest first (largest multiplier). Each step is answered
// only after its export has run to the end. The criterion is the last step answered 괜찮음, stored in the
// existing choices.cpu shape; a stored criterion stays until a new run produces one.
import { cpuSteps, runCpuLane, stepAnswer, stepCriterion, stepDone, stepIndex, stepRun } from "../../engine/experience.mjs";
import { save } from "../store/index.js";
import { sv } from "./common.js";
import { createStepPanel } from "./step-panel.js";

const ANSWER = { ok: "괜찮음", bad: "불편함" };

/**
 * @param {{ctx:import("../../engine/service/types.d.ts").ServiceContext,laneTitle:(multiplier:number)=>string,
 * remount:()=>void,restartButton:HTMLElement}} options
 */
export function createCpuSteps({ ctx, laneTitle, remount, restartButton }) {
  const cfg = ctx.svc.cpu;
  const st = sv(ctx).cpu;
  const steps = cpuSteps(ctx.svc);
  /** @type {import("../../engine/service/steps.mjs").StepRun|null} null while the stored criterion is shown */
  let run = null;
  /** The correction level the run belongs to; another level starts over. */
  let complexity = null;
  let ran = false;
  const panel = createStepPanel({
    ctx,
    exp: "cpu",
    question: "이만큼 기다려도 괜찮나요?",
    hint: "내보내기를 끝까지 본 뒤 답할 수 있습니다.",
    onAnswer,
  });
  const saved = () => {
    const choice = sv(ctx).choices.cpu;
    return choice && choice.complexity === st.complexity && steps.includes(choice.multiplier) ? choice : null;
  };
  const seconds = (multiplier) =>
    /** @type {number} */ (runCpuLane(ctx.svc, { multiplier, complexity: st.complexity }).completion.value);
  const words = (multiplier) => `${seconds(multiplier).toFixed(2)}초 (${laneTitle(multiplier)})`;
  const asking = () => Boolean(run) && !stepDone(run);

  function resultText() {
    if (!run) return `저장된 기준: ${words(saved().multiplier)}`;
    const criterion = stepCriterion(run);
    if (criterion !== null) return `내 기준: ${words(steps[criterion])}`;
    return `이 체험의 가장 빠른 조건도 불편했습니다. 기준을 저장하지 않았습니다.${saved() ? " 이전에 저장한 기준은 그대로 있습니다." : ""}`;
  }
  const stateText = () =>
    asking() ? `${stepIndex(run) + 1}단계입니다. 전체 ${steps.length}단계.` : resultText();

  function onAnswer(ok) {
    if (!asking() || !ran) return;
    run = stepAnswer(run, ok ? "ok" : "bad");
    ran = false;
    const criterion = stepCriterion(run);
    if (criterion !== null) {
      sv(ctx).choices.cpu = {
        complexity: st.complexity,
        multiplier: steps[criterion],
        compared: [...cfg.multipliers],
      };
      save();
    }
    remount();
    panel.announce(stateText());
  }

  return {
    el: panel.el,
    asking,
    /** Before each mount: a new correction level shows its stored criterion or starts at the first step. */
    sync() {
      if (complexity === st.complexity) return;
      complexity = st.complexity;
      run = saved() ? null : stepRun(steps.length);
      ran = false;
      panel.announce("");
    },
    restart() {
      run = stepRun(steps.length);
      ran = false;
      panel.announce(stateText());
    },
    /** The export of the open step ran to its end. */
    finished() {
      if (!asking() || ran) return;
      ran = true;
      this.render();
    },
    /** The processor to show now: the open step, then the criterion (or the first step). */
    multiplier() {
      if (!run) return saved().multiplier;
      if (asking()) return steps[stepIndex(run)];
      return steps[stepCriterion(run) ?? 0];
    },
    /** Lane title. The multiplier of the open step stays hidden until that step has been answered. */
    title() {
      return asking() ? `${stepIndex(run) + 1}단계` : laneTitle(this.multiplier());
    },
    /** "N단계" while a step is open, so the completion notice can name it. */
    stepLabel() {
      return asking() ? `${stepIndex(run) + 1}단계` : null;
    },
    /** Processors whose time may be listed: answered steps, the open step once it has run, or the criterion. */
    revealed() {
      if (!run) return [saved().multiplier];
      return steps.slice(0, run.answers.length + (asking() && ran ? 1 : 0));
    },
    seconds,
    render() {
      const lines = run ? run.answers.map((a, i) => `${i + 1}단계 · ${words(steps[i])} · ${ANSWER[a]}`) : [];
      if (asking())
        panel.update({
          asking: true,
          countText: `${stepIndex(run) + 1}단계 / 전체 ${steps.length}단계`,
          ready: ran,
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
}
