// "단계로 찾기" question panel: one step at a time, answered 괜찮음 / 불편함 only after the user has experienced
// that step. The nodes stay in place between steps, so keyboard focus stays on the answer the user just pressed.
import { h } from "../ui.js";
import { journeyStep } from "./common.js";

/**
 * @param {{ctx:import("../../engine/service/types.d.ts").ServiceContext,exp:"cpu"|"gpu",question:string,
 * hint:string,onAnswer:(ok:boolean)=>void}} options
 */
export function createStepPanel({ ctx, exp, question, hint, onAnswer }) {
  const id = `step-question-${exp}`;
  // The step count shares the question's line, so the panel keeps its height on a 1280×720 screen.
  const count = h("span", { class: "small muted", "data-step-count": "" });
  const ask = h("p", { id }, h("strong", {}, question), " ", count);
  const answer = (ok) =>
    h(
      "button",
      {
        type: "button",
        class: "btn",
        "data-answer": ok ? "ok" : "bad",
        "aria-disabled": "true",
        // aria-disabled, not disabled: the button keeps focus while the next step waits to be experienced.
        onclick: (e) => {
          if (/** @type {HTMLElement} */ (e.currentTarget).getAttribute("aria-disabled") !== "true") onAnswer(ok);
        },
      },
      ok ? "괜찮음" : "불편함",
    );
  const answers = h("div", { class: "step-answers" }, answer(true), answer(false));
  const wait = h("p", { class: "small muted", "data-step-hint": "", "aria-live": "polite" }, hint);
  const result = h("p", { "data-step-result": "", hidden: true });
  const history = h("div", { class: "small muted", role: "list", "data-step-history": "", hidden: true });
  const journey = journeyStep(ctx, exp);
  // One text update per change, without typography wrappers (samp is excluded from Hangul tracking).
  const live = h("samp", { class: "sr", "aria-live": "polite", "aria-atomic": "true", "data-step-live": "" });
  const el = h(
    "div",
    { class: "step-panel", role: "group", "aria-labelledby": id, "data-steps": exp },
    ask, answers, wait, result, history, journey, live,
  );

  /**
   * @param {{asking:boolean,countText?:string,ready?:boolean,hintText?:string,resultText?:string|null,lines?:string[],
   * saved?:boolean,focusFallback?:HTMLElement|null}} view
   */
  function update({ asking, countText = "", ready = false, hintText = hint, resultText = null, lines = [], saved = false, focusFallback = null }) {
    const hadFocus = answers.contains(document.activeElement);
    el.dataset.phase = asking ? "asking" : "done";
    ask.hidden = answers.hidden = !asking;
    count.textContent = countText;
    for (const button of answers.children) button.setAttribute("aria-disabled", String(!ready));
    if (wait.textContent !== hintText) wait.textContent = hintText;
    wait.hidden = !asking || ready;
    result.hidden = !resultText;
    result.textContent = resultText ?? "";
    history.hidden = lines.length === 0;
    history.replaceChildren(...lines.map((line) => h("p", { role: "listitem" }, line)));
    journey.update(!asking && saved);
    // The answers are hidden once the run ends: move focus to the next action instead of dropping it.
    if (!asking && hadFocus)
      (journey.querySelector("a") ?? focusFallback)?.focus({ preventScroll: true });
  }

  return {
    el,
    update,
    /** @param {string} text */
    announce(text) {
      live.textContent = text;
    },
  };
}
