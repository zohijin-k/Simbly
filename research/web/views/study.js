// User-value experiment environment (UV-1 draft). Condition A: numbers only. Condition B: experience, then the same numbers.
// Real participant sessions are DISABLED until approval (STUDY.approved=false). Rehearsal sessions are self-checks and
// are never reported as user-value evidence. No names, contacts or free text are collected; data stays in this browser.
import { FRAME_PRESETS, synchronizedRun, synchronizedDevRun, solveRender, packsForSimulation, createRng } from "../../engine/index.mjs";
import { h, evTag, fmtS, download, toast, fill } from "../../../web/ui.js";
import { createFrameLanes } from "../../../web/components/frame-lanes.js";
import { createDevLanes } from "../components/dev-lanes.js";
import { devLaneSpecs } from "./lane-specs.js";

export const STUDY = { id: "simbly-v3-uv-1-draft", approved: false, protocol: "v3/validation/UV-1.protocol.draft.json" };
const KEY = "simbly.v3.study.sessions";
const P = Object.fromEntries(FRAME_PRESETS.map((p) => [p.id, p]));

function loadSessions() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}
function storeSessions(xs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(xs));
  } catch {
    /* memory only */
  }
}
const sid = () => {
  const r = createRng((Date.now() ^ (performance.now() * 1000)) >>> 0);
  return "s-" + Math.floor(r() * 2 ** 32).toString(36);
};

/** Answer keys are computed from the engine, never typed by hand. */
export function buildTasks(ctx) {
  const by = (id) => ctx.packsById.get(id);
  const tasks = [];
  const r8 = synchronizedRun({ packs: ["balanced-8", "wide-10"].map(by), condition: { workers: 8, background: 8 }, registry: ctx.registry });
  const [bal, wide] = r8.rows;
  if (bal.completion.value && wide.completion.value) {
    const ratio = bal.completion.value / wide.completion.value;
    const opts = [1.0, 1.4, 2.0, 3.0];
    const key = opts.reduce((a, b) => (Math.abs(b - ratio) < Math.abs(a - ratio) ? b : a));
    tasks.push({ id: "understand-render", metric: "comprehension", q: "다른 작업이 ‘많음’일 때, Balanced는 Wide보다 렌더 작업에 대략 몇 배 오래 걸렸나요?", options: opts.map((x) => ({ value: String(x), label: x === 1 ? "거의 같음" : `약 ${x}배` })), key: String(key) });
  }
  const devPacks = packsForSimulation("dev-build", ctx.packs, ctx.registry, { scenario: "full", background: 0 }).offered.filter((r) => r.completion.class === "Measured");
  if (devPacks.length >= 2) {
    const [a, b] = devPacks.map((r) => r.completion.value).sort((x, y) => x - y);
    const ratio = b / a;
    const opts = [1.0, 1.5, 3.0, 5.0];
    const key = opts.reduce((x, y) => (Math.abs(y - ratio) < Math.abs(x - ratio) ? y : x));
    tasks.push({ id: "understand-dev", metric: "comprehension", q: `전체 빌드에서 느린 구성(${devPacks.find((r) => r.completion.value === b).pack.tier})은 빠른 구성보다 대략 몇 배 오래 걸렸나요?`, options: opts.map((x) => ({ value: String(x), label: x === 1 ? "거의 같음" : `약 ${x}배` })), key: String(key) });
  }
  const target = 1.3;
  const sol = solveRender({ criterion: { maxSeconds: target, workers: 8, background: 8 }, packs: ctx.packs, registry: ctx.registry });
  const okMeasured = sol.packs.filter((p) => p.verdict === "satisfies" && p.class === "Measured");
  const rank = (id) => {
    const p = by(id);
    return p.physical["cpu.performanceCores"].value * 2 + (p.physical["cpu.efficiencyCores"].value ?? 0);
  };
  const minimal = okMeasured.sort((a, b) => rank(a.packId) - rank(b.packId))[0];
  tasks.push({
    id: "overspec",
    metric: "overspec",
    q: `목표: 다른 작업이 ‘많음’일 때 렌더 작업을 ${target}초 안에 끝내기. 실측으로 이 목표를 충족한 가장 낮은 구성은?`,
    options: ctx.packs.filter((p) => p.models?.["render-tile-32"]).map((p) => ({ value: p.id, label: `${p.tier} · ${p.headline}` })),
    key: minimal?.packId ?? null,
    overspecIf: (v) => v && minimal && v !== minimal.packId && (sol.packs.find((p) => p.packId === v)?.verdict === "satisfies" || rank(v) > rank(minimal.packId)),
    // under-spec: a configuration whose measured time misses the target; unverified: a choice without a measured value
    underspecIf: (v) => Boolean(v) && sol.packs.find((p) => p.packId === v)?.verdict === "does-not-satisfy",
    unverifiedIf: (v) => Boolean(v) && sol.packs.find((p) => p.packId === v)?.class !== "Measured",
  });
  tasks.push({
    id: "explain",
    metric: "explanation",
    q: "바로 앞 질문에서 그 구성을 고른 가장 큰 이유는 무엇인가요?",
    options: [
      { value: "measured-meets-target", label: "기준 기기에서 측정한 시간이 내 목표 안에 들어서" },
      { value: "more-cores", label: "코어 수가 더 많아서" },
      { value: "name", label: "이름이나 등급이 더 좋아 보여서" },
      { value: "unsure", label: "잘 모르겠다" },
    ],
    key: "measured-meets-target",
  });
  tasks.push({ id: "evidence-class", metric: "comprehension", q: "Performance 구성의 렌더 시간은 무엇인가요?", options: [{ value: "Measured", label: "기준 기기에서 측정한 값" }, { value: "Illustrative", label: "원리를 보여주는 예시 값" }, { value: "Unknown", label: "근거가 없어 알 수 없는 값" }], key: synchronizedRun({ packs: [by("performance-16")], condition: { workers: 8, background: 0 }, registry: ctx.registry }).rows[0].completion.class });
  tasks.push({
    id: "limits",
    metric: "limits",
    multi: true,
    q: "이 결과로 말할 수 있는 것을 모두 고르세요.",
    options: [
      { value: "ref-device", label: "기준 기기에서 이 작업이 걸린 시간" },
      { value: "my-laptop", label: "내가 살 노트북에서 이 작업이 걸릴 시간" },
      { value: "all-programs", label: "다른 프로그램(예: Blender)의 시간" },
      { value: "examples-not-measured", label: "‘예시’ 표시 값은 측정값이 아니라는 것" },
    ],
    key: ["ref-device", "examples-not-measured"],
  });
  return tasks;
}

export function scoreSession(tasks, answers) {
  const by = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const comp = tasks.filter((t) => t.metric === "comprehension");
  const lim = by.limits;
  const limAns = new Set(answers.limits ?? []);
  const over = by.overspec;
  return {
    comprehension: comp.filter((t) => answers[t.id] === t.key).length / (comp.length || 1),
    limitsUnderstanding: lim ? lim.options.filter((o) => lim.key.includes(o.value) === limAns.has(o.value)).length / lim.options.length : null,
    overspec: over ? Boolean(over.overspecIf(answers.overspec)) : null,
    overspecCorrect: over ? answers.overspec === over.key : null,
    underspec: over?.underspecIf ? over.underspecIf(answers.overspec) : null,
    unverifiedChoice: over?.unverifiedIf ? over.unverifiedIf(answers.overspec) : null,
    explanationValid: by.explain ? answers.explain === by.explain.key : null,
    // self-reports, never scored as accuracy (no objective answer exists for "sufficient for me")
    foundSufficient: answers.foundSufficient === "yes",
    confidence: answers.confidence ? Number(answers.confidence) : null,
  };
}

/** Order / learning-effect control: question and option order are shuffled per session from a recorded seed.
 *  "explain" always follows "overspec" because it asks about that choice. */
export function orderTasks(tasks, seed) {
  const rng = createRng(seed >>> 0);
  const shuffle = (xs) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const movable = shuffle(tasks.filter((t) => t.id !== "explain"));
  const out = [];
  for (const t of movable) {
    out.push({ ...t, options: t.id === "explain" ? t.options : shuffle(t.options) });
    if (t.id === "overspec") {
      const ex = tasks.find((x) => x.id === "explain");
      if (ex) out.push(ex);
    }
  }
  return out;
}

/** Condition allocation for real sessions (used only after approval): balanced, permuted blocks of 4 (2×A, 2×B). */
export function allocateConditions(seed, n) {
  const rng = createRng(seed >>> 0);
  const out = [];
  while (out.length < n) {
    const block = ["A", "A", "B", "B"];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [block[i], block[j]] = [block[j], block[i]];
    }
    out.push(...block);
  }
  return out.slice(0, n);
}

export function renderStudy(root, ctx) {
  const page = h("section", { class: "l-page page study" });
  root.append(page);
  let comp = null;
  const cleanup = () => comp?.destroy();

  function home() {
    cleanup();
    const sessions = loadSessions();
    fill(
      page,
      h("h1", {}, "사용자 가치 검증 실험 환경"),
      h("p", { class: "c-notice" }, "연구 진행자용 화면입니다. 참가자 모집과 개인정보 수집은 별도 승인 전까지 하지 않습니다. 지금은 진행 절차를 점검하는 ‘리허설’만 할 수 있으며, 리허설 결과는 사용자 가치의 근거로 쓰지 않습니다."),
      h(
        "dl",
        { class: "r-research__facts" },
        h("div", {}, h("dt", {}, "조건 A"), h("dd", {}, "성능 수치 표만 보고 답합니다.")),
        h("div", {}, h("dt", {}, "조건 B"), h("dd", {}, "같은 작업을 먼저 체험한 뒤, 같은 수치 표를 보고 답합니다.")),
        h("div", {}, h("dt", {}, "기록 항목"), h("dd", {}, "이해도 · 충분한 기준을 찾았는지(자기 보고) · 선택 이유 설명 · 확신도 · 과도한/부족한 사양 선택 · 결정 시간 · 시뮬레이션 한계 이해")),
        h("div", {}, h("dt", {}, "채점하지 않음"), h("dd", {}, "‘나에게 충분한지’처럼 정답이 없는 항목은 정확도로 채점하지 않습니다. 실제 구매가 맞았는지도 측정하지 않습니다.")),
        h("div", {}, h("dt", {}, "순서 효과 통제"), h("dd", {}, "질문과 보기 순서를 세션마다 무작위로 섞고 그 순서를 기록합니다. 실제 세션의 조건 배정은 4명 단위 균형 무작위 배정입니다.")),
        h("div", {}, h("dt", {}, "수집하지 않음"), h("dd", {}, "이름·연락처·자유 서술·화면 녹화. 세션은 무작위 ID로만 구분하고 이 브라우저에만 저장됩니다.")),
      ),
      h(
        "div",
        { class: "l-actions" },
        h("button", { type: "button", class: "c-button c-button--primary", "data-action": "rehearse-a", onclick: () => start("A") }, "리허설 시작 · 조건 A"),
        h("button", { type: "button", class: "c-button c-button--primary", "data-action": "rehearse-b", onclick: () => start("B") }, "리허설 시작 · 조건 B"),
        h("button", { type: "button", class: "c-button", disabled: !STUDY.approved, title: "승인 전에는 비활성" }, "실제 참가자 세션 (승인 필요)"),
      ),
      h("p", { class: "c-text--small c-text--muted muted" }, `프로토콜 초안: ${STUDY.protocol} (등록·실행 전)`),
      h("h2", { class: "c-section-title" }, `저장된 리허설 ${sessions.length}개`),
      sessions.length
        ? h(
            "div",
            { class: "c-table-wrap" },
            h(
              "table",
              { class: "cmp-table" },
              h("thead", {}, h("tr", {}, ["세션", "조건", "이해도", "한계 이해", "과도한 사양", "부족한 사양", "이유 설명", "충분 기준", "확신도", "총 시간"].map((t) => h("th", { scope: "col" }, t)))),
              h("tbody", {}, sessions.map((s) => h("tr", { "data-session": s.id }, h("th", { scope: "row" }, s.id), h("td", {}, s.condition), h("td", { class: "c-num" }, `${Math.round(s.score.comprehension * 100)}%`), h("td", { class: "c-num" }, s.score.limitsUnderstanding === null ? "—" : `${Math.round(s.score.limitsUnderstanding * 100)}%`), h("td", {}, s.score.overspec ? "예" : "아니요"), h("td", {}, s.score.underspec ? "예" : "아니요"), h("td", {}, s.score.explanationValid ? "근거 기반" : "근거 아님"), h("td", {}, s.score.foundSufficient ? "찾음" : "못 찾음"), h("td", { class: "c-num" }, s.score.confidence ?? "—"), h("td", { class: "c-num" }, fmtS(s.totalSeconds, 0))))),
            ),
          )
        : null,
      sessions.length
        ? h(
            "div",
            { class: "l-actions" },
            h("button", { type: "button", class: "c-button", onclick: () => download("simbly-uv1-rehearsal.json", JSON.stringify({ study: STUDY, mode: "rehearsal", note: "Not participant data. Not evidence of user value.", sessions }, null, 2)) }, "리허설 기록 내보내기"),
            h("button", { type: "button", class: "c-button c-button--text text c-danger", onclick: () => (storeSessions([]), home(), toast("리허설 기록을 지웠습니다.")) }, "리허설 기록 지우기"),
          )
        : null,
    );
  }

  function start(condition) {
    const orderSeed = (Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0;
    const tasks = orderTasks(buildTasks(ctx), orderSeed);
    const s = { id: sid(), study: STUDY.id, mode: "rehearsal", condition, startedAt: new Date().toISOString(), steps: [], answers: {}, orderSeed, order: tasks.map((t) => t.id) };
    let stepStart = performance.now();
    const mark = (name) => {
      const now = performance.now();
      s.steps.push({ step: name, seconds: (now - stepStart) / 1000 });
      stepStart = now;
    };
    const steps = condition === "B" ? [experience, numbers, questions] : [numbers, questions];
    let i = 0;
    const next = (name) => {
      mark(name);
      i++;
      if (i < steps.length) steps[i]();
      else finish();
    };

    function shell(title, ...children) {
      cleanup();
      fill(page, h("p", { class: "c-text--small c-text--muted muted" }, `리허설 · 조건 ${condition} · ${s.id} · 단계 ${i + 1}/${steps.length}`), h("h1", {}, title), ...children);
    }

    function experience() {
      const stage = h("div", { class: "r-research__study-stage" });
      shell(
        "체험",
        h("p", { class: "c-lede" }, "두 화면을 직접 움직여 보고, 아래 빌드 재생을 끝까지 보세요."),
        stage,
        h("div", { class: "l-actions" }, h("button", { type: "button", class: "c-button c-button--primary", "data-action": "next", onclick: () => next("experience") }, "체험을 마쳤어요")),
      );
      const f = h("div", {});
      const d = h("div", {});
      stage.append(f, d);
      comp = createFrameLanes(f, { conditions: [P["steady-60"], P["low-30"]], compact: true, seed: 3 });
      const devSel = packsForSimulation("dev-build", ctx.packs, ctx.registry, { scenario: "full", background: 0 }).suggested.slice(0, 2);
      if (devSel.length >= 2) {
        const run = synchronizedDevRun({ packs: devSel.map((id) => ctx.packsById.get(id)), condition: { scenario: "full", background: 0 }, registry: ctx.registry });
        const dl = createDevLanes(d, { lanes: devLaneSpecs(ctx, run), compact: true });
        dl.run();
        const prev = comp;
        comp = { destroy: () => (prev.destroy(), dl.destroy()) };
      }
    }

    function numbers() {
      const render = synchronizedRun({ packs: ["balanced-8", "wide-10", "performance-16"].map((id) => ctx.packsById.get(id)), condition: { workers: 8, background: 8 }, registry: ctx.registry });
      const devIds = packsForSimulation("dev-build", ctx.packs, ctx.registry, { scenario: "full", background: 0 }).offered.map((r) => r.pack.id);
      const dev = synchronizedDevRun({ packs: devIds.map((id) => ctx.packsById.get(id)), condition: { scenario: "full", background: 0 }, registry: ctx.registry });
      const table = (title, rows) =>
        h(
          "div",
          { class: "c-table-wrap" },
          h("table", { class: "cmp-table" }, h("caption", {}, title), h("thead", {}, h("tr", {}, ["구성", "시간", "근거"].map((t) => h("th", { scope: "col" }, t)))), h("tbody", {}, rows.map((r) => h("tr", {}, h("th", { scope: "row" }, `${r.tier} · ${r.headline}`), h("td", { class: "c-num" }, r.completion.value === null ? "—" : fmtS(r.completion.value, 2)), h("td", {}, evTag(r.completion.class)))))),
        );
      shell(
        "성능 수치",
        h("p", { class: "c-lede" }, "아래 표를 보고 다음 단계의 질문에 답합니다. 언제든 다시 볼 수 있습니다."),
        table("렌더 작업 · 다른 작업 ‘많음’ (32타일)", render.rows),
        table("TypeScript 전체 빌드 · 다른 작업 없음", dev.rows),
        h("div", { class: "l-actions" }, h("button", { type: "button", class: "c-button c-button--primary", "data-action": "next", onclick: () => next("numbers") }, "질문으로")),
      );
      s.numbersShown = { render: render.runFingerprint, dev: dev.runFingerprint };
    }

    function questions() {
      const form = h("form", { class: "r-research__study-form", onsubmit: (e) => e.preventDefault() });
      for (const t of tasks) {
        form.append(
          h(
            "fieldset",
            { "data-task": t.id },
            h("legend", {}, t.q),
            t.options.map((o) => h("label", { class: "r-research__opt" }, h("input", { type: t.multi ? "checkbox" : "radio", name: t.id, value: o.value }), ` ${o.label}`)),
          ),
        );
      }
      form.append(
        h(
          "fieldset",
          { "data-task": "sufficient" },
          h("legend", {}, "이 작업들에 대해 ‘나에게 충분한 성능’ 기준을 정할 수 있었나요?"),
          h("label", { class: "r-research__opt" }, h("input", { type: "radio", name: "foundSufficient", value: "yes" }), " 정할 수 있었다"),
          h("label", { class: "r-research__opt" }, h("input", { type: "radio", name: "foundSufficient", value: "no" }), " 정하지 못했다"),
        ),
        h(
          "fieldset",
          { "data-task": "confidence" },
          h("legend", {}, "방금 고른 답에 얼마나 확신하나요? (1 전혀 – 7 매우)"),
          h("div", { class: "r-research__likert" }, [1, 2, 3, 4, 5, 6, 7].map((n) => h("label", { class: "r-research__opt" }, h("input", { type: "radio", name: "confidence", value: String(n) }), ` ${n}`))),
        ),
      );
      shell(
        "질문",
        form,
        h(
          "div",
          { class: "l-actions" },
          h(
            "button",
            {
              type: "button",
              class: "c-button c-button--primary",
              "data-action": "submit",
              onclick: () => {
                const fd = new FormData(form);
                for (const t of tasks) s.answers[t.id] = t.multi ? fd.getAll(t.id) : fd.get(t.id);
                s.answers.foundSufficient = fd.get("foundSufficient");
                s.answers.confidence = fd.get("confidence");
                next("questions");
              },
            },
            "제출",
          ),
        ),
      );
    }

    function finish() {
      s.finishedAt = new Date().toISOString();
      s.totalSeconds = s.steps.reduce((a, x) => a + x.seconds, 0);
      s.tasks = tasks.map(({ overspecIf: _f, underspecIf: _u, unverifiedIf: _v, ...t }) => t);
      s.decisionSeconds = s.steps.find((x) => x.step === "questions")?.seconds ?? null;
      s.score = scoreSession(tasks, s.answers);
      storeSessions([...loadSessions(), s]);
      shell(
        "리허설 완료",
        h("p", {}, `이해도 ${Math.round(s.score.comprehension * 100)}% · 한계 이해 ${s.score.limitsUnderstanding === null ? "—" : Math.round(s.score.limitsUnderstanding * 100) + "%"} · 과도한 사양 ${s.score.overspec ? "예" : "아니요"} · 부족한 사양 ${s.score.underspec ? "예" : "아니요"} · 결정 ${s.decisionSeconds?.toFixed(0) ?? "—"}초 · 총 ${s.totalSeconds.toFixed(0)}초`),
        h("p", { class: "c-notice" }, "리허설 결과입니다. 사용자 가치의 근거로 보고하지 않습니다."),
        h("div", { class: "l-actions" }, h("button", { type: "button", class: "c-button", "data-action": "home", onclick: home }, "처음으로")),
      );
    }

    steps[0]();
  }

  home();
  return cleanup;
}
