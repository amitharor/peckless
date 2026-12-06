/**
 * The pure typing session reducer.
 *
 * It has no DOM, clock or storage access: every event carries its own
 * monotonic timestamp, so a recorded list of events always replays to the
 * same state. The rules it implements are written down in
 * docs/data_and_metrics.md; change that contract first, then this file.
 */

export type FirstAttempt = "correct" | "incorrect";

export type SessionStatus = "idle" | "running" | "finished";

export type FinishReason = "time" | "text";

/** Why a session can not be compared with other scored sessions. */
export interface SessionFlags {
  readonly pasted: boolean;
  readonly composed: boolean;
  readonly blurred: boolean;
  /** Text reached the page in a way that can not be checked as typing. */
  readonly unverified: boolean;
}

/** The first scored attempt at one target position. */
export interface AttemptRecord {
  readonly position: number;
  readonly expected: string;
  readonly actual: string;
  /** Milliseconds since the session started. */
  readonly atMs: number;
  /** Which Shift was held, when the keyboard reported it. */
  readonly shift?: ShiftSide;
}

export type ShiftSide = "left" | "right";

export interface SessionState {
  readonly target: string;
  /** Length of a timed test in milliseconds, or null for a text length test. */
  readonly durationMs: number | null;
  /** When true a wrong key is scored but the cursor waits for the right one. */
  readonly stopOnError: boolean;
  readonly status: SessionStatus;
  readonly finishReason: FinishReason | null;
  /** Index of the next target character to type. */
  readonly cursor: number;
  /** What currently stands at each position; null when nothing does. */
  readonly typed: ReadonlyArray<string | null>;
  /** The first scored attempt at each position; never overwritten. */
  readonly firstAttempts: ReadonlyArray<FirstAttempt | null>;
  readonly attempts: ReadonlyArray<AttemptRecord>;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly insertCount: number;
  readonly backspaceCount: number;
  /**
   * Letters typed past the end of a word, keyed by the position of the
   * space (or end of text) they pile up in front of.
   */
  readonly extras: Readonly<Record<number, string>>;
  /** Every extra letter ever typed; each one is an error. */
  readonly extraCount: number;
  readonly flags: SessionFlags;
}

/** How many extra letters a word can collect before more are ignored. */
export const MAX_EXTRAS = 8;

export type SessionEvent =
  | {
      readonly type: "insert";
      readonly char: string;
      readonly at: number;
      readonly shift?: ShiftSide | undefined;
    }
  | { readonly type: "backspace"; readonly at: number }
  | { readonly type: "tick"; readonly at: number }
  | { readonly type: "blur"; readonly at: number }
  | { readonly type: "paste"; readonly at: number }
  | { readonly type: "composition"; readonly at: number }
  | { readonly type: "unverified"; readonly at: number };

export interface SessionOptions {
  readonly target: string;
  readonly durationMs?: number | null;
  readonly stopOnError?: boolean;
}

export function createSession(options: SessionOptions): SessionState {
  if (options.target.length === 0) {
    throw new Error("a session needs a non empty target text");
  }
  const durationMs = options.durationMs ?? null;
  if (durationMs !== null && durationMs <= 0) {
    throw new Error("durationMs must be positive");
  }
  return {
    target: options.target,
    durationMs,
    stopOnError: options.stopOnError ?? false,
    status: "idle",
    finishReason: null,
    cursor: 0,
    typed: new Array<string | null>(options.target.length).fill(null),
    firstAttempts: new Array<FirstAttempt | null>(options.target.length).fill(null),
    attempts: [],
    startedAt: null,
    endedAt: null,
    insertCount: 0,
    backspaceCount: 0,
    extras: {},
    extraCount: 0,
    flags: { pasted: false, composed: false, blurred: false, unverified: false },
  };
}

function deadline(state: SessionState): number | null {
  if (state.startedAt === null || state.durationMs === null) return null;
  return state.startedAt + state.durationMs;
}

/** Ends a running timed session whose deadline has passed at time `at`. */
function expire(state: SessionState, at: number): SessionState {
  const end = deadline(state);
  if (state.status !== "running" || end === null || at < end) return state;
  return { ...state, status: "finished", finishReason: "time", endedAt: end };
}

function withFlag(state: SessionState, flag: keyof SessionFlags): SessionState {
  if (state.status === "finished" || state.flags[flag]) return state;
  return { ...state, flags: { ...state.flags, [flag]: true } };
}

/** Index of the first character of the word that position `at` belongs to. */
function wordStart(target: string, at: number): number {
  let index = at;
  while (index > 0 && target[index - 1] !== " ") index--;
  return index;
}

/** Index of the space that ends the word at `at`, or the end of the text. */
function wordEnd(target: string, at: number): number {
  let index = at;
  while (index < target.length && target[index] !== " ") index++;
  return index;
}

/**
 * Typing is word based, so one slip never shifts everything after it:
 *
 * - a letter is judged against the letter at the cursor;
 * - a letter typed where the word has already ended becomes an extra letter
 *   on that word, and the cursor stays put;
 * - a space typed inside a word gives up on the rest of it and moves to the
 *   next word; the letters skipped count as missed.
 */
function insert(
  state: SessionState,
  char: string,
  at: number,
  shift: ShiftSide | undefined,
): SessionState {
  // More than one character in a single insertion is not typing.
  if ([...char].length !== 1) return withFlag(state, "pasted");

  const { target } = state;
  const position = state.cursor;
  const expected = target[position];
  if (expected === undefined) return state;
  const startedAt = state.startedAt ?? at;
  const atMs = at - startedAt;
  const running = { status: "running" as const, startedAt, insertCount: state.insertCount + 1 };

  // Stop on error: the miss is on the record, but the wrong motion is not
  // allowed to carry the typist forward.
  if (state.stopOnError && char !== expected) {
    if (state.firstAttempts[position] !== null) return { ...state, ...running };
    const firstAttempts = state.firstAttempts.slice();
    firstAttempts[position] = "incorrect";
    const record = { position, expected, actual: char, atMs };
    return {
      ...state,
      ...running,
      firstAttempts,
      attempts: [...state.attempts, shift ? { ...record, shift } : record],
    };
  }

  if (!state.stopOnError) {
    // A letter after the word has ended piles up as an extra letter.
    if (expected === " " && char !== " ") {
      const already = state.extras[position] ?? "";
      if (already.length >= MAX_EXTRAS) return state;
      return {
        ...state,
        ...running,
        extras: { ...state.extras, [position]: already + char },
        extraCount: state.extraCount + 1,
      };
    }

    // A space inside a word skips the rest of that word.
    if (char === " " && expected !== " ") {
      // Nothing typed in this word yet: a stray space is ignored.
      if (position === wordStart(target, position)) return state;
      const end = wordEnd(target, position);
      const typed = state.typed.slice();
      const firstAttempts = state.firstAttempts.slice();
      const attempts = [...state.attempts];
      for (let index = position; index < end; index++) {
        if (firstAttempts[index] === null) {
          firstAttempts[index] = "incorrect";
          attempts.push({ position: index, expected: target[index] ?? "", actual: " ", atMs });
        }
      }
      if (end < target.length) {
        typed[end] = " ";
        if (firstAttempts[end] === null) {
          firstAttempts[end] = "correct";
          attempts.push({ position: end, expected: " ", actual: " ", atMs });
        }
      }
      const cursor = Math.min(end + 1, target.length);
      const done = cursor >= target.length;
      return {
        ...state,
        ...running,
        status: done ? "finished" : "running",
        finishReason: done ? "text" : null,
        endedAt: done ? at : null,
        cursor,
        typed,
        firstAttempts,
        attempts,
      };
    }
  }

  let firstAttempts = state.firstAttempts;
  let attempts = state.attempts;
  if (state.firstAttempts[position] === null) {
    const next = state.firstAttempts.slice();
    next[position] = char === expected ? "correct" : "incorrect";
    firstAttempts = next;
    const record = { position, expected, actual: char, atMs };
    attempts = [...state.attempts, shift ? { ...record, shift } : record];
  }
  const typed = state.typed.slice();
  typed[position] = char;
  const cursor = position + 1;
  const reachedEnd = cursor >= target.length;
  return {
    ...state,
    ...running,
    status: reachedEnd ? "finished" : "running",
    finishReason: reachedEnd ? "text" : null,
    cursor,
    typed,
    firstAttempts,
    attempts,
    endedAt: reachedEnd ? at : null,
  };
}

/**
 * Backspace removes the last thing typed in the current word. At the start
 * of a word it steps back into the previous word, but only if that word
 * still has something wrong with it: a finished, correct word is behind you.
 */
function backspace(state: SessionState): SessionState {
  if (state.status !== "running") return state;
  const { target } = state;
  const position = state.cursor;
  const backspaceCount = state.backspaceCount + 1;

  const pile = state.extras[position];
  if (pile) {
    const extras = { ...state.extras };
    if (pile.length === 1) delete extras[position];
    else extras[position] = pile.slice(0, -1);
    return { ...state, extras, backspaceCount };
  }

  if (position > wordStart(target, position)) {
    const typed = state.typed.slice();
    typed[position - 1] = null;
    return { ...state, cursor: position - 1, typed, backspaceCount };
  }

  if (position === 0) return state;
  const previousEnd = position - 1;
  const previousStart = wordStart(target, previousEnd);
  let firstGap = -1;
  let wrong = Boolean(state.extras[previousEnd]);
  for (let index = previousStart; index < previousEnd; index++) {
    if (state.typed[index] === null && firstGap < 0) firstGap = index;
    if (state.typed[index] !== target[index]) wrong = true;
  }
  if (!wrong) return state;
  const typed = state.typed.slice();
  typed[previousEnd] = null;
  return { ...state, cursor: firstGap >= 0 ? firstGap : previousEnd, typed, backspaceCount };
}

export function reduceSession(state: SessionState, event: SessionEvent): SessionState {
  if (state.status === "finished") return state;

  // Time is checked first, so nothing typed after the deadline is scored.
  const current = expire(state, event.at);
  if (current.status === "finished") return current;

  switch (event.type) {
    case "insert":
      return insert(current, event.char, event.at, event.shift);
    case "backspace":
      return backspace(current);
    case "tick":
      return current;
    case "blur":
      // Leaving before the first keystroke interrupts nothing.
      return current.status === "running" ? withFlag(current, "blurred") : current;
    case "paste":
      return withFlag(current, "pasted");
    case "composition":
      return withFlag(current, "composed");
    case "unverified":
      return withFlag(current, "unverified");
  }
}

export function replaySession(
  options: SessionOptions,
  events: ReadonlyArray<SessionEvent>,
): SessionState {
  return events.reduce(reduceSession, createSession(options));
}
