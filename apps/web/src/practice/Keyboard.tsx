import { fingerFor, GUIDE_ROWS, HOME_KEYS, SHIFT_LEFT, SHIFT_RIGHT } from "@peckless/core";
import { forwardRef } from "react";
import styles from "./PracticeView.module.css";

/** How far each row is pushed right, as on a real staggered keyboard. */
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

/** A short id for the finger that presses a key, used to color and light it. */
export function fingerSlug(char: string): string {
  return SLUGS[fingerFor(char) ?? ""] ?? "";
}

/** One hand, drawn as a palm and five fingers that can light up one at a time. */
function Hand({ side }: { side: "l" | "r" }) {
  const fingers = [
    { f: "p", x: 6, h: 40 },
    { f: "r", x: 28, h: 54 },
    { f: "m", x: 50, h: 60 },
    { f: "i", x: 72, h: 52 },
  ];
  return (
    <svg
      className={styles.hand}
      viewBox="0 0 124 112"
      aria-hidden="true"
      style={side === "r" ? { transform: "scaleX(-1)" } : undefined}
    >
      <rect className={styles.palm} x="4" y="58" width="92" height="50" rx="20" />
      {fingers.map((finger) => (
        <rect
          key={finger.f}
          className={styles.finger}
          data-f={side + finger.f}
          x={finger.x}
          y={66 - finger.h}
          width="19"
          height={finger.h + 12}
          rx="9.5"
        />
      ))}
      <rect
        className={styles.finger}
        data-f="th"
        x="92"
        y="56"
        width="19"
        height="44"
        rx="9.5"
        transform="rotate(-38 101 96)"
      />
    </svg>
  );
}

/**
 * The guide keyboard with both hands. Every key is tinted by the finger that
 * owns it. React renders it once; the controller then lights the next key and
 * its finger directly, so the guide never slows typing.
 */
export const Keyboard = forwardRef<
  HTMLDivElement,
  { hidden: boolean; lit?: string | undefined; hands?: boolean | undefined }
>(function Keyboard({ hidden, lit = "", hands = false }, ref) {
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
    <div ref={ref} className={styles.keyboard} hidden={hidden} aria-hidden="true">
      {GUIDE_ROWS.map((row, index) => {
        const last = index === GUIDE_ROWS.length - 1;
        return (
          <div
            key={row}
            className={styles.keyRow}
            style={{ paddingLeft: `calc(var(--k) * ${INDENT[index] ?? 0})` }}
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
      <div className={styles.keyRow} style={{ paddingLeft: "calc(var(--k) * 3.7)" }}>
        <span data-key=" " data-f="th" className={`${styles.key} ${styles.spaceKey}`}>
          space
        </span>
      </div>
      {hands && (
        <div className={styles.hands}>
          <Hand side="l" />
          <Hand side="r" />
        </div>
      )}
    </div>
  );
});
