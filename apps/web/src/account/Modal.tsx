import { type ReactNode, useEffect, useRef } from "react";
import styles from "./Account.module.css";

/**
 * Every panel in Peckless opens through this: one look, one behavior.
 * It closes on Escape, on its Close button and on a click outside it.
 */
export function Modal({
  onClose,
  labelledBy,
  wide = false,
  children,
}: {
  onClose: () => void;
  labelledBy?: string | undefined;
  wide?: boolean | undefined;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog natively
    <dialog
      ref={ref}
      className={wide ? `${styles.panel} ${styles.wide}` : styles.panel}
      aria-labelledby={labelledBy}
      onClose={onClose}
      // The dialog element itself is only hit by a click on the backdrop:
      // its content sits in the inner box.
      onClick={(event) => {
        if (event.target === event.currentTarget) ref.current?.close();
      }}
    >
      <div className={styles.inner}>
        {children}
        <button type="button" className={styles.close} onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
