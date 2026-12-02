import { GUIDE_ROWS, HOME_KEYS, SHIFT_LEFT, SHIFT_RIGHT } from "@peckless/core";
import { forwardRef } from "react";
import styles from "./PracticeView.module.css";

/** How far each row is pushed right, as on a real staggered keyboard. */
const INDENT = [0, 0.55, 0.85, 0];

/**
 * The finger guide keyboard. React renders it once; the controller then
 * highlights the next key directly, so the guide never slows typing.
 */
export const Keyboard = forwardRef<HTMLDivElement, { hidden: boolean }>(function Keyboard(
  { hidden },
  ref,
) {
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
              <span data-key={SHIFT_LEFT} className={`${styles.key} ${styles.shiftKey}`}>
                shift
              </span>
            )}
            {[...row].map((key) => (
              <span
                key={key}
                data-key={key}
                className={HOME_KEYS.includes(key) ? `${styles.key} ${styles.homeKey}` : styles.key}
              >
                {key}
              </span>
            ))}
            {last && (
              <span data-key={SHIFT_RIGHT} className={`${styles.key} ${styles.shiftKey}`}>
                shift
              </span>
            )}
          </div>
        );
      })}
      <div className={styles.keyRow} style={{ paddingLeft: "calc(var(--k) * 3.7)" }}>
        <span data-key=" " className={`${styles.key} ${styles.spaceKey}`}>
          space
        </span>
      </div>
    </div>
  );
});
