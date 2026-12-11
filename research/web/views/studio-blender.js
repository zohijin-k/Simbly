// Studio · Blender 렌더 (real program). Available only when the BLD-1 activation gate passed (catalog), and only for
// presets that passed B2 (validation-status blender.activation.presets). Lanes replay REAL recorded Blender 4.5.17
// runs; a lane without a record never runs. Two ways to compare on what was actually measured:
//   - "동시 작업": the same preset on the reference device with no / medium concurrent CPU work
//   - "사양팩":   the same preset and condition across spec packs (only R1 has Blender records → others are Unknown)
import { evaluateBlender, BLENDER_WORKLOAD, BLENDER_WORKLOAD_ID } from "../../engine/index.mjs";
import { h, segmented, transport, add } from "../../../web/ui.js";
import { createBlenderLanes } from "../components/blender-lanes.js";
import { save } from "../../../web/store/index.js";

const C = BLENDER_WORKLOAD.conditions;

/** Lane specs from the engine; the image is the kept output of the judged attempt (served from research/data). */
export function blenderLaneSpecs(ctx, rows, { titleOf }) {
  return rows.map(({ id, pack, result }) => {
    const rec = result.measured ? ctx.registry.get(result.measured.id) : null;
    const rep = ctx.validation?.["blender.repeatability"];
    return {
      id,
      title: titleOf(pack, result),
      subtitle: result.completion.class === "Measured" ? `Blender ${rec?.environment?.blender?.version ?? ""} · Cycles CPU · 기준 기기 ${pack.anchor?.device ?? ""} 실측` : result.completion.reason ?? "기록 없음",
      completion: result.completion,
      timeline: result.timeline,
      image: rec?.outputImage ? `/${rec.outputImage}` : null,
      presetText: C.preset.names[result.condition.preset],
      flag: result.completion.class === "Measured" && rep?.status === "fail" ? "반복성 기준(BLD-1 B1) 미충족 — 범위를 함께 보세요" : null,
    };
  });
}

export function blenderStudio(page, ctx) {
  const allowed = ctx.validation?.["blender.activation"]?.presets ?? [];
  const st = (ctx.state.blender ??= { preset: allowed[0] ?? C.preset.default, mode: "background", background: 0 });
  if (!allowed.includes(st.preset)) st.preset = allowed[0];
  const r1 = ctx.packs.find((p) => p.anchor?.device === "R1" && p.profiles?.[BLENDER_WORKLOAD_ID]);
  const stage = h("div", { class: "r-research__blender-stage" });
  const note = h("p", { class: "c-text--small c-text--muted muted", "aria-live": "polite" });
  let lanes = null;
  const tp = transport({
    onRun: () => lanes?.run(),
    onPause: () => (lanes?.paused ? lanes.resume() : lanes?.pause()) && lanes.paused,
    onReset: () => lanes?.reset(),
    extra: [
      h(
        "label",
        { class: "speed" },
        h("span", {}, "재생 속도"),
        h("select", { class: "c-select", "aria-label": "재생 속도", "data-control": "speed", onchange: (e) => lanes?.setSpeed(Number(e.target.value)) }, h("option", { value: "1" }, "실제 속도"), h("option", { value: "4" }, "4배 빠르게")),
      ),
    ],
  });

  function rowsFor() {
    if (st.mode === "background")
      return C.background.values.map((b) => ({ id: `R1-b${b}`, pack: r1, result: evaluateBlender(r1, { preset: st.preset, background: b }, ctx.registry) }));
    const ids = (ctx.state.packSel["blender-render"] ?? ctx.packs.slice(0, 3).map((p) => p.id)).filter((id) => ctx.packsById.has(id));
    return ids.map((id) => ({ id, pack: ctx.packsById.get(id), result: evaluateBlender(ctx.packsById.get(id), { preset: st.preset, background: st.background }, ctx.registry) }));
  }
  function mount() {
    lanes?.destroy();
    stage.replaceChildren();
    const rows = rowsFor();
    const titleOf = st.mode === "background" ? (p, r) => `${p.tier} · 동시 작업 ${C.background.names[r.condition.background]}` : (p) => `${p.tier} · ${p.headline}`;
    lanes = createBlenderLanes(stage, { lanes: blenderLaneSpecs(ctx, rows, { titleOf }), onFinish: () => tp.sync("done") });
    tp.sync("idle");
    note.textContent =
      st.mode === "background"
        ? "같은 기기(R1)에서 다른 CPU 작업 4개를 함께 돌렸을 때와 비교합니다. 동시 작업은 자체 CPU 부하이며 실제 프로그램 부하가 아닙니다."
        : "Blender를 측정한 기기는 R1뿐입니다. 다른 사양팩은 기록이 없어 미확인 상태이므로 실행하지 않습니다. 타일 렌더 작업 결과로 Blender 시간을 추정하지 않습니다.";
    ctx.state.lastBlender = { preset: st.preset, mode: st.mode, background: st.background };
    save();
  }
  add(
    page,
    h("h1", {}, "Blender 렌더 ", h("span", { class: "c-chip c-kind--real-program", "data-kind": "real-program" }, "실제 프로그램")),
    h("p", { class: "c-lede" }, "실제 Blender 4.5.17이 Simbly가 만든 장면을 CPU로 렌더한 기록을 같은 시작 신호로 재생합니다. 완료되면 그때 Blender가 만든 이미지가 나타납니다."),
    h(
      "div",
      { class: "l-controls" },
      h("div", { class: "c-ctl" }, h("span", { class: "c-ctl-label" }, "해상도 · 샘플"), segmented({ label: "해상도 · 샘플", value: st.preset, options: allowed.map((p) => ({ value: p, label: C.preset.names[p] })), onChange: (v) => ((st.preset = v), mount()) })),
      h("div", { class: "c-ctl" }, h("span", { class: "c-ctl-label" }, "비교"), segmented({ label: "비교 방식", value: st.mode, options: [{ value: "background", label: "동시 작업 영향" }, { value: "packs", label: "사양팩별" }], onChange: (v) => ((st.mode = v), mount()) })),
    ),
    tp.el,
    stage,
    note,
    h(
      "details",
      { class: "c-explain" },
      h("summary", {}, "측정 근거와 지원 범위"),
      h("p", { class: "c-text--small" }, "기준 기기 R1(MacBook Air M2)에서 Blender 4.5.17 공식 빌드로 측정했습니다(BLD-1, 측정 전 등록). 각 조건 5회 반복의 중앙값에 가장 가까운 실제 기록을 재생합니다."),
      h("p", { class: "c-text--small" }, "Blender가 백그라운드 실행에서 출력하는 진행 줄이 등록된 기준(8개 이상)에 못 미치면 진행률을 표시하지 않고 시작·완료만 재생합니다."),
      h("p", { class: "c-text--small c-text--muted muted" }, "다루지 않음: ", BLENDER_WORKLOAD.unsupported.join(" · "), ". Blender 전체 사용 경험이나 뷰포트 성능을 검증한 것이 아닙니다."),
    ),
    h("div", { class: "l-actions" }, h("a", { class: "c-button c-button--primary", "data-action": "to-compare", href: "#/compare/blender-render" }, "수치와 근거 비교 →")),
  );
  mount();
  return () => lanes?.destroy();
}
