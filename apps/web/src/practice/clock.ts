import {
  keyOutcomes,
  measureTimerResolution,
  type SessionState,
  type SessionSummary,
} from "@peckless/core";

let measured = false;
let resolution: number | null = null;

/** The smallest step this browser's clock reports, measured once per visit. */
export function timerResolutionMs(): number | null {
  if (!measured) {
    measured = true;
    resolution = measureTimerResolution(() => performance.now());
  }
  return resolution;
}

/**
 * A summary as it is saved: with the precision of the clock that timed it
 * and what happened to each key, for studying progress later.
 */
export function savedSummary(summary: SessionSummary, state: SessionState) {
  return { ...summary, timerResolutionMs: timerResolutionMs(), keys: keyOutcomes(state) };
}
