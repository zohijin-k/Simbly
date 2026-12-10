import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./configuration-fixture.mjs";
import { readJson } from "../helpers.mjs";
import {
  EMPTY_DECISION,
  addCandidate,
  updateCandidate,
  removeCandidate,
  reviewDecision,
  compareQuotes,
  validDecision,
  validQuote,
  validDate,
  createDecisionReport,
  decisionReportHtml,
} from "../../engine/decision/review.mjs";
import {
  makeMacModel,
  normalizeMacPicks,
} from "../../engine/configuration/catalog.mjs";
const f = fixture(),
  requirements = readJson("data/service/app-requirements.json");
const args = (
  profile = { apps: ["android-emulator"], filesGb: 200, otherApp: "" },
) => ({
  catalog: f.catalog,
  template: f.template,
  requirements,
  profile,
  asOf: "2026-12-07",
});
const candidate = (id = "air13-m5", memory = 16) => {
  const mac = makeMacModel(
    f.template,
    f.catalog.models.find((m) => m.id === id),
  );
  return {
    modelId: id,
    picks: normalizeMacPicks(mac, { memory: `mem-${memory}` }),
  };
};
const one = () =>
  addCandidate(
    structuredClone(EMPTY_DECISION),
    candidate(),
    f.catalog,
    f.template,
  );
const quote = (
  amountKrw = 1500000,
  channel = "regular",
  checkedAt = "2026-12-07",
) => ({
  amountKrw,
  channel,
  checkedAt,
  sourceUrl: "https://www.apple.com/kr/shop/buy-mac/macbook-air",
  taxIncluded: true,
});
test("duplicate candidates are idempotent and three supported candidates are the limit", () => {
  let d = one();
  d = addCandidate(d, candidate(), f.catalog, f.template);
  assert.equal(d.candidates.length, 1);
  for (const gb of [24, 32])
    d = addCandidate(d, candidate("air13-m5", gb), f.catalog, f.template);
  assert.throws(
    () => addCandidate(d, candidate("air13-m4"), f.catalog, f.template),
    /최대/,
  );
  assert.equal(d.candidates.length, 3);
});
test("unsupported combinations and unknown model cannot enter comparison", () => {
  assert.throws(() =>
    addCandidate(
      EMPTY_DECISION,
      { modelId: "nope", picks: {} },
      f.catalog,
      f.template,
    ),
  );
  assert.throws(() =>
    addCandidate(
      EMPTY_DECISION,
      {
        modelId: "air13-m5",
        picks: { chip: "bad", memory: "mem-16", storage: "ssd-512" },
      },
      f.catalog,
      f.template,
    ),
  );
});
test("same task profile is applied to every model without mutating its example workspace", () => {
  let d = one();
  d = addCandidate(d, candidate("air13-m4", 32), f.catalog, f.template);
  const before = JSON.stringify(d),
    r = reviewDecision(d, args());
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].assessment.profile.apps[0], "android-emulator");
  assert.equal(r.rows[0].assessment.memory.state, "below-recommended");
  assert.equal(r.rows[1].assessment.memory.state, "numbers-met");
  assert.equal(JSON.stringify(d), before);
});
test("official unsupported app blocks explanation-ready status regardless of memory", () => {
  const d = one();
  d.selectedId = d.candidates[0].id;
  d.reasons = ["memory"];
  const r = reviewDecision(
    d,
    args({ apps: ["valorant"], filesGb: 0, otherApp: "" }),
  );
  assert.equal(r.canExplain, false);
  assert.ok(r.rows[0].blockers.length);
});
test("missing app and files cannot be cited as confirmed numerical reason", () => {
  const d = one();
  d.selectedId = d.candidates[0].id;
  for (const reason of ["memory", "storage", "budget"]) {
    d.reasons = [reason];
    assert.equal(
      reviewDecision(
        d,
        args({ apps: ["unknown-app"], filesGb: null, otherApp: "" }),
      ).canExplain,
      false,
    );
  }
});
test("minimum failure and file overfill are known obstacles", () => {
  let d = addCandidate(
    EMPTY_DECISION,
    candidate("air13-m3", 8),
    f.catalog,
    f.template,
  );
  assert.ok(
    reviewDecision(d, args()).rows[0].blockers.some((x) => x.includes("최소")),
  );
  assert.ok(
    reviewDecision(
      one(),
      args({ apps: [], filesGb: 9000, otherApp: "" }),
    ).rows[0].blockers.some((x) => x.includes("SSD")),
  );
});
test("quote differences require equal purchase channel, date and VAT basis", () => {
  const xs = [
    { id: "a", quote: quote(1500000) },
    { id: "b", quote: quote(1700000) },
  ];
  let r = compareQuotes(xs, 1600000);
  assert.equal(r.comparable, true);
  assert.equal(r.rows[1].deltaKrw, 200000);
  assert.equal(r.rows[1].budgetDifferenceKrw, -100000);
  for (const q of [
    quote(1700000, "education"),
    quote(1700000, "regular", "2026-12-06"),
  ]) {
    r = compareQuotes([xs[0], { id: "b", quote: q }], null);
    assert.equal(r.comparable, false);
    assert.equal(r.rows[0].deltaKrw, null);
  }
});
test("unknown quotes are never zero-price alternatives", () => {
  const r = compareQuotes(
    [
      { id: "x", quote: null },
      { id: "y", quote: quote() },
    ],
    null,
  );
  assert.equal(r.comparable, false);
  assert.equal(r.rows[0].amountKrw, null);
  assert.equal(r.rows[0].budgetDifferenceKrw, null);
});
test("invalid, negative, fractional and future quote data stay unconfirmed", () => {
  for (const amount of [-1, 0, NaN, 1.5, 100000001])
    assert.equal(validQuote(quote(amount)), false);
  for (const sourceUrl of [
    "javascript:alert(1)",
    "http://example.com",
    "https://user:pass@example.com",
  ])
    assert.equal(validQuote({ ...quote(), sourceUrl }), false);
  assert.equal(validQuote({ ...quote(), taxIncluded: false }), false);
  assert.equal(validDate("2026-99-99"), false);
  assert.equal(validDate("2026-02-30"), false);
  const d = one();
  d.candidates[0].quote = quote(1500000, "regular", "2026-12-08");
  d.selectedId = d.candidates[0].id;
  d.reasons = ["budget"];
  d.budgetKrw = 2000000;
  assert.equal(reviewDecision(d, args()).canExplain, false);
});
test("deleting selected candidate clears stale selection and reasons", () => {
  const d = one();
  d.selectedId = d.candidates[0].id;
  d.reasons = ["memory"];
  const n = removeCandidate(d, d.selectedId);
  assert.equal(n.selectedId, null);
  assert.deepEqual(n.reasons, []);
  assert.equal(validDecision(n, f.catalog, f.template), true);
});
test("report snapshots official sources, quote provenance and unresolved conditions", () => {
  const d = one();
  d.selectedId = d.candidates[0].id;
  d.reasons = ["memory"];
  const report = createDecisionReport(d, args(), "2026-12-07T09:00:00Z");
  assert.equal(report.reviewComplete, true);
  assert.equal(report.candidates[0].source.checkedAt, "2026-12-02");
  assert.ok(report.unverified.length);
  assert.match(report.scope, /보장.*아닙니다/);
  d.reasons = [];
  assert.equal(report.reasons.length, 1);
  assert.equal(report.candidates[0].appChecks[0].source.publisher, "Google");
});
test("printable report escapes all user-supplied names and cannot inject markup", () => {
  const d = one();
  const r = createDecisionReport(
    d,
    args({ apps: [], filesGb: 0, otherApp: "<img src=x onerror=alert(1)>" }),
    "2026-12-07T09:00:00Z",
  );
  const html = decisionReportHtml(r);
  assert.equal(html.includes("<img src=x"), false);
  assert.ok(html.includes("&lt;img"));
});

test("editing a candidate changes the configuration in place and invalidates its old quote", () => {
  const d = one();
  const id = d.candidates[0].id;
  d.candidates[0].quote = quote();
  d.selectedId = id;
  d.reasons = ["memory"];
  const next = updateCandidate(
    d,
    id,
    candidate("air13-m5", 32),
    f.catalog,
    f.template,
  );
  assert.equal(next.candidates.length, 1);
  assert.equal(next.candidates[0].quote, null);
  assert.equal(next.selectedId, next.candidates[0].id);
  assert.deepEqual(next.reasons, []);
  assert.equal(d.candidates[0].quote.amountKrw, 1500000);
});
