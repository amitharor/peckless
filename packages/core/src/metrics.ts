import type { SessionState } from "./session.js";

/** One "word" is five characters, the usual typing test convention. */
export const CHARS_PER_WORD = 5;

export interface SessionSummary {
  readonly elapsedMs: number;
  /** Correct characters standing at the end, per five, per full elapsed minute. */
  readonly wpm: number;
  /** Every inserted character, right or wrong, per five, per full elapsed minute. */
  readonly rawWpm: number;
  /** Share of positions whose first attempt was correct; null with no attempts. */
  readonly firstAttemptAccuracy: number | null;
  readonly positionsAttempted: number;
  readonly firstAttemptErrors: number;
  /** Positions that were wrong at first and are correct at the end. */
  readonly corrections: number;
  readonly correctStanding: number;
  readonly backspaces: number;
  /** False when the session was pasted into, composed or interrupted. */
  readonly comparable: boolean;
}

/**
 * Summarises a session. Elapsed time is the full test interval: it starts at
 * the first scored insertion and long pauses are never removed from it.
 * Pass `now` to summarise a session that is still running.
 */
export function summarizeSession(state: SessionState, now?: number): SessionSummary {
  const end = state.endedAt ?? now ?? state.startedAt;
  const elapsedMs =
    state.startedAt === null || end === null ? 0 : Math.max(0, end - state.startedAt);
  const minutes = elapsedMs / 60_000;

  let positionsAttempted = 0;
  let firstAttemptErrors = 0;
  let corrections = 0;
  let correctStanding = 0;

  for (let position = 0; position < state.target.length; position++) {
    const first = state.firstAttempts[position];
    const standsCorrect = state.typed[position] === state.target[position];
    if (standsCorrect) correctStanding++;
    if (first === null || first === undefined) continue;
    positionsAttempted++;
    if (first === "incorrect") {
      firstAttemptErrors++;
      if (standsCorrect) corrections++;
    }
  }

  // Every extra letter is a key that should not have been pressed.
  positionsAttempted += state.extraCount;
  firstAttemptErrors += state.extraCount;

  const perMinute = (chars: number) => (minutes > 0 ? chars / CHARS_PER_WORD / minutes : 0);

  return {
    elapsedMs,
    wpm: perMinute(correctStanding),
    rawWpm: perMinute(state.insertCount),
    firstAttemptAccuracy:
      positionsAttempted === 0
        ? null
        : (positionsAttempted - firstAttemptErrors) / positionsAttempted,
    positionsAttempted,
    firstAttemptErrors,
    corrections,
    correctStanding,
    backspaces: state.backspaceCount,
    comparable: !state.flags.pasted && !state.flags.composed && !state.flags.blurred,
  };
}
