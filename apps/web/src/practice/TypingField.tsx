import type { KeyboardEventHandler, Ref } from "react";
import styles from "./PracticeView.module.css";

interface Props {
  readonly ref: Ref<HTMLTextAreaElement>;
  readonly inactive?: boolean;
  readonly physical?: boolean;
  readonly onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
}

/**
 * The invisible field that receives every keystroke. It stays mounted and
 * empty; the controller turns its edits into session events.
 *
 * It is a textarea on purpose. Password managers offer saved sign ins on
 * single line text inputs, which put a popup over the typing screen on any
 * site with a saved passkey. They leave textareas alone. The data attributes
 * tell the common ones (1Password, LastPass, Bitwarden, Dashlane) and
 * Grammarly to stay out as well.
 */
export function TypingField({ ref, onKeyDown, inactive = false, physical = false }: Props) {
  return (
    <textarea
      ref={ref}
      className={styles.input}
      rows={1}
      data-typing-input=""
      inputMode={physical ? "none" : "text"}
      tabIndex={inactive ? -1 : undefined}
      disabled={inactive}
      aria-label="Typing input"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      data-1p-ignore="true"
      data-lpignore="true"
      data-bwignore="true"
      data-form-type="other"
      data-gramm="false"
      data-gramm_editor="false"
      data-enable-grammarly="false"
      onKeyDown={onKeyDown}
    />
  );
}
