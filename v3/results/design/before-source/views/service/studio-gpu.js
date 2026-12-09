// GPU Experience Studio: frame rate, frame pacing and added input latency set independently per lane,
// run on the v3 Frame Experience Engine with one shared input log (synchronized). Side-by-side or one at a time.
import { gpuCondition, gpuComparison, gpuLaneLabel, inputFingerprint } from "../../../engine/index.mjs";
import { h, segmented, toast, evTag, viewToggle, fmtMs, fmtPct } from "../../ui.js";
import { save } from "../../store.js";
import { createFrameLanes } from "../../components/frame-lanes.js";
import { sv, virtualBanner, enoughPicker, nextLinks, evidenceList, num } from "./common.js";

const L = ["A", "B", "C"];

export function gpuStudio(page, ctx) {
  const st = sv(ctx).gpu;
  const g = ctx.svc.gpu;
  const latencyOk = ctx.validation["frame.inputLatency"]?.status === "pass";
  const stage = h("div", { class: "svc-stage frame-stage", "data-stage": "gpu" });
  const editors = h("div", { class: "svc-lane-editors" });
  const pairSlot = h("div", { class: "ctl" });
  const viewSlot = h("div", { class: "ctl" });
  const seqBar = h("div", { class: "seq-bar" });
  const limits = h("p", { class: "svc-limits small", "data-limits": "", "aria-live": "polite" });
  const numbers = h("div", { class: "svc-result", "data-result": "gpu" });
  const enoughSlot = h("div");
  let lanes = null;
  let cur = 0;
  let seqLog = null;
  let lastStats = null;
  let lastNumbersAt = 0;

  const conditions = () => st.lanes.map((l, i) => gpuCondition(ctx.svc, l, i));

  function onUpdate(s) {
    lastStats = s;
    ctx.state.lastFrame = { conditions: conditions(), stats: s, view: st.view };
    const hz = s.display?.hz;
    const over = hz ? st.lanes.filter((l) => l.fps > hz * 1.02) : [];
    limits.dataset.hz = hz ? String(Math.round(hz)) : "";
    limits.dataset.limited = String(over.length > 0 || Boolean(s.browser?.degraded));
    limits.textContent = [
      !hz ? "화면·브라우저 한계 확인 중…" : over.length ? `화면 한계: 이 화면은 초당 약 ${Math.round(hz)}번만 새로 그려 ${over.map((l) => `${l.fps} fps`).join(", ")} 조건의 차이를 볼 수 없습니다.` : `화면 한계 확인: 이 화면(약 ${Math.round(hz)} Hz)에서 모든 조건의 프레임을 표시할 수 있습니다.`,
      // A rate that does not divide the refresh rate is shown with alternating 1- and 2-refresh frames (display limit, not the condition).
      ...(hz ? st.lanes.filter((l, k, a) => l.fps < hz * 0.98 && Math.abs(hz / l.fps - Math.round(hz / l.fps)) > 0.1 && a.findIndex((x) => x.fps === l.fps) === k).map((l) => `${l.fps} fps는 이 화면에서 갱신 1번·2번이 번갈아 쓰여 ‘일정’ 조건도 조금 고르지 않게 보일 수 있습니다.`) : []),
      s.browser?.degraded ? s.browser.message : null,
      s.selfLoadWarning,
    ]
      .filter(Boolean)
      .join(" ");
    if (performance.now() - lastNumbersAt > 900) renderNumbers();
  }

  function renderNumbers() {
    lastNumbersAt = performance.now();
    const hz = lastStats?.display?.hz ?? null;
    const shown = st.view === "side" ? st.lanes : [st.lanes[cur]];
    const cmp = gpuComparison(ctx.svc, st.lanes.length >= 2 ? st.lanes : [...st.lanes, st.lanes[0]], { displayHz: hz });
    const live = (i) => {
      if (!lastStats) return null;
      const idx = st.view === "side" ? i : i === cur ? 0 : -1;
      return idx >= 0 ? lastStats.lanes[idx]?.stats : null;
    };
    numbers.replaceChildren(
      h("h2", {}, "프레임 간격 비교"),
      h(
        "table",
        { class: "svc-table", "data-table": "gpu" },
        h(
          "thead",
          {},
          h("tr", {}, h("th", { scope: "col" }, "조건"), h("th", { scope: "col" }, "평균 프레임 간격"), h("th", { scope: "col" }, "간격 흔들림"), h("th", { scope: "col" }, "긴 프레임 (10초)"), h("th", { scope: "col" }, "입력→프레임 (엔진)"), h("th", { scope: "col" }, "표시 간격 (이 브라우저)")),
        ),
        h(
          "tbody",
          {},
          st.lanes.map((l, i) => {
            const r = cmp.rows[i];
            const m = live(i);
            return h(
              "tr",
              { "data-lane": String(i), "data-interval": r.intervalMeanMs.value.toFixed(1) },
              h("th", { scope: "row" }, `${L[i]} · ${gpuLaneLabel(l)}`, r.representable === false ? h("span", { class: "svc-warn-chip" }, " 이 화면에서 볼 수 없음") : null),
              h("td", { class: "mono" }, fmtMs(r.intervalMeanMs.value), " ", evTag("Illustrative")),
              h("td", { class: "mono" }, `±${num(r.intervalSdMs.value, 1)} ms`),
              h("td", { class: "mono" }, `${r.longFrames}회`),
              h("td", { class: "mono", "data-input-ms": r.inputToFrameMedianMs.value.toFixed(0) }, `${r.inputToFrameMedianMs.value.toFixed(0)} ms`),
              h("td", { class: "mono" }, m ? [fmtMs(m.presentedIntervalMedianMs), ` · 반복 ${fmtPct(m.repeatFraction, 0)} `, evTag("Measured")] : shown.includes(l) ? "측정 중" : "이 조건을 보는 중이 아님"),
            );
          }),
        ),
      ),
      h(
        "p",
        { class: "small muted" },
        "평균 간격·흔들림·긴 프레임·입력→프레임은 같은 조건과 같은 시드로 엔진이 계산한 값(예시)입니다. 입력→프레임은 입력이 반영된 첫 프레임이 완성되기까지의 엔진 시간이며 모니터·운영체제 지연은 포함하지 않습니다. 표시 간격은 이 브라우저의 화면 갱신 시각으로 잰 값(실측)이며 이 브라우저·이 화면에만 해당합니다.",
      ),
    );
  }

  function renderEnough() {
    const choice = sv(ctx).choices.gpu;
    enoughSlot.replaceChildren(
      enoughPicker({
        name: "gpu",
        options: st.lanes.map((l, i) => ({ value: l, label: `${L[i]} · ${gpuLaneLabel(l)}` })),
        value: choice?.lane ?? null,
        onPick: (lane) => {
          sv(ctx).choices.gpu = { lane, compared: st.lanes.map((x) => ({ ...x })) };
          save();
          toast(`GPU: ${gpuLaneLabel(lane)} 조건을 내 기준으로 남겼습니다.`);
        },
      }),
    );
  }

  function mount(initialLog = null) {
    lanes?.destroy();
    stage.replaceChildren();
    const conds = conditions();
    lastStats = null;
    lanes = createFrameLanes(stage, { conditions: st.view === "side" ? conds : [conds[cur]], seed: 11, latencyValidated: latencyOk, onUpdate, initialLog, big: st.view === "sequential" });
    window.__simbly = {
      ...(window.__simbly ?? {}),
      frame: () => lanes.getStats(),
      gpu: () => ({ lanes: st.lanes.map((l) => ({ ...l })), view: st.view, cur }),
      seq: () => ({ view: st.view, cur, recordedFingerprint: seqLog ? inputFingerprint(seqLog) : null, appliedFingerprint: inputFingerprint(lanes.getLog()) }),
    };
    renderSeq();
    renderNumbers();
    renderEnough();
  }

  function renderSeq() {
    seqBar.hidden = st.view !== "sequential";
    if (st.view !== "sequential") return;
    seqBar.replaceChildren(
      h(
        "div",
        { class: "seq-tabs", role: "group", "aria-label": "조건 순서" },
        st.lanes.map((l, i) =>
          h(
            "button",
            {
              type: "button",
              class: `btn ${i === cur ? "on" : ""}`,
              "aria-pressed": String(i === cur),
              "data-seq": String(i),
              onclick: () => {
                if (i === cur) return;
                const log = seqLog ?? lanes.getLog();
                if (!seqLog && log.events.length) seqLog = log;
                cur = i;
                mount(seqLog);
              },
            },
            `${L[i]} · ${gpuLaneLabel(l)}`,
          ),
        ),
      ),
      h("p", { class: "small muted" }, seqLog ? `처음 조건에서 기록한 입력 ${seqLog.events.length}개를 그대로 다시 적용합니다. 같은 움직임을 조건만 바꿔 보세요.` : "먼저 이 조건에서 장면을 몇 초 움직인 뒤 다음 조건을 누르세요. 같은 입력이 그대로 다시 적용됩니다."),
      h("button", { type: "button", class: "btn text", "data-action": "seq-new", onclick: () => ((seqLog = null), mount(), toast("새로 직접 조작합니다.")) }, "새 입력으로 다시 기록"),
    );
  }

  function applyPair(key) {
    st.pair = key;
    if (key !== "custom") st.lanes = g.pairs[key].lanes.map((l) => ({ ...l }));
    seqLog = null;
    cur = 0;
    save();
    renderEditors();
    mount();
  }

  function renderPair() {
    pairSlot.replaceChildren(
      h("span", { class: "ctl-label" }, "무엇을 비교할까요"),
      segmented({ label: "비교할 차이", name: "pair", value: st.pair, options: [...Object.entries(g.pairs).map(([value, p]) => ({ value, label: p.label })), { value: "custom", label: "직접 설정" }], onChange: applyPair }),
    );
  }

  function editor(i) {
    const l = st.lanes[i];
    const set = (patch) => {
      st.lanes[i] = { ...st.lanes[i], ...patch };
      st.pair = "custom";
      seqLog = null;
      save();
      renderPair();
      renderEditors();
      mount();
    };
    return h(
      "fieldset",
      { class: "svc-lane-editor", "data-lane-editor": String(i) },
      h("legend", {}, `${L[i]} 조건`),
      h("div", { class: "svc-axis" }, h("span", { class: "ctl-label" }, "초당 프레임"), segmented({ label: `${L[i]} 초당 프레임`, name: `fps-${i}`, value: l.fps, options: g.fps.map((v) => ({ value: v, label: `${v} fps` })), onChange: (v) => set({ fps: v }) })),
      h("div", { class: "svc-axis" }, h("span", { class: "ctl-label" }, "추가 입력 지연"), segmented({ label: `${L[i]} 추가 입력 지연`, name: `lat-${i}`, value: l.latencyMs, options: g.latencyMs.map((v) => ({ value: v, label: `${v} ms` })), onChange: (v) => set({ latencyMs: v }) })),
      h("div", { class: "svc-axis" }, h("span", { class: "ctl-label" }, "프레임 간격"), segmented({ label: `${L[i]} 프레임 간격`, name: `pace-${i}`, value: l.pacing, options: Object.entries(g.pacing).map(([value, p]) => ({ value, label: p.label })), onChange: (v) => set({ pacing: v }) })),
      st.lanes.length > 2 ? h("button", { type: "button", class: "btn text", "data-action": "remove-lane", onclick: () => ((st.lanes = st.lanes.filter((_, k) => k !== i)), (cur = 0), save(), renderEditors(), mount()) }, "이 조건 빼기") : null,
    );
  }

  function renderEditors() {
    editors.replaceChildren(
      ...st.lanes.map((_, i) => editor(i)),
      st.lanes.length < 3 ? h("button", { type: "button", class: "btn svc-add-lane", "data-action": "add-lane", onclick: () => ((st.lanes = [...st.lanes, { fps: 45, latencyMs: 60, pacing: "steady" }]), (st.pair = "custom"), save(), renderPair(), renderEditors(), mount()) }, "+ 조건 추가 (최대 3개)") : null,
    );
  }

  function renderView() {
    viewSlot.replaceChildren(
      h("span", { class: "ctl-label" }, "보기"),
      viewToggle({
        value: st.view,
        options: [
          { value: "side", label: "나란히 비교" },
          { value: "sequential", label: "하나씩 보기" },
        ],
        onChange: (v) => {
          st.view = v;
          cur = 0;
          seqLog = null;
          save();
          mount();
        },
      }),
    );
  }

  page.append(
    h("div", { class: "studio-head" }, h("h1", {}, "GPU · 화면 움직임"), h("p", { class: "lede" }, "같은 장면을 같은 입력으로 움직입니다. 장면을 드래그하거나 W A S D · 방향키로 움직여 보세요. 모든 화면이 같은 입력을 받습니다.")),
    virtualBanner("30·45·60 fps와 추가 지연은 예시 조건입니다. 특정 게임·그래픽카드·칩의 성능 예측이 아닙니다."),
    h("div", { class: "controls" }, pairSlot, viewSlot),
    h(
      "div",
      { class: "transport", role: "toolbar", "aria-label": "체험 제어" },
      h("button", { type: "button", class: "btn", "data-action": "reset", onclick: () => ((seqLog = null), mount(), toast("처음 상태로 돌아갔습니다.")) }, "초기화"),
      h(
        "button",
        {
          type: "button",
          class: "btn",
          "data-action": "replay",
          onclick: () => {
            const n = lanes.replay();
            toast(n ? `기록한 입력 ${n}개를 모든 화면에 처음부터 다시 적용합니다.` : "아직 기록한 입력이 없습니다.");
          },
        },
        "같은 입력 다시 재생",
      ),
    ),
    seqBar,
    stage,
    limits,
    editors,
    numbers,
    enoughSlot,
    evidenceList(ctx, g.evidence, [
      "장면·프레임 계획·입력 적용은 v3 Frame Experience Engine(simbly-frame-0.2.0)을 그대로 씁니다.",
      "화면 주사율보다 높은 프레임은 표시할 수 없으며, 그런 조건에는 ‘이 화면에서 볼 수 없음’을 표시합니다.",
      latencyOk ? "브라우저 입력→화면 갱신 측정은 검증을 통과했습니다." : "브라우저에서 잰 입력→화면 갱신 값은 사전 등록 검증(EVP-1 V6)을 통과하지 못해 검증된 값으로 쓰지 않습니다. 실제 입력→빛은 측정하지 못했습니다(미확인).",
    ]),
    nextLinks("gpu"),
  );
  renderPair();
  renderView();
  renderEditors();
  mount();
  return () => {
    lanes?.destroy();
    delete window.__simbly;
  };
}
