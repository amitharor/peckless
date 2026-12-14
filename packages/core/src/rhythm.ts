import { baseKey } from "./layout.js";
import type { SessionState } from "./session.js";

/**
 * Rhythm: how evenly the keys were pressed.
 *
 * Fast typists are not people who press some keys very quickly; they are
 * people with no slow keys. Evenness is one minus the spread of the gaps
 * between clean keystrokes relative to their average, so 100% is a
 * metronome and a run with long pauses scores low.
 */
export interface Rhythm {
  /** 0 to 1, or null when there were too few clean keystrokes to say. */
  readonly evenness: number | null;
  /** The typical gap between clean keystrokes, in milliseconds. */
  readonly medianMs: number | null;
  /** Keys that were waited on for at least twice the typical gap, worst first. */
  readonly hesitations: ReadonlyArray<{ key: string; count: number }>;
}

const MIN_GAPS = 8;
/** Longer than this is a break, not part of the rhythm. */
const MAX_GAP_MS = 2000;
const HESITATION_FACTOR = 2;

/** Gaps between clean keystrokes in a row, each with the key it led to. */
export function cleanGaps(session: SessionState): { key: string; ms: number }[] {
  const gaps: { key: string; ms: number }[] = [];
  let previous: (typeof session.attempts)[number] | undefined;
  for (const attempt of session.attempts) {
    const clean = attempt.actual === attempt.expected;
    const follows =
      previous !== undefined &&
      previous.position === attempt.position - 1 &&
      previous.actual === previous.expected;
    if (clean && follows && previous) {
      const ms = attempt.atMs - previous.atMs;
      if (ms <= MAX_GAP_MS) gaps.push({ key: baseKey(attempt.expected), ms });
    }
    previous = attempt;
  }
  return gaps;
}

export function rhythmOf(session: SessionState): Rhythm {
  const gaps = cleanGaps(session);
  if (gaps.length < MIN_GAPS) return { evenness: null, medianMs: null, hesitations: [] };

  const values = gaps.map((gap) => gap.ms);
  const mean = values.reduce((sum, ms) => sum + ms, 0) / values.length;
  const variance = values.reduce((sum, ms) => sum + (ms - mean) ** 2, 0) / values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const medianMs = sorted[Math.floor(sorted.length / 2)] ?? mean;

  const waits = new Map<string, number>();
  for (const gap of gaps) {
    if (gap.key !== " " && gap.ms >= medianMs * HESITATION_FACTOR) {
      waits.set(gap.key, (waits.get(gap.key) ?? 0) + 1);
    }
  }
  return {
    evenness: mean === 0 ? 1 : Math.max(0, 1 - Math.sqrt(variance) / mean),
    medianMs,
    hesitations: [...waits]
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
  };
}
