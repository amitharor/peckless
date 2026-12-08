import {
  keyOutcomes,
  measureTimerResolution,
  type SessionState,
  type SessionSummary,
  speedTimeline,
  summarizeErrors,
  thirdsOf,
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
 * what happened to each key, what kind of slips were made and how pace held
 * across the run, for studying progress later.
 */
export function savedSummary(summary: SessionSummary, state: SessionState) {
  return {
    ...summary,
    timerResolutionMs: timerResolutionMs(),
    keys: keyOutcomes(state),
    errorKinds: Object.fromEntries(summarizeErrors(state).map((item) => [item.kind, item.count])),
    thirds: thirdsOf(speedTimeline(state)),
  };
}
