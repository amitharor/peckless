/**
 * Marks the root with data-scrolled once the window has scrolled at all, so
 * a glass header can fade in its scroll edge effect (docs/design.md) only
 * when content is actually passing beneath it.
 */
export function followScroll(): void {
  let frame = 0;
  const mark = () => {
    frame = 0;
    document.documentElement.toggleAttribute("data-scrolled", window.scrollY > 4);
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!frame) frame = requestAnimationFrame(mark);
    },
    { passive: true },
  );
  mark();
}
