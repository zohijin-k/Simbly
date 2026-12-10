
const KEYMAP = {
  KeyW: ["forward", 1],
  ArrowUp: ["forward", 1],
  KeyS: ["forward", -1],
  ArrowDown: ["forward", -1],
  KeyA: ["turn", -1],
  ArrowLeft: ["turn", -1],
  KeyD: ["turn", 1],
  ArrowRight: ["turn", 1],
  KeyQ: ["strafe", -1],
  KeyE: ["strafe", 1],
};

export function createFrameInput({
  grid, resume, push, state,
}) {
  function onKey(e) {
    const m = KEYMAP[e.code];
    if (!m || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!grid.contains(document.activeElement)) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    )
      return;
    e.preventDefault();
    if (state.paused) resume();
    const val = e.type === "keydown" ? m[1] : 0;
    if (e.repeat || state.held[m[0]] === val) return;
    state.held = { ...state.held, [m[0]]: val };
    push({ kind: "axes", ...state.held }, e.timeStamp);
  }
  let drag = null;
  function onPointerDown(e) {
    if (!(e.target instanceof HTMLCanvasElement)) return;
    e.target.focus({ preventScroll: true });
    if (state.paused) resume();
    grid.dataset.dragging = "true";
    drag = { x: e.clientX, y: e.clientY };
    e.target.setPointerCapture?.(e.pointerId);
    push({ kind: "manual" }, e.timeStamp);
  }
  function onPointerMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    drag = { x: e.clientX, y: e.clientY };
    push({ kind: "look", dyaw: dx * 0.006, dmove: -dy * 0.02 }, e.timeStamp);
  }
  const onPointerUp = () => {
    drag = null;
    delete grid.dataset.dragging;
  };
  return { onKey, onPointerDown, onPointerMove, onPointerUp };
}
