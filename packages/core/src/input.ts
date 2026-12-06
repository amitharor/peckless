import type { SessionEvent } from "./session.js";

/** One edit as the browser reported it, on `beforeinput` or on `input`. */
export interface BrowserEdit {
  /** `InputEvent.inputType`; empty when the browser did not say. */
  readonly inputType: string;
  readonly data: string | null;
  /** False for an event a script dispatched itself. */
  readonly trusted: boolean;
}

/** A session event before the controller stamps it with a time. */
type Untimed<E> = E extends unknown ? Omit<E, "at"> : never;
export type Edit = Untimed<SessionEvent>;

const PASTE_TYPES = new Set([
  "insertFromPaste",
  "insertFromPasteAsQuotation",
  "insertFromDrop",
  "insertFromYank",
  "insertReplacementText",
  "insertTranspose",
]);

const KNOWN_NO_OPS = new Set([
  "insertLineBreak",
  "insertParagraph",
  "deleteContentForward",
  "deleteWordBackward",
  "deleteWordForward",
  "deleteSoftLineBackward",
  "deleteSoftLineForward",
  "deleteHardLineBackward",
  "deleteHardLineForward",
  "deleteByCut",
  "deleteByDrag",
  "historyUndo",
  "historyRedo",
]);

/**
 * Turns one browser edit into the session event it stands for, or null when
 * it changes nothing. The same rules judge `beforeinput` and an `input` event
 * that arrived without one, so both routes score a keystroke identically.
 *
 * Anything that is not recognisably one keystroke is never guessed at: it
 * marks the session instead, and the session stops being comparable.
 */
export function interpretEdit(edit: BrowserEdit): Edit | null {
  if (!edit.trusted) return { type: "unverified" };
  const { inputType, data } = edit;
  if (inputType === "insertText") {
    // The reducer scores one character and flags longer insertions as paste.
    return data ? { type: "insert", char: data } : null;
  }
  if (inputType === "deleteContentBackward") return { type: "backspace" };
  if (PASTE_TYPES.has(inputType)) return { type: "paste" };
  if (inputType.includes("Composition")) return { type: "composition" };
  if (KNOWN_NO_OPS.has(inputType) || inputType.startsWith("format")) return null;
  // No input type, or one this contract has never seen.
  return { type: "unverified" };
}
