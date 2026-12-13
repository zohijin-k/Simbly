// Small DOM helpers. No inline style attributes (CSP style-src 'self').

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, string|number|boolean|Record<string,string>|EventListener|null|undefined> & {onkeydown?:(event:KeyboardEvent)=>void}} [attrs]
 * @param {...(Node|string|number|boolean|null|undefined|Array<unknown>)} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = /** @type {string} */ (v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function")
      el.addEventListener(k.slice(2), v);
    else if (k === "text") el.textContent = /** @type {string} */ (v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, /** @type {string} */ (v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const CLASS_INFO = {
  Measured: { sym: "●", ko: "실측", tip: "직접 측정한 값" },
  Modeled: {
    sym: "◐",
    ko: "모델 추정",
    tip: "사전 등록 검증을 통과한 모델의 추정값",
  },
  Illustrative: {
    sym: "◇",
    ko: "예시",
    tip: "원리를 보여주기 위한 가상 설정. 예측이 아님",
  },
  Unknown: { sym: "?", ko: "미확인", tip: "근거가 부족해 값을 표시하지 않음" },
};

export function evTag(cls, extra = "") {
  const i = CLASS_INFO[cls] ?? CLASS_INFO.Unknown;
  return h(
    "span",
    { class: `ev ev-${cls.toLowerCase()}`, title: i.tip, "data-class": cls },
    `${i.sym} ${i.ko}${extra ? " · " + extra : ""}`,
  );
}

export const fmtS = (s, d = 2) =>
  s === null || s === undefined ? "—" : `${s.toFixed(d)} s`;
export const fmtMs = (ms, d = 1) =>
  ms === null || ms === undefined ? "—" : `${ms.toFixed(d)} ms`;
export const fmtPct = (x, d = 1) =>
  x === null || x === undefined ? "—" : `${(x * 100).toFixed(d)}%`;
export const signedPct = (x) =>
  x === null || x === undefined
    ? "—"
    : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;

let toastTimer;
export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

export function segmented({ label, options, value, onChange, name = undefined, className = "seg" }) {
  const wrap = h("div", {
    class: className,
    role: "radiogroup",
    "aria-label": label,
  });
  for (const o of options) {
    const b = h(
      "button",
      {
        type: "button",
        role: "radio",
        "aria-checked": String(o.value === value),
        "data-value": String(o.value),
        class: o.value === value ? "on" : "",
        name,
      },
      o.label,
    );
    b.addEventListener("click", () => {
      for (const x of wrap.children) {
        x.classList.toggle("on", x === b);
        x.setAttribute("aria-checked", String(x === b));
      }
      onChange(o.value);
    });
    wrap.append(b);
  }
  return wrap;
}

export function cssVar(name) {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

export function download(filename, text) {
  const a = h("a", {
    href: URL.createObjectURL(new Blob([text], { type: "application/json" })),
    download: filename,
  });
  document.body.append(a);
  a.click();
  setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 0);
}

const SESSION_LABELS = {
  v2run2: "2026-11-29 · v2 확증 측정",
  v2run1: "2026-11-29 · v2 탐색 측정",
  xs1: "2026-11-29 · 교차 측정 세션 1",
  xs2: "2026-11-29 · 교차 측정 세션 2 (텔레메트리 일부 누락)",
};
export function sessionLabel(session) {
  if (SESSION_LABELS[session]) return SESSION_LABELS[session];
  const m = /^evp(\d+)-a(\d+)$/.exec(session ?? "");
  if (m) return `2026-11-30 · EVP-${m[1]} 시도 ${m[2]} (타일 기록)`;
  const d = /^dev(\d+)-a(\d+)$/.exec(session ?? "");
  return d
    ? `2026-11-30 · DEV-${d[1]} 시도 ${d[2]} (tsc 실행 기록)`
    : (session ?? "");
}
export function qualityText(q) {
  if (!q) return "";
  if (q.cellRepeatability === "fail")
    return `반복성 기준 미달 (이 조건 CV ${(q.cellCv * 100).toFixed(1)}%)`;
  if (q.cellRepeatability === "pass" && q.repeatability === "fail")
    return `이 조건 CV ${(q.cellCv * 100).toFixed(1)}% · 전체 반복성 판정은 실패 (${q.protocol})`;
  if (q.cellRepeatability === "pass") return "반복성 기준 통과";
  if (q.repeatability === "fail") return `반복성 기준 실패 (${q.protocol})`;
  if (q.repeatability === "pass") return `반복성 기준 통과 (${q.protocol})`;
  return "";
}

/** Transport controls shared by task studios. Buttons carry data-action for tests. */
export function transport({
  onRun,
  onPause,
  onReset,
  extra = [],
  singleAction = false,
  runLabel = "실행",
  doneLabel = /** @type {string|(()=>string)} */ ("다시 비교하기"),
}) {
  let currentState = "idle";
  const pauseBtn = h(
    "button",
    {
      type: "button",
      class: "btn",
      "data-action": "pause",
      disabled: true,
      hidden: singleAction,
    },
    "멈추기",
  );
  const runBtn = h(
    "button",
    { type: "button", class: "btn primary", "data-action": "run" },
    "실행",
  );
  const bar = h(
    "div",
    { class: "transport", role: "toolbar", "aria-label": "실행 제어" },
    runBtn,
    pauseBtn,
    h(
      "button",
      {
        type: "button",
        class: "btn",
        "data-action": "reset",
        onclick: () => (onReset(), sync("idle")),
      },
      "초기화",
    ),
    ...extra,
  );
  function sync(st) {
    currentState = st;
    bar.dataset.state = st;
    pauseBtn.disabled = st === "idle" || st === "done";
    pauseBtn.textContent = st === "paused" ? "계속" : "멈추기";
    runBtn.textContent = singleAction
      ? ({
          idle: runLabel,
          running: "멈추기",
          paused: "이어서 보기",
          done: typeof doneLabel === "function" ? doneLabel() : doneLabel,
        }[st] ?? runLabel)
      : st === "done" || st === "paused"
        ? "처음부터 다시 실행"
        : "실행";
  }
  runBtn.addEventListener("click", () => {
    if (
      singleAction &&
      (currentState === "running" || currentState === "paused")
    )
      sync(onPause() ? "paused" : "running");
    else {
      onRun();
      sync("running");
    }
  });
  pauseBtn.addEventListener("click", () =>
    sync(onPause() ? "paused" : "running"),
  );
  return { el: bar, sync };
}

export function viewToggle({ value, onChange, options, className }) {
  return segmented({
    label: "보기 방식",
    value,
    className,
    options: options ?? [
      { value: "side", label: "나란히 비교" },
      { value: "focus", label: "하나씩 집중" },
    ],
    onChange,
  });
}

// Button-based radio groups share the native radio keyboard convention: one Tab stop, arrows to choose.
const enhancedGroups = new WeakSet();
export function enhanceRadioGroups(root) {
  root.querySelectorAll('[role="radiogroup"]').forEach((group) => {
    const options = () =>
      [...group.querySelectorAll('button[role="radio"]')].filter(
        (b) => !b.disabled,
      );
    const sync = () => {
      const buttons = options();
      const selected =
        buttons.find((b) => b.getAttribute("aria-checked") === "true") ??
        buttons[0];
      buttons.forEach((b) => (b.tabIndex = b === selected ? 0 : -1));
    };
    sync();
    if (enhancedGroups.has(group)) return;
    enhancedGroups.add(group);
    group.addEventListener("click", sync);
    group.addEventListener("keydown", (e) => {
      const buttons = options();
      const i = buttons.indexOf(document.activeElement);
      if (i < 0 || !buttons.length) return;
      const next = ["ArrowRight", "ArrowDown"].includes(e.key)
        ? (i + 1) % buttons.length
        : ["ArrowLeft", "ArrowUp"].includes(e.key)
          ? (i + buttons.length - 1) % buttons.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : null;
      if (next === null) return;
      e.preventDefault();
      const button = buttons[next];
      button.click();
      // Some editors replace their own group on change. Focus its replacement by name/value.
      const target = button.isConnected
        ? button
        : [...root.querySelectorAll('button[role="radio"]')].find(
            (b) =>
              b.name === button.name &&
              b.dataset.value === button.dataset.value,
          );
      target?.focus({ preventScroll: true });
      sync();
    });
  });
}

const keep = (kids) =>
  kids
    .flat(Infinity)
    .filter((c) => c !== null && c !== undefined && c !== false);
/** append / replaceChildren that skip null, undefined and false (the DOM would print them as text). */
export const add = (el, ...kids) => el.append(...keep(kids));
export const fill = (el, ...kids) => el.replaceChildren(...keep(kids));
