import {
  makeMacModel,
  isMacConfigurationSupported,
} from "../configuration/catalog.mjs";
import {
  assessPurchase,
  validSelectionProfile,
} from "../configuration/purchase-guidance.mjs";
export const DECISION_VERSION = "simbly-decision-1";
export const REASONS = {
  memory: "app의 공식 메모리 조건",
  storage: "보관할 파일 용량",
  budget: "확인한 견적과 예산",
  weight: "휴대할 무게",
  review: "추가 확인 후 결정",
};
/** @typedef {{modelId:string,picks:import("../configuration/catalog.mjs").MacPicks}} Selection */
/** @typedef {{amountKrw:number,channel:"regular"|"education",taxIncluded:true,checkedAt:string,sourceUrl:string}} Quote */
/** @typedef {Selection & {id:string,quote:Quote|null}} Candidate */
/** @typedef {{version:string,candidates:Candidate[],budgetKrw:number|null,selectedId:string|null,reasons:(keyof typeof REASONS)[],acknowledged:string[]}} Decision */
/** @typedef {{models:import("../configuration/catalog.mjs").MacEntry[],checkedAt:string}} Catalog */
/** @typedef {{catalog:Catalog,template:object,requirements:import("../configuration/app-requirements.mjs").AppRequirements,profile:import("../configuration/app-requirements.mjs").SelectionProfile,asOf?:string}} ReviewInput */
/** @type {Decision} */
export const EMPTY_DECISION = {
  version: DECISION_VERSION,
  candidates: [],
  budgetKrw: null,
  selectedId: null,
  reasons: [],
  acknowledged: [],
};
/** @param {unknown} x @returns {x is Record<string,unknown>} */
const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** @param {number} x @param {number} max */
const bounded = (x, max) => Number.isSafeInteger(x) && x > 0 && x <= max;
/** @param {unknown} x */
export function validDate(x) {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const d = new Date(x + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === x;
}
/** @param {string} url */
export function safeSource(url) {
  if (url === "") return true;
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      url.length <= 1000
    );
  } catch {
    return false;
  }
}
/** @param {unknown} value */
export function validQuote(value) {
  const q = /** @type {Quote|null} */ (value);
  return (
    q === null ||
    (obj(q) &&
      bounded(q.amountKrw, 100000000) &&
      ["regular", "education"].includes(q.channel) &&
      q.taxIncluded === true &&
      validDate(q.checkedAt) &&
      safeSource(q.sourceUrl))
  );
}
/** @param {Selection} selection */
export function candidateKey(selection) {
  return [
    selection.modelId,
    ...["chip", "memory", "storage"].map((k) => selection.picks[k]),
  ].join("/");
}
/** @param {Selection} c @param {Catalog} catalog @param {object} template */
export function candidateFacts(c, catalog, template) {
  const entry = catalog.models.find((m) => m.id === c.modelId);
  if (!entry) throw Error("목록에 없는 모델입니다.");
  const mac = makeMacModel(template, entry);
  if (!isMacConfigurationSupported(mac, c.picks))
    throw Error("지원하지 않는 칩·용량 조합입니다.");
  /** @param {string} id */
  const option = (id) =>
    /** @type {import("../configuration/catalog.mjs").MacOption} */ (/** @type {import("../configuration/catalog.mjs").MacGroup} */ (mac.groups
      .find((g) => g.id === id))
      .options.find((o) => o.id === c.picks[id]));
  return {
    entry,
    mac,
    memoryGb: /** @type {number} */ (option("memory").gb),
    storageGb: /** @type {number} */ (option("storage").gb),
    chip: option("chip").label,
    label: mac.model.label,
  };
}
/** @param {unknown} value @param {Catalog} catalog @param {object} template @returns {value is Decision} */
export function validDecision(value, catalog, template) {
  const d = /** @type {Decision} */ (value);
  if (
    !obj(d) ||
    d.version !== DECISION_VERSION ||
    !Array.isArray(d.candidates) ||
    d.candidates.length > 3 ||
    !(d.budgetKrw === null || bounded(d.budgetKrw, 100000000)) ||
    !Array.isArray(d.reasons) ||
    d.reasons.some((x) => !Object.hasOwn(REASONS, x)) ||
    !Array.isArray(d.acknowledged) ||
    d.acknowledged.some(
      (x) => !["os", "performance", "storage", "price"].includes(x),
    )
  )
    return false;
  const keys = new Set();
  try {
    for (const c of d.candidates) {
      if (
        !obj(c) ||
        c.id !== candidateKey(c) ||
        keys.has(c.id) ||
        !validQuote(c.quote)
      )
        return false;
      candidateFacts(c, catalog, template);
      keys.add(c.id);
    }
  } catch {
    return false;
  }
  return d.selectedId === null || keys.has(d.selectedId);
}
/** @param {Decision} d @param {Selection} selection @param {Catalog} catalog @param {object} template */
export function addCandidate(d, selection, catalog, template) {
  candidateFacts(selection, catalog, template);
  const id = candidateKey(selection);
  if (d.candidates.some((c) => c.id === id)) return structuredClone(d);
  if (d.candidates.length >= 3)
    throw Error("최대 3개 후보를 비교할 수 있습니다. 먼저 한 후보를 빼주세요.");
  return {
    ...structuredClone(d),
    candidates: [
      ...structuredClone(d.candidates),
      {
        id,
        modelId: selection.modelId,
        picks: { ...selection.picks },
        quote: null,
      },
    ],
  };
}
/** @param {Decision} d @param {string} previousId @param {Selection} selection @param {Catalog} catalog @param {object} template */
export function updateCandidate(d, previousId, selection, catalog, template) {
  candidateFacts(selection, catalog, template);
  const old = d.candidates.find((c) => c.id === previousId);
  if (!old) return addCandidate(d, selection, catalog, template);
  const id = candidateKey(selection);
  if (id === previousId) return structuredClone(d);
  const next = removeCandidate(d, previousId);
  const merged = addCandidate(next, selection, catalog, template);
  if (d.selectedId === previousId) {
    merged.selectedId = id;
    merged.reasons = [];
  }
  return merged;
}
/** @param {Decision} d @param {string} id */
export function removeCandidate(d, id) {
  return {
    ...structuredClone(d),
    candidates: d.candidates
      .filter((c) => c.id !== id)
      .map((c) => structuredClone(c)),
    selectedId: d.selectedId === id ? null : d.selectedId,
    reasons: d.selectedId === id ? [] : [...d.reasons],
  };
}
/** @param {Candidate[]} candidates @param {number|null} budgetKrw */
export function compareQuotes(candidates, budgetKrw) {
  const priced = /** @type {(Candidate & {quote:Quote})[]} */ (candidates.filter((c) => c.quote !== null));
  const comparable =
    priced.length >= 2 &&
    priced.every(
      (c) =>
        c.quote.channel === priced[0].quote.channel &&
        c.quote.checkedAt === priced[0].quote.checkedAt &&
        c.quote.taxIncluded === true,
    );
  const base = comparable
    ? Math.min(...priced.map((c) => c.quote.amountKrw))
    : null;
  return {
    comparable,
    reason:
      priced.length < 2
        ? "비교할 견적이 2개 이상 필요합니다."
        : comparable
          ? "같은 확인일·구매 구분·부가세 포함 견적끼리 단순 차액을 비교합니다."
          : "견적 확인일이나 일반·교육 구매 구분이 달라 차액 비교를 보류합니다.",
    rows: candidates.map((c) => ({
      id: c.id,
      amountKrw: c.quote?.amountKrw ?? null,
      deltaKrw: comparable && c.quote ? c.quote.amountKrw - /** @type {number} */ (base) : null,
      budgetDifferenceKrw:
        c.quote && budgetKrw !== null ? budgetKrw - c.quote.amountKrw : null,
    })),
  };
}
/** @param {Decision} d @param {ReviewInput} args */
export function reviewDecision(
  d,
  { catalog, template, requirements, profile, asOf },
) {
  if (!validDecision(d, catalog, template) || !validSelectionProfile(profile))
    throw Error("검토할 구성 또는 작업의 형식이 올바르지 않습니다.");
  const rows = d.candidates.map((c) => {
    const f = candidateFacts(c, catalog, template);
    const a = assessPurchase({
      requirements,
      profile,
      memoryGb: f.memoryGb,
      storageGb: f.storageGb,
    });
    const blockers = [
      ...a.blocked.map((r) => `${r.label}: 지원 환경 불일치`),
      ...a.belowMinimum.map((r) => `${r.label}: 최소 RAM 미만`),
      ...(a.storage.state === "no-system-room"
        ? ["파일만으로 SSD 여유 없음"]
        : []),
    ];
    return {
      candidate: structuredClone(c),
      facts: f,
      assessment: a,
      blockers,
      quoteInFuture: c.quote && asOf ? c.quote.checkedAt > asOf : false,
    };
  });
  const selected = rows.find((r) => r.candidate.id === d.selectedId) ?? null;
  return {
    rows,
    quotes: compareQuotes(d.candidates, d.budgetKrw),
    selected,
    canExplain:
      !!selected &&
      !selected.blockers.length &&
      !selected.quoteInFuture &&
      d.reasons.length > 0 &&
      d.reasons.every((id) =>
        id === "memory"
          ? selected.assessment.memory.checkedApps > 0
          : id === "storage"
            ? profile.filesGb !== null
            : id === "budget"
              ? selected.candidate.quote !== null && d.budgetKrw !== null
              : true,
      ),
    unknown: [
      "OS 버전과 app의 전체 실행 조건",
      "실제 프로젝트 성능과 동시 실행 사용량",
      "OS·app·캐시를 포함한 실제 SSD 여유",
      "실제 주문 가능 여부와 최종 결제 가격",
    ],
  };
}
/** @param {Decision} d @param {ReviewInput} args @param {string} createdAt */
export function createDecisionReport(d, args, createdAt) {
  if (!validDate(createdAt.slice(0, 10)))
    throw Error("보고서 날짜를 확인하세요.");
  const review = reviewDecision(d, { ...args, asOf: createdAt.slice(0, 10) });
  return {
    schema: "simbly-decision-report-1",
    createdAt,
    scope: "구매 검토 기록. 실제 성능 보장이나 구매 확정 추천이 아닙니다.",
    profile: structuredClone(args.profile),
    requirementsVersion: args.requirements.version,
    requirementsCheckedAt: args.requirements.checkedAt,
    catalogCheckedAt: args.catalog.checkedAt,
    budgetKrw: d.budgetKrw,
    selectedId: d.selectedId,
    reasons: d.reasons.map((id) => REASONS[id]),
    acknowledged: [...d.acknowledged],
    reviewComplete: review.canExplain,
    candidates: review.rows.map((r) => ({
      id: r.candidate.id,
      model: r.facts.label,
      picks: { ...r.candidate.picks },
      chip: r.facts.chip,
      memoryGb: r.facts.memoryGb,
      storageGb: r.facts.storageGb,
      weightKg: r.facts.entry.weightKg,
      source: structuredClone(r.facts.entry.source),
      quote: r.candidate.quote,
      blockers: r.blockers,
      appChecks: r.assessment.rows.map((a) => ({
        app: a.label,
        memory: a.memory,
        compatibility: a.compatibility,
        minGb: a.minGb ?? null,
        recommendedGb: a.recommendedGb ?? null,
        source: a.source ?? null,
      })),
      storage: r.assessment.storage,
    })),
    quoteComparison: review.quotes,
    unverified: review.unknown,
  };
}
/** @param {unknown} s */
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        /** @type {"&"|"<"|">"|'"'|"'"} */ (c)
      ],
  );
/** @param {ReturnType<typeof createDecisionReport>} report */
export function decisionReportHtml(report) {
  /** @type {Record<string,string>} */
  const memoryText = {
    "below-minimum": "공식 최소 RAM 미만",
    "below-recommended": "공식 권장 RAM 미만",
    "at-recommended": "공식 권장 RAM 수치 이상",
    "at-minimum": "공식 최소 RAM 수치 이상",
    unknown: "RAM 요구량 미확인",
  };
  /** @type {Record<string,string>} */
  const platformText = {
    unsupported: "공식 지원 환경 불일치",
    "os-check-needed": "OS 버전 등 나머지 조건 추가 확인",
    unknown: "지원 조건 미확인",
  };
  const rows = report.candidates
    .map(
      (c) =>
        `<section><h2>${escape(c.model)}</h2><p>${escape(c.chip)} / 메모리 ${c.memoryGb}GB / SSD ${c.storageGb}GB</p><p>${c.quote ? `사용자 입력 견적 ${c.quote.amountKrw.toLocaleString("ko-KR")}원, ${escape(c.quote.checkedAt)}, ${c.quote.channel === "education" ? "교육" : "일반"} 구매` : "견적 미입력"}</p><ul>${c.appChecks.map((a) => `<li>${escape(a.app)}: ${escape(memoryText[a.memory] ?? "미확인")} / ${escape(platformText[a.compatibility] ?? "미확인")}${a.source ? ` / <a href="${escape(a.source.url)}">${escape(a.source.publisher)} 공식 문서</a>, ${escape(a.source.checkedAt)} 확인` : ""}</li>`).join("")}</ul>${c.quote?.sourceUrl ? `<p>사용자 입력 견적 출처: <a href="${escape(c.quote.sourceUrl)}">견적 링크</a> (Simbly 확인 아님)</p>` : ""}<p>제품 출처: <a href="${escape(c.source.url)}">Apple 공식 사양</a>, ${escape(c.source.checkedAt)} 확인</p>${c.blockers.length ? `<p>걸리는 조건: ${c.blockers.map(escape).join(", ")}</p>` : ""}</section>`,
    )
    .join("");
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Simbly 선택 검토</title><style>body{font-family:Arial,sans-serif;max-width:900px;margin:48px auto;padding:0 24px;line-height:1.7;color:#162b2d}h1,h2{color:#087f83}section{border-top:1px solid #cbdada;padding:20px 0}@media print{body{margin:12mm}}</style><h1>Simbly 선택 검토</h1><p>${escape(report.createdAt)} / ${escape(report.scope)}</p><p>작업: ${[...new Set(report.candidates.flatMap((c) => c.appChecks.map((a) => a.app)))].map(escape).join(", ")} ${escape(report.profile.otherApp)}</p><p>선택 이유: ${report.reasons.map(escape).join(", ") || "미작성"}</p><p>선택 후보: ${escape(report.candidates.find((c) => c.id === report.selectedId)?.model ?? "미선택")}</p>${rows}<h2>추가 확인할 항목</h2><ul>${report.unverified.map((x) => `<li>${escape(x)}</li>`).join("")}</ul><p>요구 사양 버전 ${escape(report.requirementsVersion)}. 이 기록에 개인 파일 내용은 포함되지 않습니다.</p></html>`;
}
