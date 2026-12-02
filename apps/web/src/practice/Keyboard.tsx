import { HOME_KEYS, KEYBOARD_ROWS } from "@peckless/core";
import { forwardRef } from "react";
import styles from "./PracticeView.module.css";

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
      {KEYBOARD_ROWS.map((row, index) => (
        <div key={row} className={styles.keyRow} style={{ paddingLeft: `${index * 1.6}rem` }}>
          {[...row].map((key) => (
            <span
              key={key}
              data-key={key}
              className={HOME_KEYS.includes(key) ? `${styles.key} ${styles.homeKey}` : styles.key}
            >
              {key}
            </span>
          ))}
        </div>
      ))}
      <div className={styles.keyRow} style={{ paddingLeft: "9rem" }}>
        <span data-key=" " className={`${styles.key} ${styles.spaceKey}`}>
          space
        </span>
      </div>
    </div>
  );
});
