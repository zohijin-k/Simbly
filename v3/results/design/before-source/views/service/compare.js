// Service Compare: the same job under two or more conditions, recomputed from the engine for the current Studio settings
// (never stored numbers), the user's "enough" choice, and the experience summary (linked to My Specs).
import { EXPERIENCES, cpuComparison, gpuComparison, gpuLaneLabel, copyComparison, capacityLabel, experienceSummary, macSelections } from "../../../engine/index.mjs";
import { h, evTag, toast, download, fmtMs } from "../../ui.js";
import { save } from "../../store.js";
import { createRenderLanes } from "../../components/render-lanes.js";
import { createCapacityBars } from "../../components/service/capacity-bars.js";
import { createCopyLanes } from "../../components/service/copy-lanes.js";
import { EXP, sv, expTabs, enoughPicker, gb, mbps, mult, num } from "./common.js";
import { cpuLaneSpecs, CPU_MODE_TEXT, memoryRows } from "./rows.js";
import { storageCapacities } from "./studio-storage.js";

const table = (name, head, rows) => h("table", { class: "svc-table", "data-table": name }, h("thead", {}, h("tr", {}, head.map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, rows));

function cpuTab(el, ctx, refresh) {
  const st = sv(ctx).cpu;
  const ms = ctx.svc.cpu.multipliers.filter((m) => st.multipliers.includes(m));
  const cmp = cpuComparison(ctx.svc, { complexity: st.complexity, multipliers: ms });
  const cx = ctx.svc.cpu.complexity.find((c) => c.id === st.complexity);
  const stage = h("div", { class: "svc-stage" });
  const lanes = createRenderLanes(stage, { lanes: cpuLaneSpecs(ctx, ms, st.complexity), compact: true, modeText: CPU_MODE_TEXT });
  el.append(
    h("p", { class: "lede" }, `같은 이미지 렌더링 (복잡도 ${cx.label}) · 조건 ${ms.map(mult).join(" · ")}`),
    h("div", { class: "actions" }, h("button", { type: "button", class: "btn primary", "data-action": "cmp-run", onclick: () => lanes.run() }, "같은 작업 다시 실행"), h("button", { type: "button", class: "btn", "data-action": "cmp-reset", onclick: () => lanes.reset() }, "초기화")),
    stage,
    table(
      "cpu",
      ["조건", "완료 시간", "가장 느린 조건 대비", "근거"],
      cmp.rows.map((r) => h("tr", { "data-mult": String(r.multiplier) }, h("th", { scope: "row" }, `가상 처리량 ${mult(r.multiplier)}`), h("td", { class: "mono", "data-seconds": r.seconds.toFixed(2) }, `${r.seconds.toFixed(2)} s`), h("td", {}, r.speedupVsSlowest === 1 ? "기준" : `${num(r.speedupVsSlowest)}배 빠름 · ${r.savedVsSlowest.toFixed(2)} s 단축`), h("td", {}, evTag(r.class)))),
    ),
    enoughPicker({
      name: "cmp-cpu",
      options: cmp.rows.map((r) => ({ value: r.multiplier, label: `${mult(r.multiplier)} · ${r.seconds.toFixed(2)} s` })),
      value: sv(ctx).choices.cpu?.complexity === st.complexity ? sv(ctx).choices.cpu.multiplier : null,
      onPick: (m) => ((sv(ctx).choices.cpu = { complexity: st.complexity, multiplier: m, compared: ms }), save(), refresh()),
    }),
  );
  return () => lanes.destroy();
}

function gpuTab(el, ctx, refresh) {
  const st = sv(ctx).gpu;
  const hz = ctx.state.lastFrame?.stats?.display?.hz ?? null;
  const cmp = gpuComparison(ctx.svc, st.lanes, { displayHz: hz });
  const live = ctx.state.lastFrame?.stats;
  el.append(
    h("p", { class: "lede" }, "Studio에서 체험한 조건을 같은 시드·같은 길이(10초)로 엔진에서 다시 계산한 값입니다."),
    table(
      "gpu",
      ["조건", "평균 프레임 간격", "간격 흔들림", "가장 긴 간격", "긴 프레임 (10초)", "입력→프레임 (엔진)"],
      cmp.rows.map((r, i) =>
        h(
          "tr",
          { "data-lane": String(i), "data-interval": r.intervalMeanMs.value.toFixed(1) },
          h("th", { scope: "row" }, gpuLaneLabel(r.lane), r.representable === false ? h("span", { class: "svc-warn-chip" }, " 이 화면에서 볼 수 없음") : null),
          h("td", { class: "mono" }, fmtMs(r.intervalMeanMs.value), " ", evTag("Illustrative")),
          h("td", { class: "mono" }, `±${num(r.intervalSdMs.value, 1)} ms`),
          h("td", { class: "mono" }, fmtMs(r.intervalMaxMs.value)),
          h("td", { class: "mono" }, `${r.longFrames}회`),
          h("td", { class: "mono", "data-input-ms": r.inputToFrameMedianMs.value.toFixed(0) }, `${r.inputToFrameMedianMs.value.toFixed(0)} ms`),
        ),
      ),
    ),
    h(
      "p",
      { class: "small muted", "data-display": hz ? String(Math.round(hz)) : "" },
      hz ? `이 브라우저의 화면 갱신 약 ${Math.round(hz)} Hz (Studio에서 측정, ${evTag("Measured").textContent}).` : "화면 갱신 속도는 Studio에서 체험하면 측정됩니다.",
      live?.lanes?.length ? ` 마지막 체험의 표시 간격: ${live.lanes.map((l) => fmtMs(l.stats.presentedIntervalMedianMs)).join(" · ")}.` : "",
    ),
    h("div", { class: "actions" }, h("a", { class: "btn", href: "#/studio/gpu", "data-action": "back-gpu" }, "Studio에서 같은 입력으로 다시 움직여 보기")),
    enoughPicker({ name: "cmp-gpu", options: st.lanes.map((l) => ({ value: l, label: gpuLaneLabel(l) })), value: sv(ctx).choices.gpu?.lane ?? null, onPick: (lane) => ((sv(ctx).choices.gpu = { lane, compared: st.lanes.map((x) => ({ ...x })) }), save(), refresh()) }),
  );
  return () => {};
}

function memoryTab(el, ctx, refresh) {
  const ws = sv(ctx).memory.workspace;
  const stage = h("div", { class: "svc-stage" });
  const bars = createCapacityBars(stage, { compact: true });
  const { cmp, rows } = memoryRows(ctx, ws);
  bars.update(rows);
  el.append(
    h("p", { class: "lede" }, `같은 작업 조합: ${cmp.items.map((x) => x.label).join(", ")} · 필요한 메모리 ${gb(cmp.totalGb)}`),
    stage,
    table(
      "memory",
      ["용량", "수용", "남은 용량", "초과 수요", "근거"],
      cmp.rows.map((r) => h("tr", { "data-cap": String(r.capacityGb) }, h("th", { scope: "row" }, `${r.capacityGb}GB`), h("td", {}, r.fits ? "들어감" : "초과"), h("td", { class: "mono" }, gb(r.remainingGb.value)), h("td", { class: "mono" }, gb(r.overGb.value)), h("td", {}, evTag("Illustrative"), r.fits ? null : [" ", evTag("Unknown", "초과 시 속도 영향")]))),
    ),
    h("div", { class: "actions" }, h("a", { class: "btn", href: "#/studio/memory" }, "Studio에서 작업 조합 바꾸기")),
    enoughPicker({ name: "cmp-memory", options: cmp.rows.map((r) => ({ value: r.capacityGb, label: `${r.capacityGb}GB` })), value: sv(ctx).choices.memory?.capacityGb ?? null, onPick: (cap) => ((sv(ctx).choices.memory = { capacityGb: cap, workspace: structuredClone(ws) }), save(), refresh()) }),
  );
  return () => {};
}

function storageTab(el, ctx, refresh) {
  const st = sv(ctx).storage;
  const s = ctx.svc.storage;
  const size = s.copySizes.find((x) => x.id === st.copy) ?? s.copySizes[0];
  const caps = storageCapacities(ctx);
  // Same copy on every capacity: shows that capacity does not change transfer time (only whether it fits).
  const perCap = caps.map((c) => ({ cap: c, cmp: copyComparison(ctx.svc, { sizeGb: size.gb, capacityGb: c, lib: st.lib }) }));
  const cur = perCap.find((x) => x.cap === st.capacityGb) ?? perCap[0];
  const stage = h("div", { class: "svc-stage" });
  const lanes = createCopyLanes(stage, { jobs: cur.cmp.jobs, playbackSpeed: s.playbackSpeed, compact: true });
  el.append(
    h("p", { class: "lede" }, `같은 파일 ${size.label}(${size.gb}GB)을 ${capacityLabel(cur.cap)} 저장 장치에서 복사 · 내 파일 ${st.lib.length}개`),
    h("div", { class: "actions" }, h("button", { type: "button", class: "btn primary", "data-action": "cmp-copy", onclick: () => lanes.run() }, "같은 복사 다시 실행"), h("button", { type: "button", class: "btn", onclick: () => lanes.reset() }, "초기화")),
    stage,
    table(
      "storage",
      ["저장 용량 \\ 속도", ...s.speedsMBps.map(mbps)],
      perCap.map(({ cap, cmp }) => h("tr", { "data-cap": String(cap) }, h("th", { scope: "row" }, capacityLabel(cap)), cmp.rows.map((r) => h("td", { class: "mono", "data-speed": String(r.speedMBps), "data-seconds": r.refused ? "" : r.seconds.toFixed(1) }, r.refused ? "용량 부족" : `${r.seconds.toFixed(1)} s`)))),
    ),
    h("p", { class: "small muted" }, "같은 열(속도)에서는 용량이 달라도 시간이 같습니다. 용량은 ‘들어가는지’만 바꿉니다. ", evTag("Illustrative")),
    enoughPicker({
      name: "cmp-storage",
      legend: `${size.label}을 옮길 때 어느 속도면 충분한가요?`,
      options: cur.cmp.rows.map((r) => ({ value: r.speedMBps, label: mbps(r.speedMBps) })),
      value: sv(ctx).choices.storage?.copy?.sizeGb === size.gb ? sv(ctx).choices.storage.copy.speedMBps : null,
      onPick: (speed) => {
        const prev = sv(ctx).choices.storage ?? { capacityGb: st.capacityGb, lib: [...st.lib] };
        sv(ctx).choices.storage = { ...prev, copy: { sizeGb: size.gb, speedMBps: speed, compared: [...s.speedsMBps] } };
        save();
        refresh();
      },
    }),
  );
  return () => lanes.destroy();
}

const TABS = { cpu: cpuTab, gpu: gpuTab, memory: memoryTab, storage: storageTab };

/** Summary block (also used by My Specs). */
export function summaryBlock(ctx, { compact = false } = {}) {
  const s = experienceSummary(ctx.svc, sv(ctx).choices);
  const picks = macSelections(ctx.mac, sv(ctx).mac.picks);
  const missing = EXPERIENCES.filter((id) => !s.items.some((x) => x.id === id));
  return h(
    "section",
    { class: "svc-summary", "data-section": "svc-summary" },
    h("h2", {}, "내 체험 기준 요약"),
    s.items.length
      ? h(
          "ul",
          { class: "svc-sum-list" },
          s.items.map((x) => h("li", { "data-summary": x.id }, h("strong", {}, `${EXP[x.id].label} · ${EXP[x.id].title}`), h("span", { class: "svc-sum-cond" }, x.condition, " ", evTag(x.class)), h("span", { class: "svc-sum-text" }, x.text))),
        )
      : h("p", { class: "muted" }, "아직 고른 기준이 없습니다. 각 체험에서 ‘충분하다’고 느낀 조건을 골라 보세요."),
    missing.length ? h("p", { class: "small muted", "data-missing": missing.join(",") }, "아직 고르지 않음: ", missing.map((id, i) => [i ? " · " : "", h("a", { href: `#/studio/${id}` }, EXP[id].label)])) : null,
    picks.length
      ? h(
          "div",
          { class: "svc-sum-mac", "data-section": "mac-picks" },
          h("h3", {}, `MacBook 구성에서 고른 옵션 (${ctx.mac.model.label})`),
          h("ul", {}, picks.map((p) => h("li", { "data-pick": p.group }, `${p.groupLabel}: `, h("strong", {}, p.optionLabel), h("span", { class: "small muted" }, ` — 관련 체험 ${p.experiences.map((e) => EXP[e].label).join(" · ")} · 이 옵션의 실제 성능 수치는 연결하지 않음`)))),
        )
      : null,
    h("p", { class: "notice", "data-section": "not-recommendation" }, s.note, " 실제 구매용 사양 추천은 측정 근거가 부족해 계속 차단되어 있습니다."),
    compact
      ? null
      : h(
          "div",
          { class: "actions" },
          h("a", { class: "btn", href: "#/my-specs", "data-action": "to-my-specs" }, "My Specs에서 보기"),
          h("button", { type: "button", class: "btn", "data-action": "export-summary", onclick: () => download("simbly-demo1-summary.json", JSON.stringify({ kind: "personal-experience-criteria", notPurchaseSpec: true, summary: s, macPicks: picks, choices: sv(ctx).choices, exportedAt: new Date().toISOString() }, null, 2)) }, "JSON으로 내보내기"),
          h("button", { type: "button", class: "btn text danger", "data-action": "clear-choices", onclick: () => ((sv(ctx).choices = {}), save(), toast("고른 기준을 지웠습니다."), dispatchEvent(new Event("hashchange"))) }, "고른 기준 지우기"),
        ),
  );
}

export function renderServiceCompare(root, ctx, [id]) {
  const exp = EXPERIENCES.includes(id) ? id : (sv(ctx).visited.at(-1) ?? "cpu");
  const page = h("section", { class: "page svc-compare", "data-exp": exp });
  const body = h("div", { class: "svc-cmp-body", "data-tab": exp });
  const sumSlot = h("div");
  let destroy = null;
  const refresh = () => {
    sumSlot.replaceChildren(summaryBlock(ctx));
    toast("내 기준을 저장했습니다.");
  };
  root.append(page);
  page.append(
    h("div", { class: "studio-head" }, h("h1", {}, "Compare · 같은 작업, 다른 조건"), h("p", { class: "lede" }, "Studio에서 체험한 설정을 엔진에서 다시 계산해 나란히 비교합니다. 충분하다고 느낀 조건을 고르면 요약에 남습니다.")),
    h("div", { class: "svc-tabbar" }, expTabs(exp, "#/compare/"), h("a", { class: "small svc-research", href: "#/compare/render-job" }, "연구 Compare (실측 기반) →")),
    body,
    sumSlot,
  );
  destroy = TABS[exp](body, ctx, refresh);
  sumSlot.append(summaryBlock(ctx));
  return () => destroy?.();
}
