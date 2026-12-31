import { useEffect, useState } from "react";

/**
 * How the phone app lays itself out, from the space it has rather than the
 * device it is on (Apple, "Designing for iPhone Duo": size classes, not one
 * layout per pose).
 *
 * Bars: Apple moves toolbars and tab bars to a column on the trailing edge
 * wherever height is the scarce side: the Duo's outer display (wider and
 * shorter than other iPhones), the inner display held sideways, and any
 * phone on its side. Only a tall screen keeps bars along the top and bottom.
 * In Safari on the outer display upright, Safari owns that column, so the
 * tabs float above Safari's address bar instead (isStandalone).
 *
 * Columns: a wide screen (the inner display on its side, a tablet) shows
 * one more level of detail in two panes, a stacked layout that becomes two
 * columns when wide, as Apple describes for the inner display. Two, never
 * three, so the gap between them can sit on the hinge. Upright, the inner
 * display is 669 wide: two panes would leave each under 300, so it stays
 * one column, whose even grids still split on the hinge.
 */

export type Bars = "side" | "float" | "bottom";

export interface Layout {
  readonly bars: Bars;
  readonly columns: 1 | 2;
}

/** From this width each of two panes keeps at least about 340 px. */
export const TWO_PANES = 800;
/** Shorter than this, bars along the top and bottom cost too much height. */
const SHORT = 640;

export function layoutFor(width: number, height: number, standalone = true): Layout {
  const sideways = width > height;
  // The outer display upright is about 382 by 580 to 680: short for its
  // width. A regular iPhone upright is under 0.55 wide for its height.
  const stubby = height < SHORT || (height < 720 && width / height >= 0.55);
  return {
    bars: sideways ? "side" : stubby ? (standalone ? "side" : "float") : "bottom",
    columns: width >= TWO_PANES ? 2 : 1,
  };
}

/**
 * In Safari on the outer display upright, Safari itself takes the trailing
 * column for its own buttons and floats its address bar along the bottom,
 * so a rail of the page's own would sit beside Safari's and the two would
 * take a third of the screen. There the tabs float in a glass capsule just
 * above Safari's address bar, following it as it grows and shrinks, and
 * Settings and the account sit by the title. As a home screen app there is
 * no Safari, and the rail shares the column iOS keeps for the time and
 * battery.
 */
export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Where a fold divides the screen, from Safari's Viewport Segments API (a
 * developer preview behind a feature flag in Safari 27.1). Null when the API
 * is missing or the screen is in one piece.
 */
export function foldFrom(
  segments: ReadonlyArray<{ left: number; right: number; top: number; bottom: number }> | null,
): { axis: "vertical" | "horizontal"; start: number; end: number } | null {
  const [first, second] = segments ?? [];
  if (!first || !second) return null;
  // Side by side: the hinge runs top to bottom between them.
  if (second.left >= first.right) return { axis: "vertical", start: first.right, end: second.left };
  if (second.top >= first.bottom) {
    return { axis: "horizontal", start: first.bottom, end: second.top };
  }
  return null;
}

interface PostureNavigator {
  devicePosture?: EventTarget & { type?: string };
}

interface SegmentedWindow {
  viewport?: { segments?: ReadonlyArray<DOMRect> | null };
}

/**
 * Keeps the root element's data-bars, data-columns and data-posture current,
 * and the fold's position in CSS variables, so every layout rule reads one
 * source. Runs on resize, rotation, opening, closing and folding, at most
 * once a frame, and never touches the typing controller.
 */
// Width from the window, which follows the Duo opening and closing at once;
// height from the page box, which stays put while Safari's toolbars slide,
// so a phone never flips to the rail because a toolbar showed.
const measure = (): Layout =>
  layoutFor(
    window.innerWidth || document.documentElement.clientWidth,
    document.documentElement.clientHeight || window.innerHeight,
    isStandalone(),
  );

export function useDisplayLayout(): Layout {
  const [layout, setLayout] = useState<Layout>(measure);
  useEffect(() => {
    const root = document.documentElement;
    const posture = (navigator as PostureNavigator).devicePosture;
    let frame = 0;
    const update = () => {
      frame = 0;
      const next = measure();
      root.dataset.bars = next.bars;
      root.dataset.columns = String(next.columns);
      root.dataset.posture = posture?.type === "folded" ? "folded" : "continuous";
      const fold = foldFrom((window as SegmentedWindow).viewport?.segments ?? null);
      if (fold) {
        root.dataset.fold = fold.axis;
        root.style.setProperty("--fold-start", `${Math.round(fold.start)}px`);
        root.style.setProperty("--fold-end", `${Math.round(fold.end)}px`);
      } else {
        delete root.dataset.fold;
        root.style.removeProperty("--fold-start");
        root.style.removeProperty("--fold-end");
      }
      setLayout((current) =>
        current.bars === next.bars && current.columns === next.columns ? current : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // Opening, closing or turning the Duo moves the app between displays.
    // A resize event alone can arrive before the new size settles, so the
    // page box, orientation and visual viewport are watched too.
    const observer = new ResizeObserver(schedule);
    observer.observe(document.documentElement);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    screen.orientation?.addEventListener("change", schedule);
    posture?.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      screen.orientation?.removeEventListener("change", schedule);
      posture?.removeEventListener("change", schedule);
      for (const key of ["bars", "columns", "posture", "fold"]) delete root.dataset[key];
      root.style.removeProperty("--fold-start");
      root.style.removeProperty("--fold-end");
    };
  }, []);
  return layout;
}
