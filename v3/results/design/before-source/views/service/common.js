// Shared pieces of the Service Phase 1 screens (Starter, Explore, Studio, Compare, MacBook guide).
import { h, evTag } from "../../ui.js";
import { save } from "../../store.js";

export const EXP = {
  cpu: { label: "CPU", title: "처리 속도", q: "같은 작업을 얼마나 빨리 끝내나", spec: "칩 · CPU 코어", next: "gpu" },
  gpu: { label: "GPU", title: "화면 움직임", q: "화면이 얼마나 부드럽고 즉각적으로 움직이나", spec: "칩 · GPU 코어", next: "memory" },
  memory: { label: "Memory", title: "동시 작업 공간", q: "동시에 얼마나 많이 열어 둘 수 있나", spec: "통합 메모리", next: "storage" },
  storage: { label: "Storage", title: "저장 공간과 전송 속도", q: "얼마나 담고, 얼마나 빨리 옮기나", spec: "SSD 저장 용량", next: null },
};

export const sv = (ctx) => ctx.state.service;

export function markVisited(ctx, id) {
  if (!sv(ctx).visited.includes(id)) sv(ctx).visited.push(id);
  save();
}

/** Always-visible statement that the conditions are virtual. */
export function virtualBanner(text) {
  return h("p", { class: "svc-virtual", "data-virtual": "true" }, evTag("Illustrative"), " ", h("strong", {}, "가상 조건"), " — ", text);
}

export function expTabs(current, base = "#/studio/") {
  return h(
    "nav",
    { class: "svc-tabs", "aria-label": "체험 선택" },
    Object.entries(EXP).map(([id, e]) => h("a", { href: base + id, "data-exp": id, "aria-current": id === current ? "page" : null }, h("span", { class: "svc-tab-k" }, e.label), h("span", { class: "svc-tab-t" }, e.title))),
  );
}

/**
 * "이 정도면 충분해요" — the user's own threshold. options: [{ value, label }]. value compared with sameValue.
 */
export function enoughPicker({ name, legend = "어느 조건이면 충분하다고 느꼈나요?", options, value, onPick, same = (a, b) => JSON.stringify(a) === JSON.stringify(b) }) {
  const box = h("fieldset", { class: "svc-enough", "data-enough": name });
  box.append(h("legend", {}, legend));
  const row = h("div", { class: "svc-enough-row" });
  options.forEach((o, i) => {
    const id = `enough-${name}-${i}`;
    const input = h("input", { type: "radio", name: `enough-${name}`, id, "data-value": JSON.stringify(o.value), checked: value !== undefined && value !== null && same(o.value, value) });
    input.addEventListener("change", () => onPick(o.value));
    row.append(h("label", { for: id, class: "svc-enough-opt" }, input, h("span", {}, o.label)));
  });
  box.append(row, h("p", { class: "small muted" }, "정답은 없습니다. 내 사용 방식에서 충분하다고 느낀 조건을 고르면 Compare 요약에 남습니다."));
  return box;
}

export function nextLinks(id) {
  const n = EXP[id].next;
  return h(
    "div",
    { class: "actions svc-next" },
    h("a", { class: "btn primary", href: `#/compare/${id}`, "data-action": "to-compare" }, "Compare에서 수치 비교 →"),
    n ? h("a", { class: "btn", href: `#/studio/${n}`, "data-action": "next-exp" }, `다음 체험: ${EXP[n].label} · ${EXP[n].title}`) : h("a", { class: "btn", href: "#/mac", "data-action": "to-mac" }, "MacBook 구성 가이드로"),
  );
}

export const num = (x, d = 2) => (x === null || x === undefined ? "—" : Number(x).toFixed(d));
export const gb = (x) => (x === null || x === undefined ? "—" : `${+Number(x).toFixed(2)}GB`);
export const mbps = (x) => `${x.toLocaleString("en-US")} MB/s`;
export const mult = (m) => `${m.toFixed(1)}x`;

/** Build the 'Illustrative' scope list for an experience from the config records. */
export function evidenceList(ctx, ids, extra = []) {
  return h(
    "details",
    { class: "explain", "data-section": "evidence" },
    h("summary", {}, "이 체험의 근거와 지원 범위"),
    h(
      "ul",
      {},
      ids.map((id) => {
        const r = ctx.svc.registry.get(id);
        return h("li", { "data-record": id }, evTag(r.class), " ", r.description, h("br"), h("span", { class: "small muted" }, r.scope));
      }),
      extra.map((x) => h("li", {}, x)),
    ),
  );
}
