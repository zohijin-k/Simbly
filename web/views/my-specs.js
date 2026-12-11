import {
  profileLabel,
  selectionProfile,
  createWorkProfile,
} from "../components/work-profile.js";
import { personalSpecificationBlock } from "../components/personal-specification.js?v=20261209-workload";
import { h } from "../ui.js";
import { summaryBlock as demoSummaryBlock } from "./compare.js";

// 작업과 기준: the work summary and experience criteria. The research simulation records below them load
// through the research entry when their section is explicitly opened.
export function renderMySpecs(root, ctx) {
  const body = h("div", { class: "c-spec-doc-wrap spec-doc-wrap" });
  let researchShown = false;
  async function showResearch() {
    if (researchShown) return;
    if (!ctx.renderResearchRecords) { ctx.openResearchRecords(); return; }
    researchShown = true;
    body.replaceChildren(h("p", { class: "c-text--small c-text--muted muted" }, "연구 기록을 불러오는 중입니다."));
    try {
      await ctx.renderResearchRecords(body);
    } catch (e) {
      researchShown = false;
      // A failed module import stays failed until the page reloads, so the retry reloads the page.
      body.replaceChildren(
        h("p", { class: "error" }, `연구 기록을 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요. (${e.message ?? e})`),
        h("button", { type: "button", class: "c-button", onclick: () => location.reload() }, "다시 시도"),
      );
    }
  }
  const workName = h("p", { class: "s-my-specs__records-work-name" });
  const fileNote = h("p", { class: "s-my-specs__records-file-note" });
  const work = createWorkProfile(ctx, { onApply: () => drawWork() });
  function drawWork() {
    const p = selectionProfile(ctx);
    const chosen = Boolean(p.apps.length || p.otherApp);
    workName.textContent = profileLabel(ctx);
    fileNote.textContent =
      p.filesGb === null
        ? chosen
          ? "보관할 파일 용량 미입력"
          : "쓰는 app을 고르면 공식 최소·권장 메모리와 대조합니다"
        : `직접 입력한 파일 ${p.filesGb}GB`;
    work.button.className = `c-button ${chosen ? "c-button--text text" : "c-button--primary"} c-work-profile-button work-profile-button`;
  }
  root.append(
    h(
      "section",
      { class: "l-page page s-my-specs__records-page records-page" },
      h(
        "header",
        { class: "s-my-specs__records-heading" },
        h("h1", {}, "작업과 기준"),
        h(
          "p",
          { class: "c-lede" },
          "체험에서 정한 기준과 내 작업을 다시 확인합니다.",
        ),
      ),
      h(
        "div",
        { class: "s-my-specs__records-overview" },
        h(
          "section",
          { class: "s-my-specs__purchase-profile-record" },
          h("h2", {}, "내 작업"),
          workName,
          fileNote,
          h(
            "div",
            { class: "s-my-specs__records-profile-actions" },
            work.button,
          ),
          h(
            "p",
            { class: "s-my-specs__records-local-note" },
            "이 브라우저에 저장된 기록입니다.",
          ),
        ),
        personalSpecificationBlock(ctx),
      ),
      h(
        "div",
        { class: "s-my-specs__svc-myspecs", "data-section": "demo1" },
        demoSummaryBlock(ctx, { currentPage: "my-specs" }),
      ),
      h(
        "details",
        { class: "l-tool-advanced s-my-specs__research-goals research-goals" },
        h("summary", {}, "연구 시뮬레이션 기록"),
        h(
          "p",
          { class: "c-text--small c-text--muted muted" },
          "실측 기반 연구 기록입니다. 위의 가상 체험 기준과 별도로 보관됩니다.",
        ),
        body,
      ),
    ),
  );
  root.querySelector(".s-my-specs__records-page").append(work.dialog);
  const research = root.querySelector(".s-my-specs__research-goals");
  research.addEventListener("toggle", () => {
    if (research.open) showResearch();
  });
  if (ctx.researchRecordsRequested) research.open = true;
  if (research.open) showResearch();
  drawWork();
}
