// MacBook Configuration Guide: the first real buying scenario. Explains each option group of one model
// (official source + check date), lets the user pick, and links each group to the related experience.
// Product facts are never converted into performance: picking 24GB does not make anything faster.
import { h, evTag, toast } from "../../ui.js";
import { save } from "../../store.js";
import { EXP, sv } from "./common.js";
import { summaryBlock } from "./compare.js";

/** Open the related experience with the picked option in focus (capacity facts only; no performance values). */
function openExperience(ctx, groupId, expId, option) {
  const s = sv(ctx);
  if (expId === "memory" && option?.gb) s.memory.focusCap = option.gb;
  if (expId === "storage" && option?.gb) {
    s.storage.extraCap = ctx.svc.storage.capacitiesGb.includes(option.gb) ? null : option.gb;
    s.storage.capacityGb = option.gb;
  }
  save();
  location.hash = `#/studio/${expId}`;
}

export function renderMacGuide(root, ctx) {
  const mac = ctx.mac;
  const picks = sv(ctx).mac.picks;
  const sumSlot = h("div");
  const drawSummary = () => sumSlot.replaceChildren(summaryBlock(ctx, { compact: true }));

  const step = (g, i) => {
    const opts = h("div", { class: "mac-opts", role: "radiogroup", "aria-label": g.label });
    const redrawOpts = () => {
      for (const b of opts.children) {
        const on = b.dataset.option === picks[g.id];
        b.classList.toggle("on", on);
        b.setAttribute("aria-checked", String(on));
      }
    };
    for (const o of g.options)
      opts.append(
        h(
          "button",
          {
            type: "button",
            role: "radio",
            class: "mac-opt",
            "data-option": o.id,
            "aria-checked": "false",
            onclick: () => {
              picks[g.id] = o.id;
              save();
              redrawOpts();
              drawSummary();
              toast(`${g.label}: ${o.label}`);
            },
          },
          h("span", { class: "mac-opt-l" }, o.label),
          o.base ? h("span", { class: "small muted" }, "기본") : null,
        ),
      );
    redrawOpts();
    const picked = () => g.options.find((o) => o.id === picks[g.id]) ?? null;
    return h(
      "section",
      { class: "mac-step", "data-group": g.id },
      h("div", { class: "mac-num", "aria-hidden": "true" }, String(i + 1)),
      h(
        "div",
        { class: "mac-main" },
        h("h2", {}, g.label),
        h("p", { class: "mac-q" }, g.question),
        h("p", {}, g.meaning),
        opts,
        g.pairingNote ? h("p", { class: "small muted" }, g.pairingNote) : null,
        h("ul", { class: "mac-facts small" }, g.facts.map((f) => h("li", {}, f))),
        h(
          "div",
          { class: "mac-links" },
          g.experiences.map((e) =>
            h(
              "button",
              { type: "button", class: "btn", "data-action": "mac-exp", "data-exp": e.id, onclick: () => openExperience(ctx, g.id, e.id, picked()) },
              `${EXP[e.id].label} 체험: ${e.why} →`,
            ),
          ),
        ),
        h("p", { class: "mac-not small", "data-not-linked": g.id }, evTag("Unknown", "연결하지 않음"), " ", g.notLinked),
      ),
    );
  };

  root.append(
    h(
      "section",
      { class: "page svc-mac" },
      h(
        "div",
        { class: "studio-head" },
        h("h1", {}, "MacBook 구성 가이드"),
        h("p", { class: "lede" }, `${mac.model.label}를 구성할 때 고르는 세 가지 항목이 무엇을 뜻하는지 보고, 관련된 차이를 직접 체험해 보세요. 정답을 정해 주지 않습니다. 내 선택 기준을 찾는 것이 목표입니다.`),
      ),
      h(
        "p",
        { class: "mac-source small", "data-source": mac.source.url },
        "판매 구성 옵션 출처: ",
        h("a", { href: mac.source.url, rel: "noopener noreferrer", target: "_blank" }, `${mac.source.publisher} · ${mac.source.title}`),
        ` · ${mac.source.checkedAt} 확인 · ${mac.source.pageDate}. ${mac.source.note} 가격은 제공하지 않습니다.`,
      ),
      h("p", { class: "notice" }, "옵션은 실제 제품 사양입니다. 체험의 성능 조건(1.0x·30 fps·500 MB/s 등)은 가상 값이며 이 옵션의 성능이 아닙니다. 둘을 자동으로 연결하지 않습니다."),
      mac.groups.map(step),
      sumSlot,
      h("div", { class: "actions" }, h("a", { class: "btn primary", href: "#/compare", "data-action": "to-compare" }, "Compare에서 내 기준 정리하기"), h("a", { class: "btn", href: "#/explore" }, "사양 용어 더 보기")),
    ),
  );
  drawSummary();
}
