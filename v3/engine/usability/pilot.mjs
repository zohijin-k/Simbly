// A moderated formative pre/post pilot, not a randomized causal efficacy study.
// Version 2 (2026-12-09) follows the current service: the four experiences and "작업과 기준".
// Version 1 required the MacBook configuration screens, which were removed from the service;
// its records stay valid and readable but are reported separately, never pooled with version 2.
export const PILOT_V1 = "simbly-usability-pilot-1";
export const PILOT_VERSION = "simbly-usability-pilot-2";
export const PILOT_PROTOCOLS = [PILOT_V1, PILOT_VERSION];
export const CONCEPTS = [
  "memory-storage",
  "minimum-recommended",
  "frame-pacing",
  "performance",
  "disk-space",
  "unknown",
];
const CONCEPTS_V1 = CONCEPTS.map((id) =>
  id === "frame-pacing" ? "compatibility" : id,
);
export const conceptsFor = (protocol = PILOT_VERSION) =>
  protocol === PILOT_V1 ? CONCEPTS_V1 : CONCEPTS;
/** Bounded exploration categories. "records" is version 2; mac/decision/capacity-choice/evidence-open are version 1 only. */
export const PILOT_EVENTS = [
  "memory",
  "cpu",
  "gpu",
  "storage",
  "records",
  "mac",
  "decision",
  "app-choice",
  "capacity-choice",
  "evidence-open",
];
const EXPOSURE = {
  [PILOT_V1]: ["memory", "mac", "evidence-open"],
  [PILOT_VERSION]: ["memory", "cpu", "gpu", "storage", "records"],
};
export const REQUIRED_EXPOSURE = EXPOSURE[PILOT_VERSION];
export const DECISION_REASONS = {
  [PILOT_V1]: ["requirements", "core-count", "looks", "unsure"],
  [PILOT_VERSION]: ["requirements", "experience", "bigger", "unsure"],
};
export const LIMITATIONS = [
  "소규모 사전·사후 사용성 점검이며 대조군이 없습니다.",
  "문항 형식에 익숙해지는 효과와 진행자 영향을 배제하지 못합니다.",
  "체험 전후의 변화로 구매 정확도 향상이나 인과 효과를 입증할 수 없습니다.",
  "참가자 모드 표시는 진행자가 구분한 기록이며 신원 인증이 아닙니다.",
];
const V1_FORMS = {
  A: [
    [
      "memory-storage",
      "여러 app을 함께 열 때 주로 쓰는 작업 공간은?",
      [
        ["ram", "메모리"],
        ["ssd", "SSD 저장 공간"],
        ["cpu", "CPU 코어 수"],
        ["unknown", "잘 모르겠다"],
      ],
      "ram",
    ],
    [
      "minimum-recommended",
      "공식 요구 사양이 최소 16GB, 권장 32GB라면 16GB를 어떻게 설명하나요?",
      [
        ["min", "최소 수치 이상이지만 권장 수치에는 못 미친다"],
        ["all", "모든 작업에 충분하다"],
        ["fail", "무조건 실행할 수 없다"],
        ["unknown", "잘 모르겠다"],
      ],
      "min",
    ],
    [
      "compatibility",
      "Windows를 요구하고 ARM CPU를 지원하지 않는 app을 Apple Silicon MacBook에서 쓰려 합니다. 먼저 확인할 것은?",
      [
        ["os", "지원 운영체제와 CPU 환경"],
        ["ram", "RAM을 64GB로 늘리기"],
        ["disk", "SSD를 늘리기"],
        ["unknown", "잘 모르겠다"],
      ],
      "os",
    ],
    [
      "performance",
      "체험에서 두 조건이 6초와 3초로 끝났습니다. 이 결과만으로 실제 MacBook에 대해 말할 수 있는 것은?",
      [
        [
          "scope",
          "가상 조건의 차이를 보여주며 실제 모델별 속도는 추가 근거가 필요하다",
        ],
        ["double", "코어 수가 두 배면 항상 두 배 빠르다"],
        ["fps", "실제 게임 FPS도 두 배다"],
        ["unknown", "잘 모르겠다"],
      ],
      "scope",
    ],
    [
      "disk-space",
      "SSD 명목 용량 512GB에 파일 500GB를 보관하려 합니다. 어떤 설명이 맞나요?",
      [
        ["reserve", "OS·app·캐시와 실제 사용 가능 용량도 확인해야 한다"],
        ["exact", "정확히 12GB가 남으므로 충분하다"],
        ["ram", "메모리를 늘리면 보관할 수 있다"],
        ["unknown", "잘 모르겠다"],
      ],
      "reserve",
    ],
    [
      "unknown",
      "공식 문서에서 RAM 수치를 찾지 못했습니다. 서비스는 어떻게 표시해야 하나요?",
      [
        ["unknown-value", "요구량 미확인으로 남긴다"],
        ["default", "기본값 16GB를 넣는다"],
        ["zero", "0GB로 계산한다"],
        ["unknown", "잘 모르겠다"],
      ],
      "unknown-value",
    ],
  ],
  B: [
    [
      "memory-storage",
      "사진 파일을 노트북에 오래 보관할 용량을 늘리려면 무엇을 고르나요?",
      [
        ["ssd", "SSD 저장 용량"],
        ["ram", "메모리 용량"],
        ["gpu", "GPU 코어 수"],
        ["unknown", "잘 모르겠다"],
      ],
      "ssd",
    ],
    [
      "minimum-recommended",
      "공식 최소 8GB, 권장 16GB인 app에서 8GB를 고른 경우 옳은 설명은?",
      [
        ["min", "최소 수치는 맞지만 권장에는 못 미친다"],
        ["all", "프로젝트 크기와 무관하게 충분하다"],
        ["fail", "설치가 언제나 불가능하다"],
        ["unknown", "잘 모르겠다"],
      ],
      "min",
    ],
    [
      "compatibility",
      "ARM 미지원 Windows 게임을 MacBook에서 하기 위해 메모리만 늘리면 되나요?",
      [
        ["os", "운영체제와 CPU 지원 환경이 달라 해결되지 않는다"],
        ["ram", "메모리가 크면 항상 된다"],
        ["ssd", "SSD도 늘리면 된다"],
        ["unknown", "잘 모르겠다"],
      ],
      "os",
    ],
    [
      "performance",
      "GPU 체험의 60fps 조건을 봤습니다. 선택한 노트북의 실제 게임도 60fps라고 할 수 있나요?",
      [
        ["scope", "실제 게임과 해당 기기의 측정 근거를 따로 확인해야 한다"],
        ["yes", "모든 게임에서 60fps다"],
        ["cores", "GPU 코어 수만 알면 보장된다"],
        ["unknown", "잘 모르겠다"],
      ],
      "scope",
    ],
    [
      "disk-space",
      "명목 SSD 1TB에 파일 900GB를 넣으려 합니다. 남는 공간은 어떻게 판단하나요?",
      [
        ["reserve", "OS·app·캐시와 실제 가용 용량을 추가 확인한다"],
        ["exact", "100GB가 정확히 남으니 충분하다"],
        ["ram", "RAM이 32GB 이상이면 충분하다"],
        ["unknown", "잘 모르겠다"],
      ],
      "reserve",
    ],
    [
      "unknown",
      "목록에 없는 프로그램을 입력했습니다. 요구 사양을 연결하지 못했을 때 맞는 결과는?",
      [
        ["unknown-value", "미확인으로 표시하고 임의 수치를 넣지 않는다"],
        ["default", "비슷한 app의 수치를 그대로 쓴다"],
        ["zero", "메모리를 쓰지 않는다고 본다"],
        ["unknown", "잘 모르겠다"],
      ],
      "unknown-value",
    ],
  ],
};
const V2_REPLACEMENTS = {
  A: {
    "frame-pacing": [
      "frame-pacing",
      "두 화면 모두 1초에 평균 60장을 보여 주지만, B는 장면 사이 간격이 고르지 않습니다. 어떻게 보일까요?",
      [
        ["uneven", "B가 더 끊겨 보일 수 있다"],
        ["same", "평균이 같으니 똑같이 보인다"],
        ["faster", "B가 더 빨라 보인다"],
        ["unknown", "잘 모르겠다"],
      ],
      "uneven",
    ],
    performance: [
      "performance",
      "체험에서 두 조건이 6초와 3초로 끝났습니다. 이 결과만으로 실제 노트북에 대해 말할 수 있는 것은?",
      [
        [
          "scope",
          "가상 조건의 차이를 보여주며 실제 모델별 속도는 추가 근거가 필요하다",
        ],
        ["double", "코어 수가 두 배면 항상 두 배 빠르다"],
        ["fps", "실제 게임 FPS도 두 배다"],
        ["unknown", "잘 모르겠다"],
      ],
      "scope",
    ],
  },
  B: {
    "frame-pacing": [
      "frame-pacing",
      "게임 화면이 가끔 멈칫합니다. 평균 프레임 수만 보고 판단할 수 있나요?",
      [
        ["uneven", "평균이 높아도 장면 간격이 고르지 않으면 멈칫할 수 있다"],
        ["same", "평균 프레임 수가 높으면 멈칫하지 않는다"],
        ["ram", "메모리를 늘리면 해결된다"],
        ["unknown", "잘 모르겠다"],
      ],
      "uneven",
    ],
  },
};
export const QUESTION_FORMS = Object.fromEntries(
  ["A", "B"].map((form) => [
    form,
    V1_FORMS[form].map((q) => {
      const id = q[0] === "compatibility" ? "frame-pacing" : q[0];
      return V2_REPLACEMENTS[form][id] ?? q;
    }),
  ]),
);
export const formsFor = (protocol = PILOT_VERSION) =>
  protocol === PILOT_V1 ? V1_FORMS : QUESTION_FORMS;
const shuffle = (a, r) => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
function rng(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
export function taskForm(form, seed, protocol = PILOT_VERSION) {
  if (!["A", "B"].includes(form)) throw Error("Unknown form");
  const r = rng(seed);
  return shuffle(
    formsFor(protocol)[form].map(([id, q, options]) => ({
      id,
      q,
      options: shuffle(
        options.map(([value, label]) => ({ value, label })),
        r,
      ),
    })),
    r,
  );
}
export function scoreAnswers(form, answers, protocol = PILOT_VERSION) {
  const keys = formsFor(protocol)[form];
  if (!keys) throw Error("Unknown form");
  let answered = 0,
    correct = 0;
  const items = keys.map(([id, , opts, key]) => {
    const v = answers?.[id];
    const valid = opts.some(([value]) => v === value);
    if (valid) answered++;
    const ok = valid && v === key;
    if (ok) correct++;
    return { id, answered: valid, correct: ok };
  });
  return {
    correct,
    total: keys.length,
    answered,
    complete: answered === keys.length,
    items,
  };
}
export function newPilot({
  id,
  mode,
  seed,
  startedAt,
  consent,
  requirementsVersion,
  catalogCheckedAt,
}) {
  if (
    !/^p-[a-z0-9-]{8,80}$/.test(id) ||
    !["participant", "rehearsal"].includes(mode) ||
    !Number.isInteger(seed) ||
    !Number.isFinite(Date.parse(startedAt)) ||
    consent !== true
  )
    throw Error("동의와 점검 세션 정보를 확인하세요.");
  const beforeForm = seed & 1 ? "A" : "B";
  return {
    protocol: PILOT_VERSION,
    id,
    mode,
    seed: seed >>> 0,
    startedAt,
    consentAt: startedAt,
    requirementsVersion,
    catalogCheckedAt,
    formOrder: [beforeForm, beforeForm === "A" ? "B" : "A"],
    phase: "before",
    before: null,
    after: null,
    exploration: { activeMs: 0, events: [], openedAt: null },
    decision: null,
    feedback: null,
    completedAt: null,
    phaseElapsedMs: 0,
    drafts: { before: {}, after: {} },
  };
}
export function submitPilotAnswers(s, phase, answers, elapsedMs) {
  if (
    s.phase !== phase ||
    !["before", "after"].includes(phase) ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > 7200000
  )
    throw Error("응답 단계 또는 시간을 확인하세요.");
  const form = s.formOrder[phase === "before" ? 0 : 1],
    score = scoreAnswers(form, answers, s.protocol);
  if (!score.complete)
    throw Error(
      "모든 질문에 답해주세요. 잘 모르겠다는 답도 선택할 수 있습니다.",
    );
  return {
    ...structuredClone(s),
    [phase]: { form, answers: { ...answers }, score, elapsedMs },
    phase: phase === "before" ? "explore" : "decision",
    phaseElapsedMs: 0,
  };
}
export function logPilotEvent(s, event, elapsedMs) {
  if (s.phase !== "explore") return structuredClone(s);
  const allowed = PILOT_EVENTS;
  if (
    !allowed.includes(event) ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > 7200000
  )
    return structuredClone(s);
  const copy = structuredClone(s);
  if (copy.exploration.events.length < 200)
    copy.exploration.events.push({ event, activeMs: Math.round(elapsedMs) });
  copy.exploration.activeMs = Math.max(
    copy.exploration.activeMs,
    Math.round(elapsedMs),
  );
  return copy;
}
export function exposureComplete(s) {
  const kinds = new Set(s.exploration.events.map((e) => e.event));
  return (EXPOSURE[s.protocol] ?? REQUIRED_EXPOSURE).every((x) => kinds.has(x));
}
export function finishPilot(s, { decision, feedback, completedAt }) {
  if (
    s.phase !== "decision" ||
    !exposureComplete(s) ||
    !s.before?.score.complete ||
    !s.after?.score.complete ||
    !["minimum", "recommended", "unsure"].includes(decision?.choice) ||
    !(DECISION_REASONS[s.protocol] ?? []).includes(decision?.reason) ||
    !["none", "navigation", "wording", "comparison", "other"].includes(
      feedback?.friction,
    ) ||
    !Number.isInteger(feedback?.ease) ||
    feedback.ease < 1 ||
    feedback.ease > 5 ||
    !Number.isInteger(feedback?.confidence) ||
    feedback.confidence < 1 ||
    feedback.confidence > 5 ||
    !Number.isFinite(Date.parse(completedAt)) ||
    Date.parse(completedAt) < Date.parse(s.startedAt)
  )
    throw Error("점검 응답을 모두 확인해주세요.");
  return {
    ...structuredClone(s),
    decision: { ...decision },
    feedback: { ...feedback },
    phase: "complete",
    completedAt,
  };
}
export function validPilot(s) {
  try {
    if (
      !s ||
      !PILOT_PROTOCOLS.includes(s.protocol) ||
      !s.drafts ||
      !["before", "after"].every(
        (k) =>
          s.drafts[k] &&
          typeof s.drafts[k] === "object" &&
          Object.entries(s.drafts[k]).every(([id, answer]) =>
            formsFor(s.protocol)[s.formOrder?.[k === "before" ? 0 : 1]]?.some(
              ([q, , opts]) =>
                q === id && opts.some(([value]) => value === answer),
            ),
          ),
      ) ||
      !/^p-[a-z0-9-]{8,80}$/.test(s.id) ||
      !["participant", "rehearsal"].includes(s.mode) ||
      !Number.isInteger(s.seed) ||
      !Number.isFinite(Date.parse(s.startedAt)) ||
      s.consentAt !== s.startedAt ||
      !Number.isFinite(s.phaseElapsedMs) ||
      s.phaseElapsedMs < 0 ||
      s.phaseElapsedMs > 7200000 ||
      !["before", "explore", "after", "decision", "complete"].includes(
        s.phase,
      ) ||
      !Array.isArray(s.formOrder) ||
      s.formOrder.join() !== (s.seed & 1 ? "A,B" : "B,A")
    )
      return false;
    if (
      !s.exploration ||
      !Number.isFinite(s.exploration.activeMs) ||
      s.exploration.activeMs < 0 ||
      s.exploration.activeMs > 7200000 ||
      !Array.isArray(s.exploration.events) ||
      s.exploration.events.length > 200 ||
      s.exploration.events.some(
        (e) =>
          !e ||
          !PILOT_EVENTS.includes(e.event) ||
          !Number.isFinite(e.activeMs) ||
          e.activeMs < 0 ||
          e.activeMs > s.exploration.activeMs,
      )
    )
      return false;
    for (const [key, index] of [
      ["before", 0],
      ["after", 1],
    ])
      if (s[key]) {
        if (
          s[key].form !== s.formOrder[index] ||
          !Number.isFinite(s[key].elapsedMs) ||
          s[key].elapsedMs < 0 ||
          s[key].elapsedMs > 7200000 ||
          !scoreAnswers(s[key].form, s[key].answers, s.protocol).complete
        )
          return false;
      }
    if (
      ["explore", "after", "decision", "complete"].includes(s.phase) &&
      !s.before
    )
      return false;
    if (["decision", "complete"].includes(s.phase) && !s.after) return false;
    if (s.phase === "complete") {
      finishPilot({ ...s, phase: "decision" }, s);
    }
    return true;
  } catch {
    return false;
  }
}
export function analysis(sessions) {
  const unique = new Map(),
    invalid = [],
    duplicates = [];
  for (const s of sessions) {
    if (!validPilot(s)) {
      invalid.push(s?.id ?? "unknown");
      continue;
    }
    if (unique.has(s.id)) {
      duplicates.push(s.id);
      continue;
    }
    unique.set(s.id, s);
  }
  const previous = [...unique.values()].filter(
    (s) => s.protocol !== PILOT_VERSION,
  ).length;
  const all = [...unique.values()].filter((s) => s.protocol === PILOT_VERSION);
  const eligible = all.filter(
    (s) => s.mode === "participant" && s.phase === "complete",
  );
  const rehearsal = all.filter((s) => s.mode === "rehearsal").length,
    incomplete = all.filter(
      (s) => s.mode === "participant" && s.phase !== "complete",
    ).length;
  const mean = (xs) =>
    xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const rows = eligible.map((s) => {
    const before = scoreAnswers(s.before.form, s.before.answers),
      after = scoreAnswers(s.after.form, s.after.answers);
    return {
      id: s.id,
      formOrder: s.formOrder.join("/"),
      beforeCorrect: before.correct,
      afterCorrect: after.correct,
      change: after.correct - before.correct,
      beforeMs: s.before.elapsedMs,
      afterMs: s.after.elapsedMs,
      explorationMs: s.exploration.activeMs,
      explored: [...new Set(s.exploration.events.map((e) => e.event))],
      choice: s.decision.choice,
      reason: s.decision.reason,
      ease: s.feedback.ease,
      confidence: s.feedback.confidence,
      friction: s.feedback.friction,
    };
  });
  return {
    protocol: PILOT_VERSION,
    n: rows.length,
    rehearsalExcluded: rehearsal,
    incompleteExcluded: incomplete,
    invalidExcluded: invalid.length,
    previousProtocolExcluded: previous,
    duplicatesExcluded: duplicates.length,
    meanBefore: mean(rows.map((r) => r.beforeCorrect)),
    meanAfter: mean(rows.map((r) => r.afterCorrect)),
    meanChange: mean(rows.map((r) => r.change)),
    improved: rows.filter((r) => r.change > 0).length,
    unchanged: rows.filter((r) => r.change === 0).length,
    declined: rows.filter((r) => r.change < 0).length,
    rows,
    limitations: [...LIMITATIONS],
    claim: rows.length
      ? "참가자 모드의 완료 기록에 대한 기술 통계입니다. 효과 입증 결과가 아닙니다."
      : "완료한 참가자 기록이 없어 사용자 효과는 미검증입니다.",
  };
}
export function pilotCsv(result) {
  const cols = [
    "id",
    "formOrder",
    "beforeCorrect",
    "afterCorrect",
    "change",
    "beforeMs",
    "afterMs",
    "explorationMs",
    "choice",
    "reason",
    "ease",
    "confidence",
    "friction",
  ];
  const esc = (x) => '"' + String(x ?? "").replace(/"/g, '""') + '"';
  return (
    "\uFEFF" +
    [
      cols.map(esc).join(","),
      ...result.rows.map((r) => cols.map((k) => esc(r[k])).join(",")),
    ].join("\r\n")
  );
}
