import { fingerFor, GUIDE_ROWS, HOME_KEYS, SHIFT_LEFT, SHIFT_RIGHT } from "@peckless/core";
import type { RefObject } from "react";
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

/**
 * The guide: a keyboard docked to the bottom edge of the window, as wide as
 * the window allows. It slides up when it is wanted and back down when it is
 * not. React renders it once; after that the controller drives it directly,
 * so it never slows typing.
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
    <div className={styles.dock} data-dock data-open={!hidden} aria-hidden="true">
      <p className={styles.dockHint}>
        <span ref={fingerRef} />
      </p>
      <div ref={keyboardRef} className={styles.keyboard}>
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
      </div>
    </div>
  );
}
