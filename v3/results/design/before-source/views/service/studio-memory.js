// Memory Experience Studio: open / close virtual programs, add work data, edit their demand,
// and see the same total demand against 16GB · 24GB · 32GB. No real memory is allocated.
import { openProgram, closeProgram, addData, removeData, setDemand, demandOf, memoryDemand, emptyWorkspace } from "../../../engine/index.mjs";
import { h, toast, fill } from "../../ui.js";
import { save } from "../../store.js";
import { createCapacityBars, segLegend } from "../../components/service/capacity-bars.js";
import { sv, virtualBanner, enoughPicker, nextLinks, evidenceList, gb } from "./common.js";
import { memoryRows } from "./rows.js";

const PRESETS = {
  office: { label: "사무 작업", open: ["browser", "messenger", "docs", "music"], data: [] },
  photo: { label: "사진 작업", open: ["browser", "messenger", "photo"], data: ["photos50"] },
  video: { label: "영상 편집 + 브라우저", open: ["browser", "video"], data: ["clip4k"] },
  dev: { label: "개발 + 가상 머신", open: ["browser", "code", "vm"], data: ["bigproject"] },
};

export function memoryStudio(page, ctx) {
  const st = sv(ctx).memory;
  const m = ctx.svc.memory;
  const stage = h("div", { class: "svc-stage", "data-stage": "memory" });
  const totalLine = h("p", { class: "svc-total", "aria-live": "polite", "data-total": "" });
  const legend = h("div");
  const shelf = h("div", { class: "mem-shelf" });
  const enoughSlot = h("div");
  const bars = createCapacityBars(stage, { ariaLabel: "메모리 용량별 수용 여부" });
  stage.append(totalLine, legend);

  const ws = () => st.workspace;
  const set = (next) => {
    st.workspace = next;
    save();
    draw();
  };

  function draw() {
    const { cmp, rows, segments } = memoryRows(ctx, ws(), m.capacities, st.focusCap);
    bars.update(rows);
    legend.replaceChildren(segLegend(segments));
    fill(
      totalLine,
      h("strong", {}, `지금 필요한 메모리 ${gb(cmp.totalGb)}`),
      " · ",
      cmp.smallestFitting ? `${cmp.smallestFitting}GB부터 모두 들어갑니다.` : `${m.capacities.at(-1)}GB로도 모두 들어가지 않습니다.`,
      st.focusCap ? h("span", { class: "small muted", "data-focus": String(st.focusCap) }, ` · MacBook 가이드에서 고른 ${st.focusCap}GB를 강조했습니다`) : null,
    );
    drawShelf();
    drawEnough(cmp);
    window.__simbly = { ...(window.__simbly ?? {}), memory: () => ({ workspace: structuredClone(ws()), total: cmp.totalGb, rows: cmp.rows.map((r) => ({ cap: r.capacityGb, fits: r.fits, remaining: r.remainingGb.value, over: r.overGb.value })) }) };
  }

  function demandInput(id, label) {
    const input = h("input", { type: "number", min: m.demandRange[0], max: m.demandRange[1], step: 0.1, value: String(demandOf(ctx.svc, id, ws().overrides)), "aria-label": `${label} 메모리 수요 (GB)`, "data-demand": id });
    input.addEventListener("change", () => {
      try {
        set(setDemand(ctx.svc, ws(), id, Number(input.value)));
      } catch {
        toast(`${m.demandRange[0]}–${m.demandRange[1]}GB 사이로 입력하세요.`);
        input.value = String(demandOf(ctx.svc, id, ws().overrides));
      }
    });
    return h("label", { class: "mem-gb" }, input, h("span", { class: "small muted" }, "GB"));
  }

  function drawShelf() {
    const open = new Set(ws().open);
    const counts = {};
    for (const d of ws().data) counts[d] = (counts[d] ?? 0) + 1;
    shelf.replaceChildren(
      h(
        "section",
        { class: "mem-col" },
        h("h2", {}, "프로그램"),
        h(
          "ul",
          { class: "mem-list" },
          m.programs.map((p) =>
            h(
              "li",
              { class: open.has(p.id) ? "on" : "", "data-program": p.id },
              h(
                "button",
                { type: "button", class: `btn ${open.has(p.id) ? "on" : ""}`, "aria-pressed": String(open.has(p.id)), "data-action": open.has(p.id) ? "close" : "open", onclick: () => set(open.has(p.id) ? closeProgram(ctx.svc, ws(), p.id) : openProgram(ws(), p.id)) },
                open.has(p.id) ? "종료" : "실행",
              ),
              h("span", { class: "mem-name" }, p.label),
              demandInput(p.id, p.label),
            ),
          ),
        ),
      ),
      h(
        "section",
        { class: "mem-col" },
        h("h2", {}, "작업 데이터"),
        h(
          "ul",
          { class: "mem-list" },
          m.data.map((d) => {
            const prog = m.programs.find((p) => p.id === d.program);
            return h(
              "li",
              { "data-data": d.id },
              h("button", { type: "button", class: "btn", "data-action": "add-data", "aria-label": `${d.label} 추가`, onclick: () => set(addData(ctx.svc, ws(), d.id)) }, "+"),
              h("button", { type: "button", class: "btn", "data-action": "remove-data", "aria-label": `${d.label} 하나 빼기`, disabled: !counts[d.id], onclick: () => set(removeData(ws(), d.id)) }, "−"),
              h("span", { class: "mem-name" }, d.label, h("span", { class: "small muted" }, ` · ${prog.label.replace(/ \(.*\)/, "")}에서 열림${counts[d.id] ? ` · ${counts[d.id]}개` : ""}`)),
              demandInput(d.id, d.label),
            );
          }),
        ),
        h("p", { class: "small muted" }, "작업 데이터를 추가하면 그 데이터를 여는 프로그램이 함께 실행됩니다. 프로그램을 종료하면 그 데이터도 닫힙니다."),
      ),
    );
  }

  function drawEnough(cmp) {
    const choice = sv(ctx).choices.memory;
    enoughSlot.replaceChildren(
      enoughPicker({
        name: "memory",
        legend: "지금 작업 조합이라면 어느 용량이면 충분하다고 느끼나요?",
        options: cmp.rows.map((r) => ({ value: r.capacityGb, label: `${r.capacityGb}GB · ${r.fits ? `남은 ${gb(r.remainingGb.value)}` : `${gb(r.overGb.value)} 초과`}` })),
        value: choice?.capacityGb ?? null,
        onPick: (cap) => {
          sv(ctx).choices.memory = { capacityGb: cap, workspace: structuredClone(ws()) };
          save();
          toast(`Memory: 이 작업 조합(${gb(memoryDemand(ctx.svc, ws()).total)})에 ${cap}GB를 내 기준으로 남겼습니다.`);
        },
      }),
    );
  }

  page.append(
    h("div", { class: "studio-head" }, h("h1", {}, "Memory · 동시 작업 공간"), h("p", { class: "lede" }, "프로그램을 실행하고 작업 데이터를 열어 보세요. 같은 작업 조합이 16GB · 24GB · 32GB에 들어가는지 동시에 보여줍니다.")),
    virtualBanner("프로그램별 메모리 수요는 직접 바꿀 수 있는 예시 값입니다. 실제 사용량은 프로그램 버전·설정·작업에 따라 크게 다릅니다."),
    h(
      "div",
      { class: "actions", role: "group", "aria-label": "작업 조합 예시" },
      h("span", { class: "ctl-label" }, "예시 조합"),
      Object.entries(PRESETS).map(([id, p]) => h("button", { type: "button", class: "btn", "data-preset": id, onclick: () => set({ ...emptyWorkspace(), overrides: ws().overrides, open: [...p.open], data: [...p.data] }) }, p.label)),
      h("button", { type: "button", class: "btn text", "data-action": "clear", onclick: () => set({ ...emptyWorkspace(), overrides: ws().overrides }) }, "모두 종료"),
      h("button", { type: "button", class: "btn text", "data-action": "reset-demands", onclick: () => set({ ...ws(), overrides: {} }) }, "수요 값 처음대로"),
    ),
    stage,
    shelf,
    enoughSlot,
    h("p", { class: "notice", "data-section": "no-prediction" }, "용량을 넘었을 때 실제 컴퓨터는 바로 멈추지 않습니다. 운영체제가 메모리를 압축하거나 저장 장치로 옮기며(스왑) 버팁니다. 그때 얼마나 느려지는지는 검증하지 않았으므로 이 체험은 ‘들어감 / 초과’만 보여줍니다. 실제 메모리는 사용하지 않습니다."),
    evidenceList(ctx, m.evidence, ["메모리 용량을 늘려도 프로그램 자체의 실행 속도는 바꾸지 않습니다. 이 체험은 수용 여부만 계산합니다."]),
    nextLinks("memory"),
  );
  draw();
  return () => delete window.__simbly;
}
