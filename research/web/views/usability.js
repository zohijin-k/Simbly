import { resetPilotExperience } from "../../../web/store/index.js";
import { activateMacModel } from "../../../web/views/mac-models.js";
import { decisionStore } from "../components/decision-store.js";
import { EMPTY_DECISION } from "../../../engine/decision/review.mjs";
import { h, toast } from "../../../web/ui.js";
import {
  PILOT_VERSION,
  PILOT_PROTOCOLS,
  REQUIRED_EXPOSURE,
  conceptsFor,
  formsFor,
  taskForm,
  newPilot,
  submitPilotAnswers,
  finishPilot,
  exposureComplete,
  analysis,
  pilotCsv,
  LIMITATIONS,
} from "../../engine/usability/pilot.mjs";
import {
  pilotStore,
  cleanPilot,
  mergePilotRecords,
} from "../components/pilot-store.js";
import { downloadReview } from "../components/review-store.js";
export function renderUsability(root, ctx, [sub]) {
  const store = pilotStore(ctx),
    page = h("section", { class: "l-page page r-research__usability-page" });
  root.append(page);
  function render(...nodes) {
    page.replaceChildren(...nodes.filter((n) => n !== null && n !== undefined));
  }
  let stepStart = performance.now(),
    remaining = 0;
  const error = h("p", { role: "alert", class: "c-review-error review-error" });
  function write(next) {
    if (!store.write(next)) toast(store.message);
    window.dispatchEvent(new Event("simbly:pilot"));
  }
  function title(t, lead) {
    return h(
      "header",
      { class: "r-research__review-page-head" },
      h("div", {}, h("h1", {}, t), lead ? h("p", {}, lead) : null),
      h("a", { class: "c-button c-button--text text", href: "#/" }, "서비스로"),
    );
  }
  function start(mode, consent) {
    try {
      if (new URLSearchParams(location.search).get("qaStore") !== "isolated")
        throw Error("별도 점검 화면에서 시작해주세요.");
      resetPilotExperience();
      activateMacModel(ctx, "air13-m5", { syncExperience: false });
      decisionStore(ctx).write(structuredClone(EMPTY_DECISION));
      const bytes = crypto.getRandomValues(new Uint32Array(1));
      const session = newPilot({
        id: "p-" + crypto.randomUUID(),
        mode,
        seed: bytes[0],
        startedAt: new Date().toISOString(),
        consent,
        requirementsVersion: ctx.appRequirements.version,
        catalogCheckedAt: ctx.macCatalog.checkedAt,
      });
      write({ ...store.value, active: session });
      draw();
    } catch (e) {
      error.textContent = e.message;
    }
  }
  function home() {
    if (new URLSearchParams(location.search).get("qaStore") !== "isolated") {
      render(
        title(
          "사용성 점검",
          "저장해 둔 기록에 영향을 주지 않는 별도의 화면에서 진행합니다.",
        ),
        h(
          "a",
          { class: "c-button c-button--primary", href: "?qaStore=isolated#/usability" },
          "별도 점검 화면 열기",
        ),
      );
      return;
    }
    const mode = h(
      "select",
      { "aria-label": "점검 기록 구분" },
      h("option", { value: "rehearsal" }, "개발 리허설 (집계에서 제외)"),
      h("option", { value: "participant" }, "참가자 사용성 점검"),
    );
    const consent = h("input", { type: "checkbox", id: "pilot-consent" });
    render(
      title(
        "사용성 점검",
        "사양 차이를 체험하고 내 기준을 고르는 과정에서 무엇이 어렵고 무엇을 배웠는지 확인합니다.",
      ),
      h(
        "div",
        { class: "r-research__pilot-intro" },
        h(
          "section",
          {},
          h("h2", {}, "약 8~12분 동안 진행합니다"),
          h(
            "ol",
            {},
            h("li", {}, "처음의 이해도 질문 6개"),
            h("li", {}, "메모리·CPU·GPU·저장 공간 체험과 작업과 기준 확인"),
            h("li", {}, "다른 문항으로 이해도 다시 확인"),
            h("li", {}, "선택 이유와 막힌 지점 기록"),
          ),
        ),
        h(
          "section",
          {},
          h("h2", {}, "이름을 수집하지 않습니다"),
          h(
            "p",
            {},
            "무작위 세션 ID, 선택형 응답, 소요 시간과 방문한 기능 종류만 이 브라우저에 보관합니다. 화면 녹화, 파일 내용, 연락처, 자유 서술은 수집하지 않습니다.",
          ),
          h(
            "p",
            {},
            "참여는 자발적이며 중간에 그만둘 수 있습니다. 진행자가 결과를 내려받아 익명으로 확인할 수 있습니다.",
          ),
        ),
      ),
      h(
        "form",
        {
          class: "r-research__pilot-start pilot-start",
          onsubmit: (e) => {
            e.preventDefault();
            if (!consent.checked) {
              error.textContent =
                "기록 내용에 동의한 경우에만 시작할 수 있습니다.";
              return;
            }
            start(mode.value, true);
          },
        },
        h("label", { class: "r-research__review-field" }, h("span", {}, "기록 구분"), mode),
        h(
          "label",
          { for: "pilot-consent", class: "r-research__review-check" },
          consent,
          "기록할 내용을 확인했고 자발적으로 참여합니다",
        ),
        error,
        h("button", { type: "submit", class: "c-button c-button--primary" }, "점검 시작"),
      ),
      h(
        "p",
        { class: "r-research__review-scope" },
        "정답은 사후 질문까지 마친 뒤 보여줍니다. 이 점검은 소규모 제품 개선용이며 효과 입증 실험이 아닙니다.",
      ),
      h(
        "a",
        { class: "c-button c-button--text text", href: "#/usability/results" },
        "진행자 결과 보기",
      ),
    );
  }
  function questions(s, phase) {
    const formName = s.formOrder[phase === "before" ? 0 : 1];
    const tasks = taskForm(
      formName,
      s.seed + (phase === "after" ? 1 : 0),
      s.protocol,
    );
    const form = h("form", { class: "r-research__pilot-questions pilot-questions" });
    const answers = {};
    for (const t of tasks) {
      const fields = h(
        "fieldset",
        { "data-concept": t.id },
        h("legend", {}, t.q),
      );
      for (const o of t.options)
        fields.append(
          h(
            "label",
            { class: "r-research__pilot-option" },
            h("input", {
              type: "radio",
              name: t.id,
              value: o.value,
              required: true,
              checked: s.drafts[phase][t.id] === o.value,
              onchange: (e) => {
                const active = store.value.active;
                const next = {
                  ...active,
                  drafts: {
                    ...active.drafts,
                    [phase]: {
                      ...active.drafts[phase],
                      [t.id]: e.target.value,
                    },
                  },
                };
                write({ ...store.value, active: next });
              },
            }),
            o.label,
          ),
        );
      form.append(fields);
    }
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      for (const id of conceptsFor(s.protocol)) answers[id] = fd.get(id);
      try {
        window.dispatchEvent(new Event("simbly:pilot-flush"));
        const next = submitPilotAnswers(
          store.value.active,
          phase,
          answers,
          store.value.active.phaseElapsedMs,
        );
        write({ ...store.value, active: next });
        draw();
      } catch (e) {
        error.textContent = e.message;
      }
    });
    form.append(
      error,
      h(
        "button",
        { type: "submit", class: "c-button c-button--primary" },
        phase === "before" ? "체험으로" : "선택 이유로",
      ),
    );
    render(
      title(
        phase === "before" ? "체험 전 질문" : "체험 후 질문",
        "모르면 잘 모르겠다를 고르세요. 아직 정답이나 점수는 보여주지 않습니다.",
      ),
      h(
        "p",
        { class: "r-research__pilot-session" },
        `${s.mode === "rehearsal" ? "리허설" : "참가자 점검"} / ${s.id}`,
      ),
      form,
      stopButton(),
    );
  }
  function stopButton() {
    return h(
      "button",
      {
        type: "button",
        class: "c-button c-button--text text",
        onclick: () => {
          const s = store.value.active;
          if (s) {
            const sessions = [...store.value.sessions, cleanPilot(s)];
            write({ active: null, sessions });
          }
          draw();
        },
      },
      "중단하고 미완료 기록으로 남기기",
    );
  }
  function explore(s) {
    const visited = new Set(s.exploration.events.map((e) => e.event));
    const names = {
      memory: "메모리",
      cpu: "CPU",
      gpu: "GPU",
      storage: "저장 공간",
      records: "작업과 기준",
    };
    render(
      title(
        "직접 써 보세요",
        "평소처럼 기능을 살펴보세요. 이해되지 않는 부분이 있어도 괜찮습니다.",
      ),
      h(
        "div",
        { class: "r-research__pilot-explore pilot-explore" },
        h("h2", {}, "확인할 것"),
        h(
          "ul",
          {},
          h("li", {}, "메모리에서 프로그램 창을 열고 닫기"),
          h("li", {}, "CPU, GPU, 저장 공간의 차이 체험"),
          h("li", {}, "내 작업을 선택하고 작업과 기준에서 확인"),
        ),
        h(
          "p",
          { class: "pilot-progress" },
          `열어 본 화면 ${REQUIRED_EXPOSURE.filter((x) => visited.has(x)).length}/${REQUIRED_EXPOSURE.length} · `,
          REQUIRED_EXPOSURE.map(
            (x) => `${names[x]} ${visited.has(x) ? "확인" : "아직"}`,
          ).join(" · "),
        ),
        h(
          "div",
          { class: "l-actions" },
          h("a", { class: "c-button c-button--primary", href: "#/" }, "사양 체험 열기"),
          h("a", { class: "c-button", href: "#/my-specs" }, "작업과 기준"),
        ),
      ),
      h(
        "p",
        { class: "r-research__review-scope" },
        "화면 아래의 점검으로 돌아가기로 이 페이지에 돌아올 수 있습니다. 수집하는 조작 기록은 기능 종류뿐입니다.",
      ),
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--primary",
          disabled: !exposureComplete(s),
          onclick: () => {
            if (!exposureComplete(store.value.active)) return;
            write({
              ...store.value,
              active: {
                ...store.value.active,
                phase: "after",
                phaseElapsedMs: 0,
              },
            });
            draw();
          },
        },
        "체험을 마치고 질문에 답하기",
      ),
      !exposureComplete(s)
        ? h(
            "p",
            { class: "r-research__review-scope" },
            "네 체험과 작업과 기준을 모두 열면 사후 질문으로 진행할 수 있습니다.",
          )
        : null,
      stopButton(),
    );
  }
  function decision(s) {
    const choose = (legend, name, opts) =>
      h(
        "fieldset",
        {},
        h("legend", {}, legend),
        ...opts.map(([value, label]) =>
          h(
            "label",
            { class: "r-research__pilot-option" },
            h("input", { type: "radio", name, value, required: true }),
            label,
          ),
        ),
      );
    const form = h(
      "form",
      {
        class: "r-research__pilot-questions pilot-questions",
        onsubmit: (e) => {
          e.preventDefault();
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          try {
            const done = finishPilot(store.value.active, {
              decision: { choice: fd.get("choice"), reason: fd.get("reason") },
              feedback: {
                ease: Number(fd.get("ease")),
                confidence: Number(fd.get("confidence")),
                friction: fd.get("friction"),
              },
              completedAt: new Date().toISOString(),
            });
            write({
              active: null,
              sessions: [...store.value.sessions, cleanPilot(done)],
            });
            completed(done);
          } catch (e) {
            error.textContent = e.message;
          }
        },
      },
      choose(
        "최소 16GB, 권장 32GB인 개발 도구를 쓴다면 어느 메모리 용량을 먼저 검토하나요?",
        "choice",
        [
          ["minimum", "16GB"],
          ["recommended", "32GB"],
          ["unsure", "더 확인한 뒤 결정"],
        ],
      ),
      choose("그 용량을 고른 가장 큰 이유는?", "reason", [
        ["requirements", "공식 요구 사양의 최소·권장을 확인해서"],
        ["experience", "체험에서 차이를 직접 봐서"],
        ["bigger", "숫자가 클수록 좋아 보여서"],
        ["unsure", "아직 잘 모르겠어서"],
      ]),
      choose(
        "기준을 고르는 과정은 얼마나 쉬웠나요? (1 매우 어려움, 5 매우 쉬움)",
        "ease",
        [1, 2, 3, 4, 5].map((x) => [String(x), String(x)]),
      ),
      choose(
        "선택한 이유를 설명할 수 있다는 확신은? (1 낮음, 5 높음)",
        "confidence",
        [1, 2, 3, 4, 5].map((x) => [String(x), String(x)]),
      ),
      choose("가장 막혔던 곳은?", "friction", [
        ["none", "특별히 없음"],
        ["navigation", "어디를 눌러야 하는지"],
        ["wording", "설명과 용어"],
        ["comparison", "조건 간 차이"],
        ["other", "그 외"],
      ]),
      error,
      h("button", { class: "c-button c-button--primary", type: "submit" }, "점검 완료"),
    );
    render(
      title(
        "선택 이유를 남겨주세요",
        "어느 용량이 개인에게 충분한지는 정답으로 채점하지 않습니다.",
      ),
      form,
      stopButton(),
    );
  }
  function completed(s) {
    const a = analysis([s]);
    const before = s.before.score.correct,
      after = s.after.score.correct;
    const rows = conceptsFor(s.protocol).map((id) => {
      const old = s.before.score.items.find((x) => x.id === id),
        post = s.after.score.items.find((x) => x.id === id);
      const q = formsFor(s.protocol)[s.after.form].find((q) => q[0] === id);
      return h(
        "tr",
        {},
        h("th", { scope: "row" }, q[1]),
        h("td", {}, old.correct ? "정답" : "오답"),
        h("td", {}, post.correct ? "정답" : "오답"),
        h("td", {}, q[2].find(([value]) => value === q[3])[1]),
      );
    });
    render(
      title(
        "점검을 마쳤습니다",
        "참여해 주셔서 감사합니다. 아래에서 질문의 근거를 확인할 수 있습니다.",
      ),
      h(
        "p",
        { class: "r-research__pilot-score pilot-score" },
        `체험 전 ${before}/6 / 체험 후 ${after}/6`,
      ),
      h(
        "p",
        { class: "r-research__review-scope" },
        s.mode === "rehearsal"
          ? "이 기록은 리허설입니다. 참가자 결과 집계에 포함하지 않습니다."
          : "한 사람의 전후 응답이며 서비스 효과를 입증하는 결과가 아닙니다.",
      ),
      h(
        "div",
        { class: "c-table-scroll", tabindex: 0 },
        h(
          "table",
          { class: "c-svc-table" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              ...["사후 문항", "사전", "사후", "설명"].map((t) =>
                h("th", { scope: "col" }, t),
              ),
            ),
          ),
          h("tbody", {}, rows),
        ),
      ),
      h(
        "p",
        {},
        h(
          "a",
          {
            href: "https://developer.android.com/studio/install",
            target: "_blank",
            rel: "noopener noreferrer",
          },
          "Android Studio 공식 요구 사양",
        ),
      ),
      h(
        "div",
        { class: "l-actions" },
        h(
          "button",
          {
            type: "button",
            class: "c-button",
            onclick: () =>
              downloadReview(
                `${s.id}.json`,
                JSON.stringify(
                  { schema: PILOT_VERSION, sessions: [cleanPilot(s)] },
                  null,
                  2,
                ),
              ),
          },
          "내 점검 기록 내려받기",
        ),
        h(
          "a",
          { class: "c-button c-button--primary", href: "#/usability/results" },
          "진행자 결과로",
        ),
        h(
          "button",
          { type: "button", class: "c-button c-button--text text", onclick: () => draw() },
          "다음 점검 준비",
        ),
      ),
    );
  }
  function results() {
    const result = analysis(store.value.sessions);
    const data = {
      schema: PILOT_VERSION,
      exportedAt: new Date().toISOString(),
      sessions: store.value.sessions.map(cleanPilot),
      analysis: result,
    };
    const file = h("input", {
      type: "file",
      accept: ".json,application/json",
      id: "pilot-import",
      onchange: async () => {
        const f = file.files?.[0];
        if (!f) return;
        try {
          if (f.size > 5000000)
            throw Error("5MB 이하의 점검 JSON을 선택하세요.");
          const imported = JSON.parse(await f.text());
          if (!PILOT_PROTOCOLS.includes(imported.schema))
            throw Error("Simbly 사용성 점검 파일이 아닙니다.");
          const merged = mergePilotRecords(
            store.value.sessions,
            imported.sessions,
          );
          write({ ...store.value, sessions: merged.sessions });
          toast(`${merged.duplicate}개 중복 제외`);
          results();
        } catch (e) {
          error.textContent = e.message;
        }
      },
    });
    render(
      title(
        "사용성 점검 결과",
        "리허설과 미완료 기록을 빼고, 참가자 모드의 완료 기록만 집계합니다.",
      ),
      store.message
        ? h("p", { class: "c-notice", role: "status" }, store.message)
        : null,
      h(
        "div",
        { class: "r-research__pilot-metrics" },
        h(
          "div",
          {},
          h("span", {}, "완료 참가자 기록"),
          h("strong", {}, String(result.n)),
        ),
        h(
          "div",
          {},
          h("span", {}, "사전 평균 / 6"),
          h(
            "strong",
            {},
            result.meanBefore === null
              ? "미검증"
              : result.meanBefore.toFixed(2),
          ),
        ),
        h(
          "div",
          {},
          h("span", {}, "사후 평균 / 6"),
          h(
            "strong",
            {},
            result.meanAfter === null ? "미검증" : result.meanAfter.toFixed(2),
          ),
        ),
        h(
          "div",
          {},
          h("span", {}, "전후 평균 변화"),
          h(
            "strong",
            {},
            result.meanChange === null
              ? "미검증"
              : `${result.meanChange > 0 ? "+" : ""}${result.meanChange.toFixed(2)}문항`,
          ),
        ),
      ),
      h("p", { class: "r-research__review-scope" }, result.claim),
      h(
        "p",
        { class: "c-text--muted muted" },
        `리허설 제외 ${result.rehearsalExcluded} / 미완료 제외 ${result.incompleteExcluded} / 잘못된 기록 제외 ${result.invalidExcluded}` +
          (result.previousProtocolExcluded
            ? ` / 이전 문항(MacBook 구성 포함) 기록 제외 ${result.previousProtocolExcluded}`
            : ""),
      ),
      result.rows.length
        ? h(
            "div",
            { class: "c-table-scroll", tabindex: 0 },
            h(
              "table",
              { class: "c-svc-table" },
              h(
                "thead",
                {},
                h(
                  "tr",
                  {},
                  ...[
                    "세션",
                    "문항 순서",
                    "사전 / 6",
                    "사후 / 6",
                    "변화",
                    "체험 시간",
                    "막힌 지점",
                  ].map((t) => h("th", { scope: "col" }, t)),
                ),
              ),
              h(
                "tbody",
                {},
                ...result.rows.map((r) =>
                  h(
                    "tr",
                    {},
                    h("th", { scope: "row" }, r.id),
                    h("td", {}, r.formOrder),
                    h("td", {}, r.beforeCorrect),
                    h("td", {}, r.afterCorrect),
                    h("td", {}, r.change),
                    h("td", {}, `${Math.round(r.explorationMs / 1000)}초`),
                    h("td", {}, r.friction),
                  ),
                ),
              ),
            ),
          )
        : h(
            "div",
            { class: "r-research__review-empty" },
            h("h2", {}, "아직 참가자 결과가 없습니다"),
            h(
              "p",
              {},
              "개발 리허설을 사용자 성과로 채우지 않습니다. 실제 점검 후 이 화면에서 결과를 확인하세요.",
            ),
          ),
      h(
        "section",
        { class: "r-research__pilot-limitations" },
        h("h2", {}, "결과를 공유할 때 함께 밝힐 한계"),
        h("ul", {}, ...LIMITATIONS.map((x) => h("li", {}, x))),
      ),
      h(
        "div",
        { class: "l-actions" },
        h(
          "button",
          {
            type: "button",
            class: "c-button c-button--primary",
            onclick: () =>
              downloadReview(
                "simbly-pilot-results.json",
                JSON.stringify(data, null, 2),
              ),
          },
          "전체 익명 기록 내려받기",
        ),
        h(
          "button",
          {
            type: "button",
            class: "c-button",
            onclick: () =>
              downloadReview(
                "simbly-pilot-results.csv",
                pilotCsv(result),
                "text/csv",
              ),
          },
          "참가자 집계 CSV",
        ),
        h("a", { class: "c-button", href: "#/usability" }, "새 점검 시작"),
      ),
      h(
        "label",
        { class: "r-research__review-field", for: "pilot-import" },
        h("span", {}, "다른 브라우저의 점검 JSON 합치기"),
        file,
      ),
      error,
      h(
        "details",
        {},
        h("summary", {}, "보관한 리허설·미완료 기록"),
        h(
          "ul",
          {},
          ...store.value.sessions
            .filter((s) => s.mode === "rehearsal" || s.phase !== "complete")
            .map((s) => h("li", {}, `${s.id} / ${s.mode} / ${s.phase}`)),
        ),
      ),
    );
  }
  function draw() {
    window.scrollTo(0, 0);
    error.textContent = "";
    stepStart = performance.now();
    if (sub === "results") {
      results();
      return;
    }
    const s = store.value.active;
    if (!s) {
      home();
      return;
    }
    if (s.phase === "before" || s.phase === "after") questions(s, s.phase);
    else if (s.phase === "explore") explore(s);
    else if (s.phase === "decision") decision(s);
    else completed(s);
  }
  draw();
  return () => {};
}
