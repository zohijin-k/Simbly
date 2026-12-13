import { h, segmented, toast, viewToggle } from "../ui.js";
import { save } from "../store/index.js";

export const L = ["A", "B", "C"];
// The scene is a viewing choice, not a saved preference: it stays for this session only,
// so the stored GPU state keeps its existing shape.
const SCENES = [
  { value: "game", label: "게임" },
  { value: "landscape", label: "풍경" },
];

export function createGpuControls({
  st, g, seqBar, pairSlot, modeSlot, editors, sceneSlot, viewSlot, mount, state,
}) {
  function renderSeq() {
    seqBar.replaceChildren(
      h(
        "div",
        { class: "seq-tabs", role: "group", "aria-label": "조건 순서" },
        st.lanes.map((l, i) =>
          h(
            "button",
            {
              type: "button",
              class: `btn ${i === state.cur ? "on" : ""}`,
              "aria-pressed": String(i === state.cur),
              "data-seq": String(i),
              onclick: () => {
                if (i === state.cur) return;
                const log = state.seqLog ?? state.lanes.getLog();
                if (!state.seqLog && log.events.length) state.seqLog = log;
                state.cur = i;
                state.demoRunning = Boolean(state.seqLog);
                mount(state.seqLog);
                seqBar.querySelector(`[data-seq="${i}"]`)?.focus({ preventScroll: true });
              },
            },
            `${L[i]} 화면`,
          ),
        ),
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn text",
          "data-action": "seq-new",
          onclick: () => (
            (state.seqLog = null),
            (state.demoRunning = false),
            mount(),
            toast("새로 직접 조작합니다.")
          ),
        },
        "새로 조작",
      ),
    );
  }

  function applyPair(key) {
    st.pair = key;
    if (key !== "custom") st.lanes = g.pairs[key].lanes.map((l) => ({ ...l }));
    state.demoRunning = false;
    state.seqLog = null;
    state.cur = 0;
    save();
    renderEditors();
    mount();
  }

  function renderPair() {
    pairSlot.replaceChildren(
      h("span", { class: "ctl-label" }, "비교 항목"),
      segmented({
        label: "비교할 차이",
        name: "pair",
        className: "experience-switch",
        // "단계로 찾기" always works on one item, also when the stored conditions are a custom set.
        value: state.mode === "steps" ? state.stepAxis : st.pair,
        options: [
          ...Object.entries(g.pairs).map(([value, p]) => ({
            value,
            label:
              { fps: "부드러움", latency: "반응 속도", pacing: "끊김" }[
                value
              ] ?? p.label,
          })),
        ],
        onChange: applyPair,
      }),
    );
  }

  function editor(i) {
    const l = st.lanes[i];
    const set = (patch) => {
      st.lanes[i] = { ...st.lanes[i], ...patch };
      st.pair = "custom";
      state.demoRunning = false;
      state.seqLog = null;
      save();
      renderPair();
      mount();
    };
    return h(
      "section",
      {
        class: "svc-lane-editor",
        "data-lane-editor": String(i),
        role: "group",
        "aria-labelledby": `gpu-editor-heading-${i}`,
      },
      h(
        "h2",
        { id: `gpu-editor-heading-${i}`, class: "gpu-editor-heading" },
        `${L[i]} 조건`,
      ),
      h(
        "div",
        { class: "svc-axis" },
        h("span", { class: "ctl-label" }, "초당 프레임"),
        segmented({
          label: `${L[i]} 초당 프레임`,
          name: `fps-${i}`,
          value: l.fps,
          options: g.fps.map((v) => ({ value: v, label: `${v} fps` })),
          onChange: (v) => set({ fps: v }),
        }),
      ),
      h(
        "div",
        { class: "svc-axis" },
        h("span", { class: "ctl-label" }, "추가 입력 지연"),
        segmented({
          label: `${L[i]} 추가 입력 지연`,
          name: `lat-${i}`,
          value: l.latencyMs,
          options: g.latencyMs.map((v) => ({ value: v, label: `${v} ms` })),
          onChange: (v) => set({ latencyMs: v }),
        }),
      ),
      h(
        "div",
        { class: "svc-axis" },
        h("span", { class: "ctl-label" }, "프레임 간격"),
        segmented({
          label: `${L[i]} 프레임 간격`,
          name: `pace-${i}`,
          value: l.pacing,
          options: Object.entries(g.pacing).map(([value, p]) => ({
            value,
            label:
              { fps: "부드러움", latency: "반응 속도", pacing: "끊김" }[
                value
              ] ?? p.label,
          })),
          onChange: (v) => set({ pacing: v }),
        }),
      ),
      st.lanes.length > 2
        ? h(
            "button",
            {
              type: "button",
              class: "btn text",
              "data-action": "remove-lane",
              onclick: () => (
                (st.lanes = st.lanes.filter((_, k) => k !== i)),
                (state.cur = 0),
                save(),
                renderEditors(),
                mount(),
                editors
                  .querySelector('[data-action="add-lane"]')
                  ?.focus({ preventScroll: true })
              ),
            },
            "이 조건 빼기",
          )
        : null,
    );
  }

  function renderEditors() {
    editors.replaceChildren(
      ...st.lanes.map((_, i) => editor(i)),
      st.lanes.length < 3
        ? h(
            "button",
            {
              type: "button",
              class: "btn svc-add-lane",
              "data-action": "add-lane",
              onclick: () => (
                (st.lanes = [
                  ...st.lanes,
                  { fps: 45, latencyMs: 60, pacing: "steady" },
                ]),
                (st.pair = "custom"),
                save(),
                renderPair(),
                renderEditors(),
                mount(),
                editors
                  .querySelector('[data-lane-editor="2"] [role="radio"]')
                  ?.focus({ preventScroll: true })
              ),
            },
            "+ 조건 추가 (최대 3개)",
          )
        : null,
    );
  }

  function renderScene() {
    sceneSlot.replaceChildren(
      segmented({
        label: "장면",
        name: "gpu-scene",
        className: "experience-switch",
        value: state.sceneChoice,
        options: SCENES,
        onChange: (v) => {
          state.sceneChoice = v;
          state.demoRunning = false;
          state.seqLog = null;
          mount();
        },
      }),
    );
  }

  function renderMode() {
    modeSlot.replaceChildren(
      h("span", { class: "ctl-label" }, "방식"),
      segmented({
        label: "기준을 찾는 방식",
        name: "gpu-mode",
        className: "experience-switch",
        value: state.mode,
        options: [
          { value: "steps", label: "단계로 찾기" },
          { value: "direct", label: "직접 비교" },
        ],
        onChange: (v) => {
          state.mode = v;
          state.demoRunning = false;
          state.cur = 0;
          state.seqLog = null;
          renderPair();
          mount();
        },
      }),
    );
  }

  function renderView() {
    viewSlot.replaceChildren(
      h("span", { class: "ctl-label" }, "보기"),
      viewToggle({
        value: st.view,
        className: "experience-switch",
        options: [
          { value: "side", label: "나란히" },
          { value: "sequential", label: "하나씩" },
        ],
        onChange: (v) => {
          st.view = v;
          state.demoRunning = false;
          state.cur = 0;
          state.seqLog = null;
          save();
          mount();
        },
      }),
    );
  }

  return { renderSeq, renderPair, renderMode, renderEditors, renderScene, renderView };
}
