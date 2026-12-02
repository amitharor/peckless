import { fingerFor, GUIDE_ROWS, HOME_KEYS, SHIFT_LEFT, SHIFT_RIGHT } from "@peckless/core";
import { type RefObject, useEffect, useRef } from "react";
import styles from "./PracticeView.module.css";

/** How far each row is pushed right, in keys, as on a real staggered keyboard. */
const INDENT = [0, 0.55, 0.85, 0];

const SLUGS: Readonly<Record<string, string>> = {
  "left pinky": "lp",
  "left ring finger": "lr",
  "left middle finger": "lm",
  "left index finger": "li",
  "right index finger": "ri",
  "right middle finger": "rm",
  "right ring finger": "rr",
  "right pinky": "rp",
  thumb: "th",
};

/** A short id for the finger that presses a key. */
export function fingerSlug(char: string): string {
  return SLUGS[fingerFor(char) ?? ""] ?? "";
}

/** The event the typing controller sends when the next key changes. */
export const NEXT_KEY_EVENT = "peckless:next";

interface Point {
  x: number;
  y: number;
}

/** Home key, finger id and how far below the knuckle line each knuckle sits. */
const HANDS = [
  {
    side: "l",
    homes: "asdf",
    ids: ["lp", "lr", "lm", "li"],
    drop: [0.34, 0.1, 0, 0.12],
    toward: 1,
  },
  {
    side: "r",
    homes: "jkl;",
    ids: ["ri", "rm", "rr", "rp"],
    drop: [0.12, 0, 0.1, 0.34],
    toward: -1,
  },
] as const;

/**
 * Draws both hands over the keyboard, measured from the real key positions,
 * with each fingertip resting on its home key. A finger that has a key to
 * press is drawn reaching to that key, which is the whole lesson in one
 * picture: this finger, from here, to there.
 */
function drawHands(board: HTMLElement, svg: SVGSVGElement, targets: ReadonlyArray<string>): void {
  const keys = new Map<string, HTMLElement>();
  for (const key of board.querySelectorAll<HTMLElement>("[data-key]")) {
    keys.set(key.dataset.key ?? "", key);
  }
  const center = (id: string): Point | null => {
    const key = keys.get(id);
    // Fingertips land on the lower half of a key, so its label stays readable.
    return key
      ? { x: key.offsetLeft + key.offsetWidth / 2, y: key.offsetTop + key.offsetHeight * 0.82 }
      : null;
  };
  const sample = keys.get("f");
  const space = center(" ");
  if (!sample || !space || board.offsetWidth === 0) return;
  const kw = sample.offsetWidth;
  const kh = sample.offsetHeight;
  const thick = Math.min(kw * 0.62, kh * 1.02);
  const height = board.offsetHeight + kh * 2.2;
  svg.setAttribute("viewBox", `0 0 ${board.offsetWidth} ${height}`);
  svg.style.height = `${height}px`;

  // Which finger each wanted key belongs to, and where that key is.
  const reach = new Map<string, Point>();
  for (const id of targets) {
    const key = keys.get(id);
    const at = center(id);
    if (key && at) reach.set(key.dataset.f ?? "", at);
  }
  const knuckles = space.y + kh * 0.55;
  const finger = (from: Point, to: Point, active: boolean, width = thick) => {
    // Stop the fingertip just short of the key center so the label stays readable.
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const tip = {
      x: to.x - ((to.x - from.x) / length) * width * 0.1,
      y: to.y - ((to.y - from.y) / length) * width * 0.1,
    };
    const line = `x1="${from.x}" y1="${from.y}" x2="${tip.x}" y2="${tip.y}"`;
    const angle = (Math.atan2(tip.y - from.y, tip.x - from.x) * 180) / Math.PI + 90;
    return `<g class="${active ? styles.fingerOn : styles.fingerOff}">
      <line class="${styles.fingerEdge}" ${line} stroke-width="${width + 4}" />
      <line class="${styles.fingerFill}" ${line} stroke-width="${width}" />
      <ellipse class="${styles.nail}" cx="${tip.x}" cy="${tip.y}" rx="${width * 0.26}" ry="${width * 0.34}"
        transform="rotate(${angle} ${tip.x} ${tip.y})" />
    </g>`;
  };

  let markup = "";
  for (const hand of HANDS) {
    const homes = [...hand.homes].map((key) => center(key));
    if (homes.some((point) => point === null)) return;
    const points = homes as Point[];
    const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
    const palm = { x: cx + hand.toward * kw * 0.25, y: knuckles + kh * 1.25 };
    markup += `<path class="${styles.palm}" d="M ${palm.x - kw * 2.2} ${height}
      L ${palm.x - kw * 2.2} ${palm.y} Q ${palm.x - kw * 2.2} ${knuckles - kh * 0.25} ${palm.x} ${knuckles - kh * 0.3}
      Q ${palm.x + kw * 2.2} ${knuckles - kh * 0.25} ${palm.x + kw * 2.2} ${palm.y} L ${palm.x + kw * 2.2} ${height} Z" />`;
    const thumbFrom = { x: palm.x + hand.toward * kw * 1.75, y: knuckles + kh * 0.95 };
    const thumbTo = { x: space.x - hand.toward * kw * 0.85, y: space.y + kh * 0.05 };
    markup += finger(thumbFrom, thumbTo, hand.side === "l" ? false : reach.has("th"), thick * 1.08);
    points.forEach((home, index) => {
      const id = hand.ids[index] ?? "";
      const from = {
        x: home.x + (palm.x - home.x) * 0.24,
        y: knuckles + (hand.drop[index] ?? 0) * kh,
      };
      markup += finger(from, reach.get(id) ?? home, reach.has(id));
    });
  }
  svg.innerHTML = markup;
}

/**
 * The guide: a keyboard docked to the bottom edge of the window, as wide as
 * the window allows, with two hands resting on it. React renders it once;
 * after that the controller drives it directly, so it never slows typing.
 */
export function GuideDock({
  keyboardRef,
  fingerRef,
  hidden,
  lit = "",
}: {
  keyboardRef?: RefObject<HTMLDivElement | null> | undefined;
  fingerRef?: RefObject<HTMLSpanElement | null> | undefined;
  hidden: boolean;
  /** Keys to show as "press these", for a lesson's intro. */
  lit?: string | undefined;
}) {
  const ownRef = useRef<HTMLDivElement>(null);
  const boardRef = keyboardRef ?? ownRef;
  const handsRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const board = boardRef.current;
    const svg = handsRef.current;
    if (!board || !svg) return;
    let targets: ReadonlyArray<string> = [...lit];
    const draw = () => drawHands(board, svg, targets);
    const onNext = (event: Event) => {
      targets = (event as CustomEvent<string[]>).detail;
      draw();
    };
    board.addEventListener(NEXT_KEY_EVENT, onNext);
    const resize = new ResizeObserver(draw);
    resize.observe(board);
    draw();
    return () => {
      board.removeEventListener(NEXT_KEY_EVENT, onNext);
      resize.disconnect();
    };
  }, [boardRef, lit]);

  const keyClass = (key: string, extra = "") =>
    [
      styles.key,
      extra,
      HOME_KEYS.includes(key) ? styles.homeKey : "",
      lit.includes(key) ? styles.nextKey : "",
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <div className={styles.dock} data-dock hidden={hidden} aria-hidden="true">
      <p className={styles.dockHint}>
        <span ref={fingerRef} />
      </p>
      <div ref={boardRef} className={styles.keyboard}>
        {GUIDE_ROWS.map((row, index) => {
          const last = index === GUIDE_ROWS.length - 1;
          return (
            <div
              key={row}
              className={styles.keyRow}
              style={{ paddingLeft: `calc((var(--kw) + var(--kg)) * ${INDENT[index] ?? 0})` }}
            >
              {last && (
                <span
                  data-key={SHIFT_LEFT}
                  data-f="lp"
                  className={keyClass(SHIFT_LEFT, styles.shiftKey)}
                >
                  shift
                </span>
              )}
              {[...row].map((key) => (
                <span key={key} data-key={key} data-f={fingerSlug(key)} className={keyClass(key)}>
                  {key}
                </span>
              ))}
              {last && (
                <span
                  data-key={SHIFT_RIGHT}
                  data-f="rp"
                  className={keyClass(SHIFT_RIGHT, styles.shiftKey)}
                >
                  shift
                </span>
              )}
            </div>
          );
        })}
        <div
          className={styles.keyRow}
          style={{ paddingLeft: "calc((var(--kw) + var(--kg)) * 3.75)" }}
        >
          <span data-key=" " data-f="th" className={`${styles.key} ${styles.spaceKey}`}>
            space
          </span>
        </div>
        <svg ref={handsRef} className={styles.handsLayer} aria-hidden="true" />
      </div>
    </div>
  );
}
