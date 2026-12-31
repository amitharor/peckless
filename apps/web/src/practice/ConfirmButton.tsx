import { useEffect, useState } from "react";
import styles from "./PracticeView.module.css";

interface Props {
  readonly label: string;
  /** What the second tap does, said on the armed button. */
  readonly confirm: string;
  readonly onConfirm: () => void;
  /** Shown as a symbol (restart's circling arrow) until armed. */
  readonly symbol?: boolean;
}

/**
 * A two tap control for touch screens, in place of the browser's confirm box:
 * the first tap arms it, the second within a few seconds acts. Pressing it
 * never takes focus, so an open on screen keyboard stays open.
 */
export function ConfirmButton({ label, confirm, onConfirm, symbol = false }: Props) {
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
        className={armed ? `${styles.restart} ${styles.armed}` : styles.restart}
        data-symbol={symbol && !armed ? "" : undefined}
        aria-label={symbol && !armed ? label : undefined}
        title={symbol && !armed ? label : undefined}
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
        {armed ? (
          confirm
        ) : symbol ? (
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.2h-4.2"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          label
        )}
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
