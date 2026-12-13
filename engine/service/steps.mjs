// Step criterion ("단계로 찾기"): conditions are shown one at a time, best first, and the user answers each one
// after experiencing it. The criterion is the last step answered "ok" — a value the user did not answer is never one.
// A step the display cannot show is recorded as "skipped" and is never a criterion.

/** @typedef {"ok"|"bad"|"skipped"} StepAnswer */
/** @typedef {{total:number,answers:StepAnswer[]}} StepRun */
/** @typedef {"open"|"criterion"|"none"|"undisplayable"} StepOutcome */

/** @param {number} total @returns {StepRun} */
export function stepRun(total) {
  if (!Number.isInteger(total) || total < 1) throw Error("a step run needs at least one step");
  return { total, answers: [] };
}

/** The run ends at the first "bad" answer or after the last step. @param {StepRun} run */
export function stepDone(run) {
  return run.answers.length >= run.total || run.answers.includes("bad");
}

/** Index of the step being asked now. @param {StepRun} run */
export function stepIndex(run) {
  return run.answers.length;
}

/** @param {StepRun} run @param {StepAnswer} answer @returns {StepRun} */
export function stepAnswer(run, answer) {
  if (stepDone(run)) throw Error("the step run is already finished");
  if (answer !== "ok" && answer !== "bad" && answer !== "skipped") throw Error("answer must be ok, bad or skipped");
  return { total: run.total, answers: [...run.answers, answer] };
}

/** Index of the criterion step, or null while the run is open or when no step was answered ok. @param {StepRun} run */
export function stepCriterion(run) {
  const last = run.answers.lastIndexOf("ok");
  return stepDone(run) && last >= 0 ? last : null;
}

/** @param {StepRun} run @returns {StepOutcome} */
export function stepOutcome(run) {
  if (!stepDone(run)) return "open";
  if (stepCriterion(run) !== null) return "criterion";
  return run.answers.includes("bad") ? "none" : "undisplayable";
}
