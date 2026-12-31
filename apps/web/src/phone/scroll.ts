import { type RefObject, useEffect, useState } from "react";

/**
 * What the glass bars need to know about scrolling (docs/mobile.md):
 *
 * - `scrolled`: content has gone under the top bar, so the scroll edge
 *   effect fades in to keep the bar's controls readable over it.
 * - `titled`: the large title has scrolled away, so its compact copy shows
 *   in the top bar, as iOS swaps a large title for an inline one.
 * - `minimized`: scrolling down to read shrinks the tab bar to the current
 *   tab; scrolling back up, reaching the top, or tapping it brings it back.
 */
export interface ScrollChrome {
  readonly scrolled: boolean;
  readonly titled: boolean;
  readonly minimized: boolean;
  readonly expand: () => void;
}

/** How far a scroll must travel before the tab bar changes size. */
const TRAVEL = 8;
/** Never minimized this close to the top. */
const NEAR_TOP = 96;

export function scrollChrome(
  previous: { minimized: boolean; y: number },
  y: number,
): { minimized: boolean; y: number } {
  if (y < NEAR_TOP) return { minimized: false, y };
  if (y > previous.y + TRAVEL) return { minimized: true, y };
  if (y < previous.y - TRAVEL) return { minimized: false, y };
  // Small movements keep the state and the reference point.
  return previous;
}

export function useScrollChrome(
  title: RefObject<HTMLElement | null>,
  minimizable: boolean,
  /** Changes when the page under the bars changes (a new tab). */
  page: string,
): ScrollChrome {
  const [state, setState] = useState({ scrolled: false, titled: false, minimized: false });

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page starts at the top, expanded
  useEffect(() => {
    let last = { minimized: false, y: window.scrollY };
    let frame = 0;
    const measure = () => {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      last = minimizable ? scrollChrome(last, y) : { minimized: false, y };
      const box = title.current?.getBoundingClientRect();
      const titled = box ? box.bottom < 56 : y > 80;
      setState((current) =>
        current.scrolled === y > 4 &&
        current.titled === titled &&
        current.minimized === last.minimized
          ? current
          : { scrolled: y > 4, titled, minimized: last.minimized },
      );
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [title, minimizable, page]);

  return {
    ...state,
    expand: () => setState((current) => ({ ...current, minimized: false })),
  };
}
