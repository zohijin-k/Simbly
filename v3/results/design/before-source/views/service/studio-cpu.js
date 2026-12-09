// CPU Experience Studio: the same self-made image render on virtual processors (1.0x · 1.5x · 2.0x).
import { cpuComparison } from "../../../engine/index.mjs";
import { h, segmented, transport, toast, evTag } from "../../ui.js";
import { save } from "../../store.js";
import { createRenderLanes } from "../../components/render-lanes.js";
import { sv, virtualBanner, enoughPicker, nextLinks, evidenceList, mult, num } from "./common.js";
import { cpuLaneSpecs, CPU_MODE_TEXT } from "./rows.js";

export function cpuStudio(page, ctx) {
  const st = sv(ctx).cpu;
  const cfg = ctx.svc.cpu;
  const stage = h("div", { class: "svc-stage", "data-stage": "cpu" });
  const resultBox = h("div", { class: "svc-result", "data-result": "cpu", hidden: true });
  const condBox = h("div", { class: "ctl" });
  const runCount = h("span", { class: "small muted", "data-runs": "" });
  let lanes = null;
  let finished = false;

  const sel = () => cfg.multipliers.filter((m) => st.multipliers.includes(m));

  function mount() {
    lanes?.destroy();
    stage.replaceChildren();
    finished = false;
    resultBox.hidden = true;
    lanes = createRenderLanes(stage, { lanes: cpuLaneSpecs(ctx, sel(), st.complexity), modeText: CPU_MODE_TEXT, onFinish });
    ctrl.sync("idle");
    window.__simbly = { ...(window.__simbly ?? {}), cpu: () => ({ complexity: st.complexity, multipliers: sel(), finished, time: lanes.time }) };
  }

  function onFinish() {
    finished = true;
    st.runs += 1;
    runCount.textContent = `실행 ${st.runs}회`;
    save();
    ctrl.sync("done");
    renderResult();
  }

  function renderResult() {
    const cmp = cpuComparison(ctx.svc, { complexity: st.complexity, multipliers: sel() });
    const choice = sv(ctx).choices.cpu;
    resultBox.hidden = false;
    resultBox.replaceChildren(
      h("h2", {}, "결과 — 같은 작업, 다른 처리 속도"),
      h(
        "table",
        { class: "svc-table", "data-table": "cpu" },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "조건"), h("th", { scope: "col" }, "완료 시간"), h("th", { scope: "col" }, "가장 느린 조건 대비"), h("th", { scope: "col" }, "줄어든 시간"), h("th", { scope: "col" }, "근거"))),
        h(
          "tbody",
          {},
          cmp.rows.map((r) =>
            h(
              "tr",
              { "data-mult": String(r.multiplier) },
              h("th", { scope: "row" }, `가상 처리량 ${mult(r.multiplier)}`),
              h("td", { class: "mono", "data-seconds": r.seconds.toFixed(2) }, `${r.seconds.toFixed(2)} s`),
              h("td", {}, r.speedupVsSlowest === 1 ? "기준" : `${num(r.speedupVsSlowest, 2)}배 빠름`),
              h("td", {}, r.savedVsSlowest > 0 ? `${r.savedVsSlowest.toFixed(2)} s 단축` : "—"),
              h("td", {}, evTag(r.class)),
            ),
          ),
        ),
      ),
      h("p", { class: "small muted" }, `작업은 모든 조건에서 같습니다 (작업 지문 ${cmp.jobFingerprint.slice(0, 8)} · ${cmp.job.tiles}조각 · 조각당 ${cmp.job.tileWork} CU). 처리량이 2배면 같은 작업이 절반 시간에 끝납니다.`),
      enoughPicker({
        name: "cpu",
        options: cmp.rows.map((r) => ({ value: r.multiplier, label: `${mult(r.multiplier)} · ${r.seconds.toFixed(2)} s` })),
        value: choice && choice.complexity === st.complexity ? choice.multiplier : null,
        onPick: (m) => {
          sv(ctx).choices.cpu = { complexity: st.complexity, multiplier: m, compared: sel() };
          save();
          toast(`CPU: ${mult(m)} 조건을 내 기준으로 남겼습니다.`);
        },
      }),
    );
  }

  function renderCond() {
    condBox.replaceChildren(
      h("span", { class: "ctl-label" }, "비교할 처리 성능 조건 (2개 이상)"),
      h(
        "div",
        { class: "svc-checks", role: "group", "aria-label": "비교할 조건" },
        cfg.multipliers.map((m) => {
          const input = h("input", { type: "checkbox", checked: st.multipliers.includes(m), "data-mult": String(m) });
          input.addEventListener("change", () => {
            const next = input.checked ? [...st.multipliers, m] : st.multipliers.filter((x) => x !== m);
            if (cfg.multipliers.filter((x) => next.includes(x)).length < 2) {
              input.checked = true;
              toast("두 개 이상의 조건을 비교합니다.");
              return;
            }
            st.multipliers = next;
            save();
            mount();
          });
          return h("label", { class: "svc-check" }, input, ` ${mult(m)}`);
        }),
      ),
    );
  }

  const ctrl = transport({
    onRun: () => {
      resultBox.hidden = true;
      finished = false;
      lanes.run();
    },
    onPause: () => (lanes.running ? lanes.pause() : (lanes.resume(), false)),
    onReset: () => {
      lanes.reset();
      finished = false;
      resultBox.hidden = true;
    },
    extra: [runCount],
  });

  page.append(
    h("div", { class: "studio-head" }, h("h1", {}, "CPU · 처리 속도"), h("p", { class: "lede" }, "같은 풍경 이미지를 32조각으로 나눠 렌더링합니다. 모든 조건이 같은 시작 신호로 같은 작업을 실행하고, 처리 성능만 다릅니다.")),
    virtualBanner("1.0x·1.5x·2.0x는 가상 처리량 배율입니다. 특정 CPU 모델이나 실제 측정값이 아닙니다."),
    h(
      "div",
      { class: "controls" },
      h(
        "div",
        { class: "ctl" },
        h("span", { class: "ctl-label" }, "작업 복잡도"),
        segmented({
          label: "작업 복잡도",
          name: "complexity",
          value: st.complexity,
          options: cfg.complexity.map((c) => ({ value: c.id, label: `${c.label} · ${c.note}` })),
          onChange: (v) => {
            st.complexity = v;
            save();
            mount();
          },
        }),
      ),
      condBox,
    ),
    ctrl.el,
    stage,
    resultBox,
    h("p", { class: "small muted" }, "실제 CPU 실측 결과(기준 기기 R1·R2, 자체 제작 타일 렌더 작업)는 ", h("a", { href: "#/studio/render-job" }, "연구 시뮬레이션"), "에서 실측(●)으로 따로 표시합니다. 이 체험의 가상 조건과 섞지 않습니다."),
    evidenceList(ctx, cfg.evidence, ["작업 진행은 Simbly 2.0의 이산 사건 엔진(simbly-sim-0.1.0, 해시 고정)이 계산한 조각별 시작·종료 시각을 그대로 재생합니다."]),
    nextLinks("cpu"),
  );
  renderCond();
  mount();
  return () => {
    lanes?.destroy();
    delete window.__simbly;
  };
}
