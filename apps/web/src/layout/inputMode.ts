/**
 * How the next run is typed on this device. "physical" is the ranked path:
 * runs are saved, set bests and teach the model. "preview" is touchscreen
 * typing, shown but never saved, so thumbs and autocorrect can't pollute the
 * physical keyboard record.
 *
 * Only a touch screen offers the choice. It is kept per device, not synced: a
 * phone with a Bluetooth keyboard and the same phone without one are the same
 * account but different hands.
 */
export type InputMode = "physical" | "preview";

const KEY = "peckless.input.v1";

export function isTouchScreen(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

/** The mode to start in: a fine pointer is always physical. */
export function initialInputMode(touch: boolean, stored: string | null): InputMode {
  if (!touch) return "physical";
  return stored === "physical" ? "physical" : "preview";
}

export function loadInputMode(touch: boolean): InputMode {
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(KEY);
  } catch {
    // Private mode or storage turned off: start in preview, nothing is lost.
  }
  return initialInputMode(touch, stored);
}

export function saveInputMode(mode: InputMode): void {
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    // The choice still holds for this visit.
  }
}
