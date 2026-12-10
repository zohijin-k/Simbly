import { h, toast } from "../../ui.js";
import { save } from "../../store.js";
import {
  addCandidate,
  removeCandidate,
  reviewDecision,
  createDecisionReport,
  decisionReportHtml,
  validQuote,
  validDate,
  REASONS,
} from "../../../engine/decision/review.mjs";
import {
  makeMacModel,
  normalizeMacPicks,
} from "../../../engine/configuration/catalog.mjs";
import {
  selectionProfile,
  profileLabel,
  createWorkProfile,
} from "../../components/service/work-profile.js";
import { decisionStore } from "../../components/service/decision-store.js";
import { downloadReview } from "../../components/service/review-store.js";
import { capacityLabel } from "../../../engine/service/storage.mjs";
const money = (n) => (n === null ? "미입력" : `${n.toLocaleString("ko-KR")}원`);
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const link = (url, label) =>
  h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, label);
const MEMORY = {
  "below-minimum": "공식 최소 RAM 미만",
  "below-recommended": "공식 권장 RAM 미만",
  "numbers-met": "확인한 메모리 수치 이상",
  unknown: "RAM 요구량 미확인",
};
export function renderDecision(root, ctx) {
  let addModelId = ctx.state.service.mac.modelId;
  const store = decisionStore(ctx),
    page = h("section", { class: "page decision-page" });
  root.append(page);
  function render(...nodes) {
    page.replaceChildren(...nodes.filter((n) => n !== null && n !== undefined));
  }
  const work = createWorkProfile(ctx, { onApply: () => draw() });
  root.append(work.dialog);
  const modal = h("dialog", {
      class: "purchase-dialog quote-dialog",
      "aria-labelledby": "quote-title",
    }),
    modalBody = h("div", { class: "purchase-dialog-body" });
  let opener = null;
  modal.append(
    h(
      "header",
      { class: "purchase-dialog-head" },
      h("h2", { id: "quote-title" }, "확인한 견적 입력"),
      h(
        "button",
        { type: "button", class: "btn", onclick: () => modal.close() },
        "닫기",
      ),
    ),
    modalBody,
  );
  root.append(modal);
  modal.addEventListener("close", () => {
    const key = opener?.dataset.reviewFocus;
    const target = opener?.isConnected
      ? opener
      : key
        ? page.querySelector(`[data-review-focus="${CSS.escape(key)}"]`)
        : null;
    target?.focus({ preventScroll: true });
  });
  const args = () => ({
    catalog: ctx.macCatalog,
    template: ctx.macTemplate,
    requirements: ctx.appRequirements,
    profile: selectionProfile(ctx),
    asOf: today(),
  });
  function write(next, { redraw = true } = {}) {
    const key = document.activeElement?.dataset.reviewFocus;
    const ok = store.write(next);
    if (!ok) toast(store.message);
    if (redraw) {
      draw();
      if (key)
        (
          page.querySelector(`[data-review-focus="${CSS.escape(key)}"]`) ??
          page.querySelector('[data-review-focus="add"]')
        )?.focus({ preventScroll: true });
    }
  }
  function quoteDialog(candidate) {
    opener = document.activeElement;
    const q = candidate.quote;
    const amount = h("input", {
      type: "number",
      inputmode: "numeric",
      min: 1,
      max: 100000000,
      step: 1,
      required: true,
      value: q?.amountKrw ?? "",
      id: "quote-amount",
    });
    const channel = h(
      "select",
      { id: "quote-channel" },
      h(
        "option",
        { value: "regular", selected: q?.channel !== "education" },
        "일반 구매",
      ),
      h(
        "option",
        { value: "education", selected: q?.channel === "education" },
        "교육 구매",
      ),
    );
    const date = h("input", {
      type: "date",
      required: true,
      max: today(),
      value: q?.checkedAt ?? today(),
      id: "quote-date",
    });
    const url = h("input", {
      type: "url",
      maxlength: 1000,
      value: q?.sourceUrl ?? "",
      placeholder: "https://…",
      id: "quote-url",
    });
    const tax = h("input", {
      type: "checkbox",
      required: true,
      checked: q?.taxIncluded === true,
      id: "quote-tax",
    });
    const error = h("p", { role: "alert", class: "review-error" });
    const form = h(
      "form",
      {
        class: "review-form",
        onsubmit: (e) => {
          e.preventDefault();
          if (!form.reportValidity()) return;
          const nextQuote = {
            amountKrw: Number(amount.value),
            channel: channel.value,
            checkedAt: date.value,
            sourceUrl: url.value.trim(),
            taxIncluded: tax.checked,
          };
          if (!validQuote(nextQuote) || nextQuote.checkedAt > today()) {
            error.textContent =
              "금액·확인일·HTTPS 출처와 부가세 포함 여부를 확인하세요.";
            return;
          }
          const next = structuredClone(store.value);
          next.candidates.find((c) => c.id === candidate.id).quote = nextQuote;
          write(next);
          modal.close();
        },
      },
      h(
        "p",
        {},
        "해당 칩·메모리·SSD 조합의 최종 견적을 입력하세요. Simbly가 가격을 조회하거나 검증한 값은 아닙니다.",
      ),
      field("금액 (원)", "quote-amount", amount),
      field("구매 구분", "quote-channel", channel),
      field("견적 확인일", "quote-date", date),
      field("견적 출처 (선택)", "quote-url", url),
      h(
        "label",
        { class: "review-check", for: "quote-tax" },
        tax,
        "부가세를 포함한 최종 금액입니다",
      ),
      error,
      h("button", { type: "submit", class: "btn primary" }, "견적 적용"),
    );
    modalBody.replaceChildren(form);
    modal.showModal();
  }
  function field(label, id, input) {
    return h(
      "label",
      { for: id, class: "review-field" },
      h("span", {}, label),
      input,
    );
  }
  function draw() {
    const d = store.value,
      r = reviewDecision(d, args());
    const budget = h("input", {
      type: "number",
      inputmode: "numeric",
      min: 1,
      max: 100000000,
      step: 1,
      id: "decision-budget",
      value: d.budgetKrw ?? "",
      placeholder: "아직 정하지 않았다면 비워두세요",
    });
    const budgetForm = h(
      "form",
      {
        class: "review-budget-form",
        onsubmit: (e) => {
          e.preventDefault();
          if (!budgetForm.reportValidity()) return;
          write({
            ...d,
            budgetKrw: budget.value === "" ? null : Number(budget.value),
          });
        },
      },
      field("내 예산 (원)", "decision-budget", budget),
      h(
        "button",
        { type: "submit", class: "btn", "data-review-focus": "budget-apply" },
        "예산 적용",
      ),
    );
    const model = h(
      "select",
      {
        "aria-label": "비교에 추가할 모델",
        "data-review-focus": "model",
        onchange: (e) => {
          addModelId = e.target.value;
        },
      },
      ...ctx.macCatalog.models.map((m) =>
        h(
          "option",
          { value: m.id, selected: m.id === addModelId },
          `${m.family} ${m.size} / ${m.chip} / ${m.year}`,
        ),
      ),
    );
    const add = h(
      "button",
      {
        type: "button",
        class: "btn",
        "data-review-focus": "add",
        disabled: d.candidates.length >= 3,
        onclick: () => {
          try {
            const entry = ctx.macCatalog.models.find(
                (m) => m.id === model.value,
              ),
              mac = makeMacModel(ctx.macTemplate, entry);
            const previous = { ...ctx.state.service.mac.picks };
            const picks = normalizeMacPicks(mac, previous, ctx.mac);
            const next = addCandidate(
              d,
              { modelId: entry.id, picks },
              ctx.macCatalog,
              ctx.macTemplate,
            );
            if (next.candidates.length === d.candidates.length)
              toast("같은 구성이 이미 후보에 있습니다.");
            else write(next);
          } catch (e) {
            toast(e.message);
          }
        },
      },
      "이 모델의 구성 추가",
    );
    const cards = h("div", {
      class: "decision-candidates",
      "data-count": d.candidates.length,
    });
    for (const row of r.rows) {
      const c = row.candidate,
        f = row.facts,
        quote = r.quotes.rows.find((q) => q.id === c.id);
      const card = h(
        "article",
        {
          class: "decision-candidate",
          "data-candidate": c.id,
          "data-selected": String(d.selectedId === c.id),
        },
        h(
          "div",
          { class: "decision-card-head" },
          h("h2", {}, `MacBook ${f.entry.family} ${f.entry.size}`),
          h(
            "button",
            {
              type: "button",
              class: "btn text",
              "aria-label": `${f.label} 비교에서 빼기`,
              "data-review-focus": `remove:${c.id}`,
              onclick: () => write(removeCandidate(d, c.id)),
            },
            "빼기",
          ),
        ),
        h("p", { class: "muted" }, `${f.entry.chip} / ${f.entry.year}`),
        h(
          "dl",
          { class: "decision-facts" },
          ...[
            ["칩", f.chip],
            ["메모리", capacityLabel(f.memoryGb)],
            ["SSD", capacityLabel(f.storageGb)],
            ["무게", `약 ${f.entry.weightKg}kg`],
          ].map(([key, value]) =>
            h("div", {}, h("dt", {}, key), h("dd", {}, value)),
          ),
        ),
        h(
          "p",
          {
            class: "decision-assessment",
            "data-obstacle": String(row.blockers.length > 0),
          },
          row.blockers.length
            ? row.blockers.join(" / ")
            : MEMORY[row.assessment.memory.state],
        ),
        h(
          "ul",
          { class: "decision-app-checks" },
          ...row.assessment.rows.map((a) =>
            h(
              "li",
              {},
              `${a.label}: ${a.compatibility === "unsupported" ? "공식 지원 안 됨" : a.memory === "below-minimum" ? "최소 RAM 미만" : a.memory === "below-recommended" ? "권장 RAM 미만" : a.memory === "unknown" ? "RAM 미확인" : "연결한 RAM 수치 이상"}`,
            ),
          ),
        ),
        h(
          "p",
          { class: "muted" },
          row.assessment.storage.filesGb === null
            ? "보관할 파일량 미입력"
            : `내 파일 ${row.assessment.storage.filesGb}GB / OS·app·캐시 제외`,
        ),
        h(
          "div",
          { class: "decision-price" },
          h("strong", {}, money(quote.amountKrw)),
          h(
            "span",
            {},
            c.quote
              ? `사용자 입력 / ${c.quote.channel === "education" ? "교육" : "일반"} / ${c.quote.checkedAt}`
              : "가격을 입력하면 예산과 비교합니다",
          ),
          quote.deltaKrw !== null
            ? h(
                "span",
                {},
                quote.deltaKrw
                  ? `비교 중 가장 낮은 견적보다 ${money(quote.deltaKrw)} 높음`
                  : "비교 중 가장 낮은 입력 견적",
              )
            : null,
          quote.budgetDifferenceKrw !== null
            ? h(
                "span",
                { "data-over": String(quote.budgetDifferenceKrw < 0) },
                quote.budgetDifferenceKrw < 0
                  ? `예산 ${money(-quote.budgetDifferenceKrw)} 초과`
                  : `예산 안 ${money(quote.budgetDifferenceKrw)} 남음`,
              )
            : null,
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              type: "button",
              class: "btn",
              "data-review-focus": `quote:${c.id}`,
              onclick: () => quoteDialog(c),
            },
            c.quote ? "견적 수정" : "견적 입력",
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn text",
              onclick: () => {
                ctx.decisionEditingId = c.id;
                ctx.state.service.mac.modelPicks ??= {};
                ctx.state.service.mac.modelPicks[c.modelId] = { ...c.picks };
                ctx.state.service.mac.modelId = c.modelId;
                ctx.state.service.mac.picks = { ...c.picks };
                save();
                location.hash = `#/mac/${c.modelId}`;
              },
            },
            "칩·용량 수정",
          ),
        ),
        h(
          "label",
          { class: "decision-choose" },
          h("input", {
            type: "radio",
            name: "decision-candidate",
            "data-review-focus": `candidate:${c.id}`,
            value: c.id,
            checked: d.selectedId === c.id,
            disabled: row.blockers.length > 0,
            onchange: () => write({ ...d, selectedId: c.id, reasons: [] }),
          }),
          row.blockers.length ? "걸리는 조건부터 확인" : "검토할 후보 선택",
        ),
        h(
          "details",
          {},
          h("summary", {}, "제품 근거와 미확인 조건"),
          h(
            "p",
            {},
            link(f.entry.source.url, "Apple 공식 사양"),
            ` / ${f.entry.source.checkedAt} 확인`,
          ),
          h(
            "p",
            {},
            "출시 당시 사양이며 현재 판매 여부는 별도 확인이 필요합니다. RAM 수치 이상이어도 실제 프로젝트 성능을 보장하지 않습니다.",
          ),
        ),
      );
      cards.append(card);
    }
    const reasons = h(
      "fieldset",
      { class: "decision-reasons" },
      h("legend", {}, "이 후보를 검토하는 이유"),
      ...Object.entries(REASONS).map(([id, label]) =>
        h(
          "label",
          { class: "review-check" },
          h("input", {
            type: "checkbox",
            checked: d.reasons.includes(id),
            disabled:
              !r.selected ||
              (id === "memory" && !r.selected.assessment.memory.checkedApps) ||
              (id === "storage" && selectionProfile(ctx).filesGb === null) ||
              (id === "budget" &&
                (!r.selected.candidate.quote || d.budgetKrw === null)),
            onchange: (e) => {
              const reasons = e.target.checked
                ? [...d.reasons, id]
                : d.reasons.filter((x) => x !== id);
              write({ ...store.value, reasons }, { redraw: false });
              syncReadiness();
            },
          }),
          id === "budget" &&
            (!r.selected?.candidate.quote || d.budgetKrw === null)
            ? `${label} (견적·예산 입력 후)`
            : id === "memory" &&
                r.selected &&
                !r.selected.assessment.memory.checkedApps
              ? `${label} (공식 수치 미확인)`
              : id === "storage" && selectionProfile(ctx).filesGb === null
                ? `${label} (파일 용량 입력 후)`
                : label,
        ),
      ),
    );
    const reportError = h("p", { role: "status", class: "review-error" });
    const readiness = h("p", {
      class: "decision-readiness",
      id: "decision-readiness",
      role: "status",
    });
    const reportButtons = [];
    function syncReadiness() {
      const current = store.value;
      const review = reviewDecision(current, args());
      readiness.dataset.ready = String(review.canExplain);
      readiness.textContent = !current.candidates.length
        ? "먼저 비교할 모델 구성을 추가해주세요."
        : !review.selected
          ? "위 카드에서 검토할 후보를 하나 선택해주세요."
          : review.selected.blockers.length
            ? review.selected.blockers.join(" · ")
            : !current.reasons.length
              ? "이 후보를 고른 이유를 하나 이상 선택하면 검토서를 저장할 수 있습니다."
              : review.selected.quoteInFuture
                ? "견적 확인일이 오늘보다 뒤입니다. 날짜를 수정해주세요."
                : review.canExplain
                  ? "선택한 구성과 이유를 검토서로 저장할 수 있습니다."
                  : "선택 이유에 필요한 app·파일 용량·견적 정보를 확인해주세요.";
      for (const button of reportButtons) button.disabled = !review.canExplain;
    }
    const exportReport = (html = false) => {
      const current = store.value;
      const report = createDecisionReport(
        current,
        args(),
        new Date().toISOString(),
      );
      if (!current.selectedId || !current.reasons.length) {
        reportError.textContent = "검토할 후보와 선택 이유를 먼저 골라주세요.";
        return;
      }
      if (!report.reviewComplete) {
        reportError.textContent =
          "선택 이유에 필요한 근거와 걸리는 조건, 견적 날짜를 먼저 확인해주세요.";
        return;
      }
      downloadReview(
        `simbly-choice-${today()}.${html ? "html" : "json"}`,
        html ? decisionReportHtml(report) : JSON.stringify(report, null, 2),
        html ? "text/html" : "application/json",
      );
    };
    const checklist = h(
      "fieldset",
      { class: "decision-checklist" },
      h("legend", {}, "구매 전에 확인할 항목"),
      ...r.unknown.map((label, i) => {
        const id = ["os", "performance", "storage", "price"][i];
        return h(
          "label",
          { class: "review-check" },
          h("input", {
            type: "checkbox",
            checked: d.acknowledged.includes(id),
            onchange: (e) =>
              write(
                {
                  ...store.value,
                  acknowledged: e.target.checked
                    ? [...store.value.acknowledged, id]
                    : store.value.acknowledged.filter((x) => x !== id),
                },
                { redraw: false },
              ),
          }),
          label,
        );
      }),
    );
    render(
      h(
        "header",
        { class: "review-page-head" },
        h(
          "div",
          {},
          h("h1", {}, "모델과 예산 비교"),
          h("p", {}, profileLabel(ctx)),
          h(
            "p",
            { class: "novice-review-help" },
            "구성 후보를 비교하고, 고른 이유를 남깁니다. 가격을 알고 있다면 견적도 입력할 수 있습니다.",
          ),
        ),
        h(
          "div",
          { class: "actions" },
          work.button,
          h("a", { class: "btn", href: "#/mac" }, "구성 화면으로"),
        ),
      ),
      store.message
        ? h("p", { role: "status", class: "notice" }, store.message)
        : null,
      h(
        "section",
        { class: "decision-tools" },
        budgetForm,
        h(
          "div",
          { class: "decision-add" },
          h("label", {}, "다른 모델", model),
          add,
        ),
      ),
      !d.candidates.length
        ? h(
            "div",
            { class: "review-empty" },
            h("h2", {}, "구성한 후보를 여기서 비교하세요"),
            h(
              "p",
              {},
              "MacBook의 후보·근거 화면에서 현재 구성을 가져오거나, 위에서 모델을 추가하세요.",
            ),
            h("a", { class: "btn primary", href: "#/mac" }, "MacBook 구성하기"),
          )
        : cards,
      h(
        "p",
        { class: "review-scope" },
        r.quotes.reason,
        " 입력 견적은 실시간 가격이 아니며 실제 주문 시 다시 확인해야 합니다.",
      ),
      h(
        "section",
        { class: "decision-conclusion" },
        readiness,
        reasons,
        checklist,
        h(
          "p",
          { class: "muted" },
          "표시는 확인 메모입니다. Simbly가 실제 실행이나 구매 적합성을 인증하는 것은 아닙니다.",
        ),
        reportError,
        h(
          "div",
          { class: "actions" },
          ...[true, false].map((html) => {
            const button = h(
              "button",
              {
                type: "button",
                class: html ? "btn primary" : "btn",
                "aria-describedby": "decision-readiness",
                onclick: () => exportReport(html),
              },
              html ? "선택 검토서 내려받기" : "근거 데이터 내려받기",
            );
            reportButtons.push(button);
            return button;
          }),
        ),
      ),
    );
    syncReadiness();
  }
  draw();
  return () => {
    work.destroy();
    if (modal.open) modal.close();
  };
}
