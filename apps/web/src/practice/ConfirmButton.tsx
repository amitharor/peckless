import { useEffect, useState } from "react";
import styles from "./PracticeView.module.css";

interface Props {
  readonly label: string;
  /** What the second tap does, said on the armed button. */
  readonly confirm: string;
  readonly onConfirm: () => void;
}

/**
 * A two tap control for touch screens, in place of the browser's confirm box:
 * the first tap arms it, the second within a few seconds acts. Pressing it
 * never takes focus, so an open on screen keyboard stays open.
 */
export function ConfirmButton({ label, confirm, onConfirm }: Props) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <span className={styles.confirm}>
      <button
        type="button"
        className={armed ? `${styles.mobileRestart} ${styles.armed}` : styles.mobileRestart}
        aria-live="polite"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          if (armed) {
            setArmed(false);
            onConfirm();
          } else setArmed(true);
        }}
      >
        {armed ? confirm : label}
      </button>
      {armed && (
        <button
          type="button"
          className={styles.keepGoing}
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            setArmed(false);
          }}
        >
          Keep going
        </button>
      )}
    </span>
  );
}
