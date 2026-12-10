import { includeCurrentCandidate } from "../../research/web/components/decision-store.js";
import { createOptionImpact } from "./option-impact.js";
import { toast } from "../ui.js";
import { capacityLabel } from "../../engine/service/storage.mjs";
import { h } from "../ui.js";
import {
  assessPurchase,
  memoryCandidates,
} from "../../engine/configuration/purchase-guidance.mjs";
import {
  createWorkProfile,
  selectionProfile,
  profileLabel,
} from "./work-profile.js";
const external = (url, label) =>
  h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, label);
const amount = (n) => `${Number(n.toFixed(2))}GB`;
const MEMORY_TEXT = {
  "below-minimum": "공식 최소 미만",
  "below-recommended": "공식 권장 미만",
  "at-recommended": "공식 권장 수치 이상",
  "at-minimum": "공식 최소 수치 이상",
  unknown: "수치 미확인",
};

export function createPurchasePreview(
  ctx,
  { mac, getPicks, onChoose, getFallbackFiles, getFallbackApps },
) {
  let capacities = null;
  const body = h("div", { class: "purchase-dialog-body" });
  const review = h(
    "dialog",
    {
      class: "purchase-dialog purchase-review-dialog",
      "aria-labelledby": "purchase-review-title",
    },
    h(
      "header",
      { class: "purchase-dialog-head" },
      h(
        "div",
        {},
        h("h2", { id: "purchase-review-title" }, "내 작업으로 구성 비교"),
        h("p", {}, "확인된 조건과 더 확인할 조건을 함께 봅니다."),
      ),
      h(
        "button",
        { class: "btn", type: "button", onclick: () => review.close() },
        "닫기",
      ),
    ),
    body,
  );
  let opener = null;
  review.addEventListener("close", () => {
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  const profile = createWorkProfile(ctx, { onApply: () => update(capacities) });
  const impact = createOptionImpact({
    mac,
    getProfile: () => selectionProfile(ctx),
    requirements: ctx.appRequirements,
    getFallbackFiles,
    getFallbackApps,
    onEditFiles: () => {
      profile.open();
      const input = profile.dialog.querySelector("#work-file-size");
      input?.focus();
      input?.scrollIntoView({ block: "center" });
    },
  });
  const title = h("h2", { class: "mac-sim-heading" }, "작업 장면과 용량 비교");
  // Each menu row: what it opens, and one short line on what is inside.
  const menuLabel = (title, detail) => [
    h("span", { class: "purchase-more-item-title" }, title),
    h("span", { class: "purchase-more-item-detail" }, detail),
  ];
  const reviewButton = h(
    "button",
    {
      class: "btn text purchase-review-button purchase-more-item",
      type: "button",
      onclick: openReview,
    },
    menuLabel("구성 후보 비교", "다른 메모리·SSD 조합과 나란히 보기"),
  );
  impact.sourceButton.classList.add("purchase-more-item");
  impact.sourceButton.replaceChildren(
    ...menuLabel("CPU·GPU 역할·출처", "칩 사양의 뜻과 공식 자료"),
  );
  const moreContent = h(
    "div",
    { class: "purchase-more-content" },
    reviewButton,
    impact.sourceButton,
  );
  const moreSummary = h("summary", {}, "구성과 근거");
  const more = h(
    "details",
    { class: "purchase-more" },
    moreSummary,
    moreContent,
  );
  // A small menu: Esc or a click elsewhere on the page closes it, and Esc returns focus to the toggle. It stays
  // open while a row's dialog is up, so closing that dialog can return focus to the row.
  more.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !more.open) return;
    event.preventDefault();
    event.stopPropagation();
    more.open = false;
    moreSummary.focus();
  });
  const closeOutside = (event) => {
    if (more.open && !more.contains(event.target) && !event.target.closest?.("dialog[open]"))
      more.open = false;
  };
  document.addEventListener("pointerdown", closeOutside);
  const element = h(
    "section",
    {
      class: "mac-live-preview purchase-preview",
      "aria-label": "공식 요구 사양과 선택한 구성 대조",
    },
    h("div", { class: "mac-preview-toolbar" }, title, profile.button, more),
    impact.element,
    h(
      "p",
      { class: "purchase-preview-scope" },
      "코어 수는 실제 속도와 다릅니다. 메모리는 app별 공식 조건, SSD는 파일과 명목 용량만 대조합니다.",
    ),
  );
  function assess(memoryGb = capacities?.memory.gb) {
    return assessPurchase({
      requirements: ctx.appRequirements,
      profile: selectionProfile(ctx),
      memoryGb,
      storageGb: capacities.storage.gb,
    });
  }
  function update(next = capacities, group = null) {
    if (!next) return;
    capacities = next;
    const a = assess();
    profile.update();
    profile.button.textContent = a.rows.length ? "내 app 변경" : "내 app 선택";
    profile.button.classList.remove("primary");
    impact.update(getPicks(), group);
    if (review.open) drawReview();
  }
  function openReview() {
    drawReview();
    opener = document.activeElement;
    if (!review.open) review.showModal();
  }
  function drawReview() {
    const a = assess(),
      picks = getPicks();
    const firstBelow = a.belowMinimum[0] ?? a.belowRecommended[0];
    const finding = a.blocked.length
      ? `${a.blocked.map((row) => row.label).join(" · ")}는 Apple Silicon MacBook을 공식 지원하지 않습니다. 메모리를 늘려도 실행 환경 차이는 해결되지 않습니다.`
      : firstBelow
        ? `현재 ${amount(capacities.memory.gb)}는 ${firstBelow.label}의 ${firstBelow.memory === "below-minimum" ? "최소" : "권장"} ${amount(firstBelow.memory === "below-minimum" ? firstBelow.minGb : firstBelow.recommendedGb)}보다 작습니다. 아래에서 용량별 차이를 비교하세요.`
        : a.memory.checkedApps
          ? `현재 ${amount(capacities.memory.gb)}는 연결한 app의 RAM 수치 이상입니다. 동시 실행과 실제 프로젝트 조건은 추가 확인이 필요합니다.`
          : "쓰는 app의 요구 사양부터 연결하세요. 확인하지 못한 수치를 대신 넣지 않습니다.";
    const overview = h(
      "section",
      { class: "purchase-review-overview" },
      h("h3", {}, profileLabel(ctx)),
      h("p", {}, finding),
      h(
        "button",
        {
          class: "btn text",
          type: "button",
          onclick: () => {
            review.close();
            profile.open();
          },
        },
        "작업 변경",
      ),
    );
    overview.dataset.status = a.decision;
    const evidence = h(
      "section",
      { class: "purchase-evidence" },
      h("h3", {}, "app별 공식 요구 사양"),
      h(
        "p",
        { class: "purchase-note" },
        "최소는 제작사의 실행 하한, 권장은 제작사가 권하는 기준입니다. 실제 작업 조건은 더 확인해야 합니다.",
      ),
    );
    if (!a.rows.length)
      evidence.append(
        h("p", {}, "쓰는 app을 선택하면 해당 제작사의 조건을 연결합니다."),
      );
    for (const row of a.rows) {
      const item = h(
        "article",
        { class: "purchase-evidence-row", "data-app": row.id },
        h("h4", {}, row.label),
        h(
          "p",
          { class: "purchase-evidence-result" },
          row.compatibility === "unsupported"
            ? "MacBook 공식 지원 안 됨"
            : MEMORY_TEXT[row.memory],
        ),
      );
      if (row.source)
        item.append(
          h(
            "p",
            {},
            row.compatibility === "unsupported"
              ? row.os
              : `${row.minGb === null ? "최소 RAM 미명시" : `최소 RAM ${amount(row.minGb)}`} · ${row.recommendedGb === null ? "권장 RAM 미명시" : `권장 RAM ${amount(row.recommendedGb)}`}`,
          ),
          h("p", { class: "purchase-note" }, row.note),
          h(
            "details",
            {},
            h("summary", {}, "적용 버전과 출처"),
            h("p", {}, row.version),
            h("p", {}, row.os),
            h(
              "p",
              {},
              row.diskFreeGb === null
                ? "이 자료에서 설치 여유 공간 수치를 연결하지 않았습니다."
                : `문서의 최소 디스크 여유 ${amount(row.diskFreeGb)} · 실제 설치 용량이나 내 파일의 양이 아닙니다.`,
            ),
            h(
              "p",
              {},
              external(row.source.url, `${row.source.publisher} 공식 문서 ↗`),
              ` · ${row.source.checkedAt} 확인 · ${row.source.section}`,
            ),
          ),
        );
      else
        item.append(
          h(
            "p",
            {},
            "공식 요구 사양을 아직 연결하지 못했습니다. 수치를 대신 넣지 않습니다.",
          ),
        );
      evidence.append(item);
    }
    const candidates = h(
      "section",
      { class: "purchase-candidates" },
      h("h3", {}, "같은 모델 · 메모리 후보"),
      h(
        "p",
        { class: "purchase-note" },
        `${mac.model.label} · SSD ${capacityLabel(capacities.storage.gb)} 고정. 용량에 따라 칩이 달라질 수 있습니다.`,
      ),
    );
    const list = h("div", { class: "purchase-candidate-list" });
    for (const row of memoryCandidates(mac, picks)) {
      const check = assess(row.memory.gb),
        current =
          row.picks.memory === picks.memory && row.picks.chip === picks.chip;
      const status = check.blocked.length
        ? "app 실행 환경 불일치"
        : {
            "below-minimum": "최소 수치 미만",
            "below-recommended": "권장 수치 미만",
            "numbers-met": "확인한 RAM 수치 이상",
            unknown: "RAM 요구량 미확인",
          }[check.memory.state];
      list.append(
        h(
          "article",
          { class: "purchase-candidate", "data-selected": String(current) },
          h("h4", { tabindex: -1 }, amount(row.memory.gb)),
          h("p", { class: "purchase-candidate-status" }, status),
          h(
            "p",
            { class: "purchase-note" },
            row.chip.label,
            row.chipChanged ? " · 칩도 변경" : "",
          ),
          h(
            "button",
            {
              class: "btn",
              type: "button",
              disabled: current || check.blocked.length > 0,
              onclick: () => {
                onChoose(row.picks);
                body
                  .querySelector('[data-selected="true"] h4')
                  ?.focus({ preventScroll: true });
              },
            },
            check.blocked.length
              ? "지원 환경 불일치"
              : current
                ? "현재 선택"
                : "이 구성 선택",
          ),
        ),
      );
    }
    candidates.append(
      list,
      h(
        "p",
        { class: "purchase-note" },
        "app별 최소·권장 수치를 합산하지 않습니다. 숫자가 같거나 커도 여러 app의 동시 실행과 프로젝트 성능을 보장하지 않습니다.",
      ),
    );
    const storageInfo = h(
      "section",
      { class: "purchase-storage-review" },
      h("h3", {}, "저장할 파일과 SSD"),
      h(
        "p",
        {},
        a.storage.filesGb === null
          ? "보관할 파일 용량을 아직 입력하지 않았습니다."
          : `직접 입력한 파일 ${amount(a.storage.filesGb)} / 명목 SSD ${capacityLabel(capacities.storage.gb)}`,
      ),
      h(
        "p",
        { class: "purchase-note" },
        "운영체제·설치 app·업데이트·캐시 공간을 더 확인해야 합니다. 제조사가 표기한 SSD 용량 전체를 파일 보관에 쓸 수 있는 것은 아닙니다.",
      ),
    );
    const unchecked = h(
      "section",
      { class: "purchase-unverified" },
      h("h3", {}, "구매 전에 더 확인할 것"),
      h(
        "ul",
        {},
        a.unverified.map((x) => h("li", {}, x)),
      ),
      h(
        "p",
        {},
        external(mac.source.url, "Apple 제품 사양 ↗"),
        ` · ${mac.source.checkedAt} 확인`,
      ),
    );
    body.replaceChildren(
      overview,
      evidence,
      candidates,
      storageInfo,
      unchecked,
      h(
        "div",
        { class: "purchase-dialog-actions" },
        h(
          "button",
          {
            type: "button",
            class: "btn",
            onclick: () => {
              try {
                includeCurrentCandidate(ctx, {
                  modelId: mac.catalogEntry.id,
                  picks: getPicks(),
                });
                review.close();
                location.hash = "#/decision";
              } catch (e) {
                toast(e.message);
              }
            },
          },
          "모델·예산까지 비교",
        ),
        h(
          "a",
          {
            class: "btn",
            href: "#/studio/memory",
            onclick: () => review.close(),
          },
          "메모리 차이 체험",
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn primary",
            onclick: () => review.close(),
          },
          "구성 화면으로",
        ),
      ),
    );
    const actions = body.querySelector(".purchase-dialog-actions");
    overview.after(actions);
    actions.querySelector("button").classList.add("primary");
    actions.querySelector("button:last-child").classList.remove("primary");
  }
  return {
    element,
    dialogs: [profile.dialog, review, impact.dialog],
    update,
    destroy: () => {
      document.removeEventListener("pointerdown", closeOutside);
      impact.destroy();
      profile.destroy();
      if (review.open) review.close();
      if (impact.dialog.open) impact.dialog.close();
    },
  };
}
