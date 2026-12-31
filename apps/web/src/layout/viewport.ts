import { useEffect } from "react";

/** How much the visual viewport must shrink before it counts as a keyboard. */
export const KEYBOARD_PX = 120;

/**
 * Whether an on screen keyboard is covering the page. Only while the typing
 * field has focus, at normal zoom, and the visible area has shrunk by more than
 * browser toolbars ever take.
 */
export function keyboardOpen(view: {
  typing: boolean;
  scale: number;
  windowHeight: number;
  visibleHeight: number;
}): boolean {
  return view.typing && view.scale === 1 && view.windowHeight - view.visibleHeight > KEYBOARD_PX;
}

/**
 * Writes the visible height to CSS and marks the root while a keyboard is up.
 * Layout only: React and the typing controller never hear about resizes, and
 * the work runs at most once a frame.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      frame = 0;
      const height = viewport?.height ?? window.innerHeight;
      root.style.setProperty("--visual-height", `${Math.round(height)}px`);
      root.toggleAttribute(
        "data-keyboard-open",
        keyboardOpen({
          typing: document.activeElement?.matches("[data-typing-input]") ?? false,
          scale: viewport?.scale ?? 1,
          windowHeight: window.innerHeight,
          visibleHeight: height,
        }),
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
      root.style.removeProperty("--visual-height");
      root.removeAttribute("data-keyboard-open");
    };
  }, []);
}
