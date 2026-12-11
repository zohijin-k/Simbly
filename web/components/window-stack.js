export function arrangeWindowStack(windowNodes, windowOrder, activeProgram) {
  const count = windowOrder.length;
  const spreadX = Math.min(30, Math.max(0, count - 1) * 10);
  const spreadY = Math.min(28, Math.max(0, count - 1) * 9);
  windowOrder.forEach((id, index) => {
    const node = windowNodes.get(id);
    if (!node) return;
    const step = count > 1 ? index / (count - 1) : 0;
    node.style.left = `${step * spreadX}%`;
    node.style.top = `${step * spreadY}%`;
    node.style.width = `${100 - spreadX}%`;
    node.style.height = `${100 - spreadY}%`;
    node.style.zIndex = String(index + 1);
    const front = id === activeProgram;
    node.dataset.front = String(front);
    const handle = node.querySelector(".c-workspace__raise");
    handle.setAttribute("aria-pressed", String(front));
    handle.disabled = !front;
    handle.tabIndex = front ? 0 : -1;
    node.querySelector(".c-workspace__close").hidden = !front;
  });
}
