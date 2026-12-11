// Shared pieces of the Service Phase 1 screens (Starter, Explore, Studio, Compare, MacBook guide).
import { h, evTag } from "../ui.js";
import { save } from "../store/index.js";

export const EXP = {
  cpu: {
    label: "CPU",
    title: "처리 속도",
    q: "같은 작업을 얼마나 빨리 끝내나",
    spec: "칩 · CPU 코어",
    next: "gpu",
  },
  gpu: {
    label: "GPU",
    title: "화면 움직임",
    q: "화면이 얼마나 부드럽고 즉각적으로 움직이나",
    spec: "칩 · GPU 코어",
    next: "memory",
  },
  memory: {
    label: "Memory",
    title: "메모리",
    q: "동시에 얼마나 많이 열어 둘 수 있나",
    spec: "통합 메모리",
    next: "storage",
  },
  storage: {
    label: "Storage",
    title: "저장 공간",
    q: "얼마나 담고, 얼마나 빨리 옮기나",
    spec: "SSD 저장 용량",
    next: null,
  },
};

/** @param {{state:{service:import("../../engine/service/types.d.ts").ServiceState}}} ctx */
export const sv = (ctx) => ctx.state.service;

// The experience journey: memory → CPU → GPU → storage → 작업과 기준. Every experience saves the moment the user
// picks (a capacity, a time, a side), and one line then shows "저장됨" and the next unsaved step.
const STEP_NAME = { memory: "메모리", cpu: "CPU", gpu: "GPU", storage: "저장 공간" };
const JOURNEY = Object.keys(STEP_NAME);
function nextStep(ctx, current) {
  const choices = sv(ctx).choices ?? {};
  const i = JOURNEY.indexOf(current);
  const order = i < 0 ? JOURNEY : [...JOURNEY.slice(i + 1), ...JOURNEY.slice(0, i)];
  const id = order.find((x) => !choices[x]);
  return id
    ? { href: `#/studio/${id}`, label: `다음: ${STEP_NAME[id]} 체험 →` }
    : { href: "#/my-specs", label: "작업과 기준 보기 →" };
}
export function journeyStep(ctx, exp) {
  const el = /** @type {HTMLParagraphElement & {update:(saved:boolean)=>void}} */ (h("p", { class: "c-journey-step journey-step", role: "status", "data-saved": "false" }));
  el.update = (saved) => {
    el.dataset.saved = String(Boolean(saved));
    // Before a pick the line stays empty at its full height, so nothing moves when "저장됨" · next step appear.
    if (!saved) {
      el.replaceChildren();
    } else {
      const next = nextStep(ctx, exp);
      el.replaceChildren(
        h("span", { class: "c-journey-step-state" }, "저장됨"),
        h(
          "a",
          {
            href: next.href,
            "data-action": "to-next",
          },
          next.label,
        ),
      );
    }
  };
  return el;
}

export function markVisited(ctx, id) {
  if (!sv(ctx).visited.includes(id)) sv(ctx).visited.push(id);
  save();
}

/** Always-visible statement that the conditions are virtual. */
export function virtualBanner(text) {
  return h(
    "p",
    { class: "c-svc-virtual", "data-virtual": "true" },
    h("span", { class: "c-example-label" }, "가상 예시"),
    " · ",
    text,
  );
}

export function expTabs(current, base = "#/studio/") {
  return h(
    "nav",
    { class: "l-svc-tabs", "aria-label": "체험 선택" },
    Object.entries(EXP).map(([id, e]) =>
      h(
        "a",
        {
          href: base + id,
          "data-exp": id,
          "aria-current": id === current ? "page" : null,
        },
        h("span", { class: "c-svc-tab-k" }, e.label),
        h("span", { class: "c-svc-tab-t" }, e.title),
      ),
    ),
  );
}

/**
 * "이 정도면 충분해요" — the user's own threshold. options: [{ value, label }]. value compared with sameValue.
 */
export function enoughPicker({
  name,
  legend = "체험에서 선호한 기준",
  options,
  value,
  confirmed = undefined,
  onPick,
  journey = null,
  same = (a, b) => JSON.stringify(a) === JSON.stringify(b),
}) {
  const box = h("fieldset", { class: "c-svc-enough", "data-enough": name });
  box.append(h("legend", {}, legend));
  const row = h("div", { class: "c-svc-enough-row" });
  options.forEach((o, i) => {
    const id = `enough-${name}-${i}`;
    const input = h("input", {
      type: "radio",
      name: `enough-${name}`,
      id,
      "data-value": JSON.stringify(o.value),
      checked: value !== undefined && value !== null && same(o.value, value),
    });
    // click, not change: picking the option that is already shown (a default capacity) also saves it.
    input.addEventListener("click", () => {
      onPick(o.value);
      const current = document.querySelector(`[data-enough="${name}"]`);
      if (!input.isConnected)
        [...(current?.querySelectorAll("input") ?? [])]
          .find((x) => x.dataset.value === JSON.stringify(o.value))
          ?.focus({ preventScroll: true });
      current?.querySelector(".c-decision-outcome")?.removeAttribute("hidden");
      /** @type {HTMLElement & {update?:(saved:boolean)=>void}} */ (current?.querySelector(".c-journey-step"))?.update?.(true);
    });
    row.append(
      h(
        "label",
        { for: id, class: "c-svc-enough-opt" },
        input,
        h("span", {}, o.label),
      ),
    );
  });
  const hasChoice = options.some(
    (o) => value !== undefined && value !== null && same(o.value, value),
  );
  if (journey) {
    const step = journeyStep(journey.ctx, journey.exp);
    step.update(confirmed ?? hasChoice);
    box.append(row, step);
    return box;
  }
  box.append(
    row,
    h(
      "div",
      {
        class: "c-decision-outcome",
        hidden: !(confirmed ?? hasChoice),
        role: "status",
      },
      h("span", {}, "저장됨"),
      h("a", { href: "#/my-specs" }, "작업과 기준 보기 →"),
    ),
  );
  return box;
}

export function nextLinks(id, ctx = null) {
  const n = EXP[id].next;
  return h(
    "div",
    { class: "l-actions c-svc-next" },
    h(
      "a",
      {
        class: "c-button c-button--primary",
        href: `#/compare/${id}`,
        "data-action": "to-compare",
      },
      "차이 자세히 보기",
    ),
    n
      ? h(
          "a",
          { class: "c-button", href: `#/studio/${n}`, "data-action": "next-exp" },
          `${EXP[n].title}도 살펴보기 →`,
        )
      : h(
          "a",
          { class: "c-button", href: "#/my-specs", "data-action": "to-records" },
          "작업과 기준 보기 →",
        ),
  );
}

export const num = (x, d = 2) =>
  x === null || x === undefined ? "—" : Number(x).toFixed(d);
export const gb = (x) =>
  x === null || x === undefined ? "—" : `${+Number(x).toFixed(2)}GB`;
export const mbps = (x) => `${x.toLocaleString("en-US")} MB/s`;
export const mult = (m) => `${+m.toFixed(1)}배`;

/** Build the 'Illustrative' scope list for an experience from the config records. */
export function evidenceList(ctx, ids, extra = [], { inline = false } = {}) {
  return h(
    inline ? "section" : "details",
    { class: inline ? "c-experience-evidence" : "c-explain", "data-section": "evidence" },
    h(inline ? "h3" : "summary", {}, "계산 기준과 출처"),
    h(
      "ul",
      {},
      ids.map((id) => {
        const r = ctx.svc.registry.get(id);
        return h(
          "li",
          { "data-record": id },
          evTag(r.class),
          " ",
          r.description,
          h("br"),
          h("span", { class: "c-text--small c-text--muted muted" }, r.scope),
        );
      }),
      extra.map((x) => h("li", {}, x)),
    ),
  );
}

export function memoryCapacities(ctx) {
  const focus = sv(ctx).memory.focusCap;
  return [
    ...new Set([
      ...ctx.svc.memory.capacities,
      ...(Number.isFinite(focus) && focus > 0 ? [focus] : []),
    ]),
  ].sort((a, b) => a - b);
}

/**
 * "작동 원리" toggle for the CPU and GPU experiences: shows the engine's own timeline in place of part of the
 * scene (same box, so nothing moves). Session-only, like the scene choice; pressed state by colour, fixed label.
 */
export function howItWorksToggle({ on = false, onChange }) {
  const button = h(
    "button",
    {
      type: "button",
      class: "c-button c-button--text text c-how-toggle how-toggle",
      "aria-pressed": String(on),
      "data-action": "how-it-works",
      onclick: () => {
        const next = button.getAttribute("aria-pressed") !== "true";
        button.setAttribute("aria-pressed", String(next));
        onChange(next);
      },
    },
    "작동 원리",
  );
  return button;
}
