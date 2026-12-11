import { FRAME_PRESETS, validateFrameCondition, inputFingerprint } from "../../engine/index.mjs";
import { h, evTag, toast, viewToggle, add } from "../../../web/ui.js";
import { save } from "../../../web/store/index.js";
import { createFrameLanes, laneLabel } from "../../../web/components/frame-lanes.js";

const LETTERS = ["A", "B", "C"];

export function frameStudio(page, ctx) {
  let conditions = ctx.state.frameConditions.map((pid) => FRAME_PRESETS.find((p) => p.id === pid)).filter(Boolean);
  if (conditions.length < 2) conditions = [FRAME_PRESETS[1], FRAME_PRESETS[2]];
  let view = ctx.state.frameView === "sequential" ? "sequential" : "side";
  let cur = 0;
  let seqLog = null; // input recorded on the first condition in sequential mode
  const latencyOk = ctx.validation["frame.inputLatency"]?.status === "pass";
  const stage = h("div", { class: "c-frame__frame-stage frame-stage" });
  const editors = h("div", { class: "c-frame__lane-editors" });
  const seqBar = h("div", { class: "s-gpu__seq-bar" });
  const selfLoadLine = h("p", { class: "r-research__selfload c-text--small c-text--muted muted", "aria-live": "off" });
  const viewSlot = h("div", { class: "c-ctl" });
  let lanes = null;

  function publishFrame(s) {
    stage.dataset.frameStats = JSON.stringify(s);
    // The applied log is complete from the start of a replay; the fingerprint
    // is the same one used by the sequential comparison.
    stage.dataset.sequence = JSON.stringify({
      view, cur,
      recordedFingerprint: seqLog ? inputFingerprint(seqLog) : null,
      appliedFingerprint: lanes ? inputFingerprint(lanes.getLog()) : s.inputFingerprint,
    });
  }

  function onUpdate(s) {
    publishFrame(s);
    ctx.state.lastFrame = { conditions: view === "side" ? conditions : [conditions[cur]], stats: s, view };
    selfLoadLine.textContent = s.selfLoad
      ? `화면 그리기 부하 (이 브라우저에서 측정): 갱신당 중앙 ${s.selfLoad.drawMsP50.toFixed(2)} ms · p95 ${s.selfLoad.drawMsP95.toFixed(2)} ms (화면 갱신 간격의 ${(s.selfLoad.fractionOfInterval * 100).toFixed(0)}%) · 화면 ${s.selfLoad.lanes}개`
      : "화면 그리기 부하 측정 중";
  }

  function mount(initialLog = null) {
    lanes?.destroy();
    stage.replaceChildren();
    const conds = view === "side" ? conditions : [conditions[cur]];
    lanes = createFrameLanes(stage, { conditions: conds, seed: 11, latencyValidated: latencyOk, onUpdate, initialLog, big: view === "sequential" });
    publishFrame(lanes.getStats());
    renderSeqBar();
  }

  function renderSeqBar() {
    seqBar.hidden = view !== "sequential";
    if (view !== "sequential") return;
    seqBar.replaceChildren(
      h(
        "div",
        { class: "s-gpu__seq-tabs", role: "group", "aria-label": "조건 순서" },
        conditions.map((c, i) =>
          h(
            "button",
            {
              type: "button",
              class: `c-button ${i === cur ? "on" : ""}`,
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
            `${LETTERS[i]} · ${c.label}`,
          ),
        ),
      ),
      h(
        "p",
        { class: "c-text--small c-text--muted muted" },
        seqLog
          ? `${LETTERS[0]}에서 기록한 입력 ${seqLog.events.length}개를 그대로 다시 적용합니다 (입력 지문 ${inputFingerprint(seqLog).slice(0, 8)}). 다른 조건을 눌러 같은 움직임을 비교하세요.`
          : `먼저 ${LETTERS[cur]} 조건에서 장면을 몇 초 움직인 뒤 다음 조건을 누르세요. 같은 입력이 그대로 다시 적용됩니다.`,
      ),
      h(
        "button",
        {
          type: "button",
          class: "c-button c-button--text text",
          "data-action": "seq-new",
          onclick: () => {
            seqLog = null;
            mount();
            toast("새로 직접 조작합니다. 이 입력이 다음 조건에 적용됩니다.");
          },
        },
        "새 입력으로 다시 기록",
      ),
    );
  }

  function renderView() {
    viewSlot.replaceChildren(
      h("span", { class: "c-ctl-label" }, "보기"),
      viewToggle({
        value: view,
        options: [
          { value: "side", label: "나란히 비교" },
          { value: "sequential", label: "하나씩 보기" },
        ],
        onChange: (v) => {
          view = v;
          ctx.state.frameView = v;
          save();
          cur = 0;
          seqLog = null;
          mount();
        },
      }),
    );
  }

  function editor(i) {
    const c = conditions[i];
    const num = (key, label, min, max, step) =>
      h(
        "label",
        { class: "r-research__numfield" },
        h("span", {}, label),
        h("input", {
          type: "number",
          min,
          max,
          step,
          value: c[key] ?? 0,
          "data-lane": String(i),
          "data-key": key,
          onchange: (e) => {
            try {
              conditions[i] = validateFrameCondition({ ...conditions[i], [key]: Number(e.target.value), id: "custom", label: `사용자 조건 ${i + 1}` });
              mount();
              renderEditors();
            } catch {
              toast(`${label}: ${min}–${max} 범위로 입력하세요.`);
              e.target.value = c[key] ?? 0;
            }
          },
        }),
      );
    return h(
      "fieldset",
      { class: "c-frame__lane-editor" },
      h("legend", {}, `${LETTERS[i]} · ${laneLabel(c)}`),
      h(
        "select",
        {
          "aria-label": `레인 ${i + 1} 조건`,
          onchange: (e) => {
            conditions[i] = FRAME_PRESETS.find((p) => p.id === e.target.value);
            ctx.state.frameConditions = conditions.map((x) => x.id).filter((x) => x !== "custom");
            save();
            seqLog = null;
            mount();
            renderEditors();
          },
        },
        FRAME_PRESETS.map((p) => h("option", { value: p.id, selected: p.id === c.id }, `${p.label} (${laneLabel(p)})`)),
        c.id === "custom" ? h("option", { value: "custom", selected: true, disabled: true }, "사용자 조건") : null,
      ),
      ctx.state.expert
        ? h("div", { class: "c-nums" }, num("targetFps", "목표 fps", 5, 240, 1), num("latencyMs", "추가 지연 ms", 0, 500, 10), num("jitter", "흔들림 (0–0.9)", 0, 0.9, 0.05), num("spikeMs", "끊김 ms", 0, 500, 10), num("pacing", "간격 엇갈림 (0–0.9)", 0, 0.9, 0.05))
        : null,
    );
  }
  function renderEditors() {
    editors.replaceChildren(...conditions.map((_, i) => editor(i)));
  }

  add(
    page,
    h("div", { class: "l-studio-head" }, h("h1", {}, "프레임 체험"), h("p", { class: "c-lede" }, "직접 움직여 보세요. 드래그하거나 W A S D · 방향키(Q/E 옆걸음)로 이동합니다. 모든 화면이 같은 입력을 받습니다.")),
    h("div", { class: "l-controls" }, viewSlot),
    h(
      "div",
      { class: "c-transport transport", role: "toolbar", "aria-label": "체험 제어" },
      h("button", { type: "button", class: "c-button", "data-action": "reset", onclick: () => (seqLog = null, mount(), toast("처음 상태로 돌아갔습니다.")) }, "초기화"),
      h(
        "button",
        {
          type: "button",
          class: "c-button",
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
    selfLoadLine,
    editors,
    h(
      "details",
      { class: "c-explain", "data-section": "evidence" },
      h("summary", {}, "측정 근거와 지원 범위"),
      h(
        "ul",
        {},
        h("li", {}, "조건(목표 fps·흔들림·끊김·간격 엇갈림·추가 지연)은 ", evTag("Illustrative"), " 예시입니다. 특정 게임이나 그래픽카드의 성능이 아닙니다."),
        h("li", {}, "표시 간격·반복 표시·그리기 부하는 이 브라우저의 화면 갱신(requestAnimationFrame) 시각으로 측정한 ", evTag("Measured"), " 값입니다."),
        h("li", {}, "‘브라우저 입력→화면 갱신’은 입력 이벤트 시각부터 그 입력이 반영된 화면 갱신 요청까지입니다. ", latencyOk ? "" : "사전 등록 검증(EVP-1 V6)을 통과하지 못해 검증된 값으로 쓰지 않습니다."),
        h("li", {}, "‘실제 입력→빛’(손가락에서 화면의 빛까지)은 광센서나 고속 카메라가 없어 측정하지 못했습니다 ", evTag("Unknown"), ". 모니터 자체의 지연은 포함되지 않습니다."),
        h("li", {}, "여러 화면을 함께 그리면 브라우저 자체 부하가 늘어납니다. 그리기 부하가 화면 갱신 간격의 절반을 넘으면 경고하고 ‘하나씩 보기’를 권장합니다."),
        h("li", {}, "화면 주사율보다 높은 프레임은 표시할 수 없으며 해당 화면에 ‘볼 수 없음’을 표시합니다."),
      ),
    ),
    h("div", { class: "l-actions" }, h("a", { class: "c-button c-button--primary", href: "#/compare/frame-experience", "data-action": "to-compare" }, "수치 비교 →")),
  );
  renderView();
  mount();
  renderEditors();
  return () => lanes?.destroy();
}
