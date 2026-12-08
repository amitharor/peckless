import {
  cleanGaps,
  histogram,
  keyOutcomes,
  measureTimerResolution,
  rhythmOf,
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
/** Gaps between clean keys are binned 30 ms wide, up to 600 ms. */
export const GAP_BIN_MS = 30;
export const GAP_BINS = 20;

export function savedSummary(summary: SessionSummary, state: SessionState) {
  const timeline = speedTimeline(state);
  return {
    ...summary,
    timerResolutionMs: timerResolutionMs(),
    keys: keyOutcomes(state),
    errorKinds: Object.fromEntries(summarizeErrors(state).map((item) => [item.kind, item.count])),
    thirds: thirdsOf(timeline),
    /** Fastest five seconds of the run. */
    peakWpm: timeline.points.length ? Math.max(...timeline.points.map((point) => point.wpm)) : null,
    evenness: rhythmOf(state).evenness,
    gaps: histogram(
      cleanGaps(state).map((gap) => gap.ms),
      0,
      GAP_BIN_MS * GAP_BINS,
      GAP_BINS,
    ),
  };
}
