import {
  cleanGaps,
  histogram,
  keyOutcomes,
  measureTimerResolution,
  rhythmOf,
  runDetail,
  type SessionState,
  type SessionSummary,
  speedTimeline,
  summarizeErrors,
  thirdsOf,
  wordOutcomes,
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
  const detail = runDetail(state);
  return {
    ...summary,
    /** The length the run was set to, or null for a run with no clock. */
    durationMs: state.durationMs,
    /** Second by second speed, raw speed and slips, for charts of this run. */
    perSecond: detail && { wpm: detail.wpm, raw: detail.raw, slips: detail.slips },
    consistency: detail?.consistency ?? null,
    chars: detail?.chars ?? null,
    timerResolutionMs: timerResolutionMs(),
    keys: keyOutcomes(state),
    /** Per word typed in full: times, first try slips, clean ms, timed times. */
    words: wordOutcomes(state),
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
