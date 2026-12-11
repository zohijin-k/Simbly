import { arrangeGpuExperience } from "./gpu-layout.js";
import { specGuide } from "../components/spec-guide.js";
import { experienceDialog } from "./experience-dialog.js";
import { h } from "../ui.js";
// One bounded work surface. Existing controls, engine references and handlers are reused.
const experienceClass = { storage: "s-storage__workbench", gpu: "s-gpu__workbench", cpu: "s-cpu__workbench" };

export function arrangeExperience(page, id) {
  if (id === "memory") return;
  if (id === "gpu") return arrangeGpuExperience(page);
  const heading = page.querySelector(".l-studio-head");
  const card = h("div", {
    class: `l-experience-layout l-work-card ${experienceClass[id] ?? `experience-${id}`}`,
  });
  const visual = h("section", {
    class: "l-experience-visual",
    "aria-label": "체험과 결과",
    tabindex: -1,
  });
  const config = h("section", {
    class: "l-experience-config",
    "aria-label": "작업과 비교 조건",
    tabindex: -1,
  });
  const footer = h("div", { class: "l-work-card-footer" });
  const scope = page.querySelector(":scope > .c-svc-virtual");
  heading.after(card);
  card.append(visual, config);
  const deck = page.querySelector(".l-studio-control-deck");
  if (id === "storage") {
    const old = page.querySelector(".s-storage__layout");
    const files = old.querySelector('[aria-label="파일 추가"]'),
      fill = old.querySelector('[data-stage="storage-fill"]');
    const move = page.querySelector('[data-stage="storage-move"]'),
      // studio.js may already have grouped the controls into a deck.
      controls = page.querySelector(
        ":scope > .l-controls, :scope > .l-studio-control-deck > .l-controls",
      );
    const decisions = page.querySelector(".s-storage__decisions");
    const capacity = decisions.querySelector(
      '[data-enough="storage-cap"]',
    ).parentElement;
    const speed = decisions.querySelector(
      '[data-enough="storage-speed"]',
    ).parentElement;
    const fillPane = h(
      "div",
      {
        class: "s-storage__mode-pane",
        id: "storage-fill-pane",
        role: "tabpanel",
        "aria-labelledby": "storage-fill-tab",
      },
      fill,
    );
    const copyPane = h(
      "div",
      {
        class: "s-storage__mode-pane",
        id: "storage-copy-pane",
        role: "tabpanel",
        "aria-labelledby": "storage-copy-tab",
        hidden: true,
      },
      move,
    );
    const fillConfig = h(
      "div",
      { class: "s-storage__config-pane" },
      h("h2", {}, "저장할 파일"),
      files,
    );
    const copyConfig = h(
      "div",
      { class: "s-storage__config-pane", hidden: true },
      h("h2", {}, "옮길 파일"),
      controls,
    );
    // Both tabs end with the same card shape: capacity for filling, copy time for moving.
    const copyFooter = h(
      "div",
      { class: "s-storage__mode-footer", hidden: true },
      speed,
    );
    const fillFooter = h("div", { class: "s-storage__mode-footer" }, capacity);
    const note = page.querySelector("[data-copy-note]");
    const fillDetails = h(
      "div",
      { class: "c-experience-storage-details" },
      fill.querySelector(".s-storage__capacity-detail"),
      page.querySelector('[data-section="units"]'),
    );
    // The copy runs in the card; the details keep the finished times and why capacity does not change them.
    const copyDetails = h(
      "section",
      { class: "experience-result-slot storage-speed-detail", hidden: true },
      h("h3", {}, "전송 속도 비교"),
      h(
        "p",
        { class: "c-text--small c-text--muted muted" },
        "전송 속도는 저장 용량과 별개입니다. 같은 파일도 저장장치와 연결 방식의 속도에 따라 옮기는 시간이 달라집니다. 이 속도는 가상 예시입니다.",
      ),
      note,
      page.querySelector('[data-result="storage"]'),
      h("p", { class: "c-experience-result-placeholder" }, "복사를 마치면 전송 속도별 완료 시간이 여기에 표시됩니다."),
    );
    const evidence = experienceDialog(
      { id: "storage-evidence", title: "저장 공간 비교 근거", label: "용량과 근거" },
      fillDetails,
      copyDetails,
      page.querySelector('[data-section="evidence"]'),
      specGuide("storage", { inline: true }),
      page.querySelector(".c-svc-next"),
    );
    const tabs = h("div", {
      class: "l-work-card-tabs s-storage__mode-switch",
      role: "tablist",
      "aria-label": "저장 공간 체험",
    });
    const buttons = [];
    function select(index) {
      [fillPane, copyPane].forEach((el, i) => (el.hidden = i !== index));
      [fillConfig, copyConfig].forEach((el, i) => (el.hidden = i !== index));
      [fillFooter, copyFooter].forEach((el, i) => (el.hidden = i !== index));
      fillDetails.hidden = index !== 0;
      copyDetails.hidden = index !== 1;
      evidence.button.textContent = index ? "전송 속도와 근거" : "용량과 근거";
      buttons.forEach((b, i) => {
        b.setAttribute("aria-selected", String(i === index));
        b.tabIndex = i === index ? 0 : -1;
      });
    }
    for (const [i, label] of ["파일 담기", "파일 옮기기"].entries()) {
      const b = h(
        "button",
        {
          type: "button",
          id: i === 0 ? "storage-fill-tab" : "storage-copy-tab",
          role: "tab",
          "aria-controls": i === 0 ? "storage-fill-pane" : "storage-copy-pane",
          "aria-selected": String(i === 0),
          tabindex: i === 0 ? 0 : -1,
          onclick: () => select(i),
        },
        label,
      );
      b.addEventListener("keydown", (e) => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
          e.preventDefault();
          const n = e.key === "Home" ? 0 : e.key === "End" ? 1 : 1 - i;
          select(n);
          buttons[n].focus();
        }
      });
      buttons.push(b);
      tabs.append(b);
    }
    // Like the CPU and GPU switches, the mode switch opens the right column, so every card starts on one line.
    visual.append(fillPane, copyPane);
    footer.append(fillFooter, copyFooter);
    config.append(tabs, fillConfig, copyConfig, footer);
    // Like CPU and GPU, detail links sit below the card so both card columns end on one line.
    card.append(
      h("div", { class: "c-experience-detail-actions" }, evidence.button, evidence.dialog),
    );
    old.remove();
    decisions.remove();
    deck?.remove();
    page.querySelectorAll(":scope > .svc-step").forEach((el) => el.remove());
  } else {
    config.append(deck ?? page.querySelector(":scope > .l-controls"));
    const transport =
      deck?.querySelector(".c-transport") ?? page.querySelector(":scope > .c-transport");
    const reset = transport.querySelector('[data-action="reset"]');
    reset.classList.add("c-button--text", "text");
    footer.append(
      transport,
      page.querySelector(":scope > .c-experience-criterion"),
      reset,
    );
    config.append(footer);
    card.append(page.querySelector(":scope > .c-experience-detail-actions"));
    visual.append(page.querySelector(':scope > [data-stage="cpu"]'));
  }
  if (scope) {
    scope.classList.add("l-work-card-scope");
    card.append(scope);
  }
}
