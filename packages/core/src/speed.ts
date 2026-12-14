import { baseKey } from "./layout.js";
import type { SessionState } from "./session.js";

/**
 * Speed per key: what "fast enough" means for one typist, how far each key
 * is from it, and how long closing the gap is likely to take.
 */

/** A word is five characters, so one key at W words per minute takes 12000 / W ms. */
const MS_PER_KEY_AT_1_WPM = 12_000;

export const DEFAULT_TARGET_WPM = 40;
export const MIN_TARGET_WPM = 30;
export const MAX_TARGET_WPM = 200;
/** The automatic target sits this far above the typist's usual speed. */
const STRETCH = 1.1;
const RECENT_RUNS = 10;

/** How many sessions of one key are remembered for its trend. */
export const TREND_LENGTH = 12;
/** Clean samples a key needs in one session before that session counts. */
export const MIN_TREND_SAMPLES = 3;
/** Sessions needed before a forecast is attempted. */
const MIN_FORECAST_POINTS = 4;
/** Beyond this many sessions a forecast is a guess; it is not shown. */
const MAX_FORECAST = 40;

export const wpmFromMs = (ms: number) => MS_PER_KEY_AT_1_WPM / ms;
export const msFromWpm = (wpm: number) => MS_PER_KEY_AT_1_WPM / wpm;

function median(values: ReadonlyArray<number>): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? upper) + upper) / 2;
}

/**
 * The automatic target: a tenth above the median of the last ten comparable
 * tests, to the nearest 5. It rises as the typist does, so there is always
 * something just out of reach. Give the speeds oldest first.
 */
export function autoTargetWpm(speeds: ReadonlyArray<number>): number {
  const recent = speeds.slice(-RECENT_RUNS);
  if (recent.length === 0) return DEFAULT_TARGET_WPM;
  const stretched = Math.round((median(recent) * STRETCH) / 5) * 5;
  return Math.min(MAX_TARGET_WPM, Math.max(MIN_TARGET_WPM, stretched));
}

export interface Forecast {
  /** Sessions until the key is expected to reach the target; 0 when it has. */
  readonly sessions: number;
  /** Where the trend line puts the key today, in milliseconds per key. */
  readonly nowMs: number;
}

/**
 * Sessions until a key reaches the target, from a straight line through its
 * recent session times (oldest first). Returns null when there is too little
 * history, when the key is not getting faster, or when the answer is too far
 * away to be more than a guess.
 */
export function forecast(trend: ReadonlyArray<number>, targetMs: number): Forecast | null {
  const count = trend.length;
  if (count < MIN_FORECAST_POINTS) return null;
  const meanX = (count - 1) / 2;
  const meanY = trend.reduce((sum, value) => sum + value, 0) / count;
  let covariance = 0;
  let variance = 0;
  trend.forEach((value, index) => {
    covariance += (index - meanX) * (value - meanY);
    variance += (index - meanX) ** 2;
  });
  const slope = covariance / variance;
  const nowMs = meanY + slope * (count - 1 - meanX);
  if (nowMs <= targetMs) return { sessions: 0, nowMs };
  if (slope >= 0) return null;
  const sessions = Math.ceil((nowMs - targetMs) / -slope);
  return sessions > MAX_FORECAST ? null : { sessions, nowMs };
}

/** One key's part in one run: first attempts, first attempt errors, mean clean ms. */
export type KeyOutcome = readonly [attempts: number, errors: number, cleanMs: number | null];

const MAX_TRANSITION_MS = 2000;

/**
 * What happened to each key in one run, small enough to keep with every
 * saved run. It is the raw material for studying how a typist learns.
 */
export function keyOutcomes(session: SessionState): Record<string, KeyOutcome> {
  const tally = new Map<string, { attempts: number; errors: number; ms: number; clean: number }>();
  let previous: (typeof session.attempts)[number] | undefined;
  for (const attempt of session.attempts) {
    const key = baseKey(attempt.expected);
    if (key !== " ") {
      const entry = tally.get(key) ?? { attempts: 0, errors: 0, ms: 0, clean: 0 };
      const correct = attempt.actual === attempt.expected;
      entry.attempts++;
      if (!correct) entry.errors++;
      const follows =
        previous !== undefined &&
        previous.position === attempt.position - 1 &&
        previous.actual === previous.expected;
      const gap = follows && previous ? attempt.atMs - previous.atMs : null;
      if (correct && gap !== null && gap <= MAX_TRANSITION_MS) {
        entry.ms += gap;
        entry.clean++;
      }
      tally.set(key, entry);
    }
    previous = attempt;
  }
  const out: Record<string, KeyOutcome> = {};
  for (const [key, entry] of tally) {
    out[key] = [
      entry.attempts,
      entry.errors,
      entry.clean ? Math.round(entry.ms / entry.clean) : null,
    ];
  }
  return out;
}

/** The words of the text that had a first attempt error, in order, once each. */
export function missedWords(session: SessionState): string[] {
  const missed = new Set<number>();
  for (const attempt of session.attempts) {
    if (attempt.actual !== attempt.expected) missed.add(attempt.position);
  }
  const words: string[] = [];
  let start = 0;
  for (const word of session.target.split(" ")) {
    const end = start + word.length;
    // An error on the space after a word belongs to that word.
    let hit = false;
    for (let position = start; position <= end && !hit; position++) hit = missed.has(position);
    if (hit && word.length > 1 && !words.includes(word)) words.push(word);
    start = end + 1;
  }
  return words;
}

/**
 * One word's part in one run: times typed in full, times with a first try
 * slip (the space after it included), and clean typing time over the times
 * that had one. Small enough to keep with every saved run.
 */
export type WordOutcome = readonly [seen: number, missed: number, ms: number, timed: number];

/** A pause this long per letter means the typist stopped, not that the word is slow. */
const WORD_PAUSE_MS = 1500;

/**
 * What happened to each word typed in full. The time of a word runs from
 * the key before it to its last letter, so the first word has none.
 */
export function wordOutcomes(session: SessionState): Record<string, WordOutcome> {
  const first = new Map<number, (typeof session.attempts)[number]>();
  for (const attempt of session.attempts) {
    if (!first.has(attempt.position)) first.set(attempt.position, attempt);
  }
  const out: Record<string, [number, number, number, number]> = {};
  let start = 0;
  for (const raw of session.target.split(" ")) {
    const end = start + raw.length;
    const word = raw.toLowerCase();
    const letters = Array.from({ length: raw.length }, (_, index) => first.get(start + index));
    if (/^[a-z']{2,}$/.test(word) && letters.every(Boolean)) {
      const entry = out[word] ?? [0, 0, 0, 0];
      entry[0]++;
      const space = first.get(end);
      const slipped =
        letters.some((attempt) => attempt && attempt.actual !== attempt.expected) ||
        (space !== undefined && space.actual !== space.expected);
      if (slipped) entry[1]++;
      const before = first.get(start - 1);
      const last = letters.at(-1);
      if (!slipped && before && last) {
        const ms = last.atMs - before.atMs;
        if (ms > 0 && ms < WORD_PAUSE_MS * raw.length) {
          entry[2] += ms;
          entry[3]++;
        }
      }
      out[word] = entry;
    }
    start = end + 1;
  }
  return out;
}
