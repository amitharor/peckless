import { useEffect } from "react";

/** A hint, not hardware detection. The choice remains explicit and stable across resize. */
export function startsWithTouch(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

/** Layout-only work. Never subscribe React or the typing controller to viewport events. */
export function useVisualViewport(): void {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      frame = 0;
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      root.style.setProperty("--visual-height", `${Math.round(height)}px`);
      root.style.setProperty("--visual-top", `${Math.round(top)}px`);
      // Ignore pinch zoom and ordinary browser chrome; only a focused typing field
      // with a substantially reduced viewport needs the keyboard layout.
      const typing = document.activeElement?.matches("[data-typing-input]");
      const keyboard = Boolean(
        typing && (viewport?.scale ?? 1) === 1 && window.innerHeight - height > 120,
      );
      root.toggleAttribute("data-keyboard-open", keyboard);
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
      root.style.removeProperty("--visual-top");
      root.removeAttribute("data-keyboard-open");
    };
  }, []);
}
