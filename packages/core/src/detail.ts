import type { SessionState } from "./session.js";

const CHARS_PER_WORD = 5;

/** A run second by second, small enough to keep with every saved run. */
export interface RunDetail {
  /** Average speed from the first key to the end of each second, correct keys only. */
  readonly wpm: ReadonlyArray<number>;
  /** Every key typed within each second, right or wrong, as words per minute. */
  readonly raw: ReadonlyArray<number>;
  /** First try slips within each second. */
  readonly slips: ReadonlyArray<number>;
  /** How steady the raw speed was from second to second, 0 to 100. */
  readonly consistency: number | null;
  readonly chars: {
    /** Positions that stand correct at the end. */
    readonly correct: number;
    /** Positions that stand wrong at the end. */
    readonly incorrect: number;
    /** Letters typed past the end of a word, still standing. */
    readonly extra: number;
    /** Letters skipped by moving on to the next word. */
    readonly missed: number;
  };
}

/**
 * Turns the spread of per second speeds into a score where 100 means
 * perfectly even. It is the coefficient of variation pushed through a
 * smooth curve, so ordinary wobble still scores high and only real
 * stalls pull it down. Monkeytype scores consistency the same way, so the
 * two can be compared.
 */
export function consistencyOf(values: ReadonlyArray<number>): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (mean <= 0) return null;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const cv = Math.sqrt(variance) / mean;
  return 100 * (1 - Math.tanh(cv + cv ** 3 / 3 + cv ** 5 / 5));
}

export function runDetail(state: SessionState): RunDetail | null {
  const { startedAt, endedAt, attempts } = state;
  if (startedAt === null || endedAt === null || attempts.length === 0) return null;
  const durationMs = Math.max(1, endedAt - startedAt);
  const seconds = Math.max(1, Math.ceil(durationMs / 1000));
  const typed = new Array<number>(seconds).fill(0);
  const right = new Array<number>(seconds).fill(0);
  const slips = new Array<number>(seconds).fill(0);
  for (const attempt of attempts) {
    const second = Math.min(seconds - 1, Math.max(0, Math.ceil(attempt.atMs / 1000) - 1));
    typed[second] = (typed[second] ?? 0) + 1;
    if (attempt.actual === attempt.expected) right[second] = (right[second] ?? 0) + 1;
    else slips[second] = (slips[second] ?? 0) + 1;
  }
  const perMinute = (count: number, ms: number) => count / CHARS_PER_WORD / (ms / 60_000);
  let soFar = 0;
  const wpm = right.map((count, index) => {
    soFar += count;
    const ms = Math.min(durationMs, (index + 1) * 1000);
    return Math.round(perMinute(soFar, ms) * 10) / 10;
  });
  const raw = typed.map((count, index) => {
    // The last second may be cut short by the end of the run.
    const ms = Math.min(1000, durationMs - index * 1000);
    return Math.round(perMinute(count, Math.max(ms, 250)) * 10) / 10;
  });
  // A last second shorter than half a second is too noisy to judge steadiness.
  const steady = durationMs % 1000 > 0 && durationMs % 1000 < 500 ? raw.slice(0, -1) : raw;
  const consistency = consistencyOf(steady);

  let correct = 0;
  let incorrect = 0;
  let missed = 0;
  for (let position = 0; position < state.cursor && position < state.target.length; position++) {
    const standing = state.typed[position];
    if (standing === null || standing === undefined) missed++;
    else if (standing === state.target[position]) correct++;
    else incorrect++;
  }
  const extra = Object.values(state.extras).reduce((sum, letters) => sum + letters.length, 0);

  return {
    wpm,
    raw,
    slips,
    consistency: consistency === null ? null : Math.round(consistency * 10) / 10,
    chars: { correct, incorrect, extra, missed },
  };
}

export type LetterMark = "correct" | "fixed" | "incorrect" | "missed" | "extra";

export interface TypedLetter {
  /** The letter in the text, or the extra letter typed. */
  readonly char: string;
  /** What was typed there instead, for a letter that stands wrong. */
  readonly typed?: string;
  readonly mark: LetterMark;
}

/**
 * The words reached in a run, each letter marked: right first time, fixed
 * after a slip, still wrong, skipped, or typed past the end of the word.
 */
export function typedWords(state: SessionState): TypedLetter[][] {
  const words: TypedLetter[][] = [];
  let start = 0;
  for (const word of state.target.split(" ")) {
    if (start >= state.cursor && !state.extras[start + word.length]) break;
    const letters: TypedLetter[] = [];
    for (let offset = 0; offset < word.length; offset++) {
      const position = start + offset;
      const char = word[offset] ?? "";
      const standing = state.typed[position];
      if (position >= state.cursor || standing === null || standing === undefined) {
        // Letters after the cursor in the last word were never reached.
        if (position < state.cursor) letters.push({ char, mark: "missed" });
        continue;
      }
      if (standing !== char) letters.push({ char, typed: standing, mark: "incorrect" });
      else
        letters.push({
          char,
          mark: state.firstAttempts[position] === "incorrect" ? "fixed" : "correct",
        });
    }
    for (const char of state.extras[start + word.length] ?? "") {
      letters.push({ char, mark: "extra" });
    }
    if (letters.length) words.push(letters);
    start += word.length + 1;
  }
  return words;
}
