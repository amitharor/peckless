import { baseKey, SHIFT_LEFT, SHIFT_RIGHT, shiftFor } from "./layout.js";
import type { SessionState } from "./session.js";
import { MIN_TREND_SAMPLES, TREND_LENGTH } from "./speed.js";

/**
 * Skill evidence: what Peckless knows about each key and each pair of keys.
 *
 * Evidence is counts of first attempts, smoothed with a weak prior so a few
 * attempts never look like certainty, and faded with a half life so habits
 * that were fixed stop counting. See docs/learning.md.
 */

export const LEARNER_VERSION = "learner_1";

/** Prior belief: about one error in ten, worth ten attempts of evidence. */
export const PRIOR_SUCCESSES = 9;
export const PRIOR_FAILURES = 1;
export const HALF_LIFE_DAYS = 14;

const DAY_MS = 86_400_000;
/** A gap longer than this between two keys is a pause, not a transition. */
const MAX_TRANSITION_MS = 2000;
/** Weight of the newest clean transition in the running average. */
const TIMING_WEIGHT = 0.2;

export interface SkillStat {
  /** First attempts that were correct, as of `lastAt`. */
  readonly successes: number;
  /** First attempts that were incorrect, as of `lastAt`. */
  readonly failures: number;
  /** Running average time of clean transitions into this key or pair. */
  readonly cleanMs: number | null;
  /** Wall clock time (epoch ms) of the last update. */
  readonly lastAt: number;
  /** How many separate days this key or pair has been practiced on. */
  readonly days?: number;
  /**
   * Mean clean time in each recent session, oldest first. Keys only. It is
   * what a forecast is drawn through; `cleanMs` stays the current estimate.
   */
  readonly trend?: ReadonlyArray<number>;
}

export interface SkillProfile {
  readonly version: 1;
  readonly keys: Readonly<Record<string, SkillStat>>;
  readonly pairs: Readonly<Record<string, SkillStat>>;
  readonly sessions: number;
}

export interface SkillEstimate {
  /** Decayed number of attempts behind the estimate. */
  readonly attempts: number;
  /** Decayed number of first attempt errors. */
  readonly errors: number;
  /** Smoothed chance that the next first attempt is wrong. */
  readonly errorRate: number;
  readonly cleanMs: number | null;
}

export function emptyProfile(): SkillProfile {
  return { version: 1, keys: {}, pairs: {}, sessions: 0 };
}

/** How much evidence from `fromMs` is still worth at `toMs`. */
export function decayFactor(fromMs: number, toMs: number): number {
  const days = Math.max(0, toMs - fromMs) / DAY_MS;
  return 0.5 ** (days / HALF_LIFE_DAYS);
}

export function estimate(stat: SkillStat, nowMs: number): SkillEstimate {
  const decay = decayFactor(stat.lastAt, nowMs);
  const successes = stat.successes * decay;
  const failures = stat.failures * decay;
  return {
    attempts: successes + failures,
    errors: failures,
    errorRate:
      (PRIOR_FAILURES + failures) / (PRIOR_SUCCESSES + PRIOR_FAILURES + successes + failures),
    cleanMs: stat.cleanMs,
  };
}

function record(
  table: Record<string, SkillStat>,
  id: string,
  correct: boolean,
  transitionMs: number | null,
  nowMs: number,
): void {
  const before = table[id];
  const decay = before ? decayFactor(before.lastAt, nowMs) : 1;
  const successes = (before?.successes ?? 0) * decay + (correct ? 1 : 0);
  const failures = (before?.failures ?? 0) * decay + (correct ? 0 : 1);
  const previous = before?.cleanMs ?? null;
  const cleanMs =
    transitionMs === null
      ? previous
      : previous === null
        ? transitionMs
        : previous + TIMING_WEIGHT * (transitionMs - previous);
  const sameDay = before && Math.floor(before.lastAt / DAY_MS) === Math.floor(nowMs / DAY_MS);
  const days = (before?.days ?? (before ? 1 : 0)) + (sameDay ? 0 : 1);
  table[id] = {
    ...(before?.trend ? { trend: before.trend } : {}),
    successes,
    failures,
    cleanMs,
    lastAt: nowMs,
    days,
  };
}

/**
 * Folds one finished session into the profile. Only first attempts count,
 * so a corrected mistake is still evidence. Spaces are skipped, and pasted,
 * composed or unverified sessions teach nothing.
 */
export function applySession(
  profile: SkillProfile,
  session: SessionState,
  nowMs: number,
): SkillProfile {
  const { pasted, composed, unverified } = session.flags;
  if (pasted || composed || unverified || session.attempts.length === 0) return profile;
  const keys = { ...profile.keys };
  const pairs = { ...profile.pairs };

  const timed = new Map<string, { ms: number; count: number }>();
  let previous: (typeof session.attempts)[number] | undefined;
  for (const attempt of session.attempts) {
    const key = baseKey(attempt.expected);
    const correct = attempt.actual === attempt.expected;
    const beforeChar = session.target[attempt.position - 1];
    const before = beforeChar === undefined ? undefined : baseKey(beforeChar);
    const follows =
      previous !== undefined &&
      previous.position === attempt.position - 1 &&
      previous.actual === previous.expected;
    const gap = follows && previous ? attempt.atMs - previous.atMs : null;
    const transitionMs = correct && gap !== null && gap <= MAX_TRANSITION_MS ? gap : null;

    if (key !== " ") {
      record(keys, key, correct, transitionMs, nowMs);
      if (transitionMs !== null) {
        const entry = timed.get(key) ?? { ms: 0, count: 0 };
        timed.set(key, { ms: entry.ms + transitionMs, count: entry.count + 1 });
      }
      if (before !== undefined && before !== " ") {
        record(pairs, before + key, correct, transitionMs, nowMs);
      }
    }
    // Shift is its own skill: the right character, with the opposite hand's
    // Shift. When the keyboard does not say which Shift, the side is trusted.
    const side = shiftFor(attempt.expected);
    if (side) {
      const sideOk = attempt.shift === undefined || attempt.shift === side;
      record(keys, side === "left" ? SHIFT_LEFT : SHIFT_RIGHT, correct && sideOk, null, nowMs);
    }
    previous = attempt;
  }
  // One point per key per session, and only from enough clean presses to mean something.
  for (const [key, { ms, count }] of timed) {
    const stat = keys[key];
    if (!stat || count < MIN_TREND_SAMPLES) continue;
    const trend = [...(stat.trend ?? []), Math.round(ms / count)].slice(-TREND_LENGTH);
    keys[key] = { ...stat, trend };
  }
  return { version: 1, keys, pairs, sessions: profile.sessions + 1 };
}
