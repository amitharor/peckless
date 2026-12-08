import { autoTargetWpm } from "@peckless/core";
import { prefs } from "../settings/prefs.js";
import { loadHistory } from "./history.js";

/** The speed keys are trained toward: the typist's choice, or one that follows them. */
export function targetWpm(): number {
  const chosen = prefs().targetWpm;
  if (chosen !== null) return chosen;
  // History is newest first; the target wants the runs in the order they happened.
  const speeds = loadHistory()
    .filter((entry) => entry.comparable)
    .map((entry) => entry.wpm)
    .reverse();
  return autoTargetWpm(speeds);
}
