// Service presentation pauses only its display clock; engine jobs and completion values stay unchanged.
export function observePlayback(root, clock) {
  let visible = true,
    autoPaused = false;
  function update() {
    if (document.hidden || !visible) {
      if (clock.running) autoPaused = clock.pause();
    } else if (autoPaused) {
      autoPaused = false;
      clock.resume();
    }
    root.dataset.activity = autoPaused
      ? "suspended"
      : clock.running
        ? "running"
        : "idle";
  }
  const observer =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(([e]) => {
          visible = e.isIntersecting;
          update();
        });
  observer?.observe(root);
  document.addEventListener("visibilitychange", update);
  return {
    update,
    destroy() {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
    },
  };
}
