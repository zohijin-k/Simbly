// Small, event-driven feedback. Never changes engine time or stored performance values.
export function revealResult(element) {
  element.scrollIntoView({
    block: "nearest",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });
  if (element.matches("section,[tabindex]"))
    element.focus({ preventScroll: true });
}
export function acknowledge(element) {
  if (
    !element?.isConnected ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  element.getAnimations().forEach((a) => a.cancel());
  element.animate(
    [
      { backgroundColor: "var(--interaction-tint)" },
      { backgroundColor: "transparent" },
    ],
    { duration: 500, easing: "ease-out" },
  );
}
