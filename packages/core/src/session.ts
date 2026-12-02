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
  readonly flags: SessionFlags;
}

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
  | { readonly type: "composition"; readonly at: number };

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
    flags: { pasted: false, composed: false, blurred: false },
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

function insert(
  state: SessionState,
  char: string,
  at: number,
  shift: ShiftSide | undefined,
): SessionState {
  // More than one character in a single insertion is not typing.
  if ([...char].length !== 1) return withFlag(state, "pasted");

  const startedAt = state.startedAt ?? at;
  const position = state.cursor;
  const expected = state.target[position];
  if (expected === undefined) return state;

  let firstAttempts = state.firstAttempts;
  let attempts = state.attempts;
  if (state.firstAttempts[position] === null) {
    const next = state.firstAttempts.slice();
    next[position] = char === expected ? "correct" : "incorrect";
    firstAttempts = next;
    const record = { position, expected, actual: char, atMs: at - startedAt };
    attempts = [...state.attempts, shift ? { ...record, shift } : record];
  }

  // Stop on error: the miss is on the record, but the wrong motion is not
  // allowed to carry the typist forward.
  if (state.stopOnError && char !== expected) {
    return {
      ...state,
      status: "running",
      firstAttempts,
      attempts,
      startedAt,
      insertCount: state.insertCount + 1,
    };
  }

  const typed = state.typed.slice();
  typed[position] = char;
  const cursor = position + 1;
  const reachedEnd = cursor >= state.target.length;
  return {
    ...state,
    status: reachedEnd ? "finished" : "running",
    finishReason: reachedEnd ? "text" : null,
    cursor,
    typed,
    firstAttempts,
    attempts,
    startedAt,
    endedAt: reachedEnd ? at : null,
    insertCount: state.insertCount + 1,
  };
}

function backspace(state: SessionState): SessionState {
  if (state.status !== "running" || state.cursor === 0) return state;
  const cursor = state.cursor - 1;
  const typed = state.typed.slice();
  typed[cursor] = null;
  return { ...state, cursor, typed, backspaceCount: state.backspaceCount + 1 };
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
  }
}

export function replaySession(
  options: SessionOptions,
  events: ReadonlyArray<SessionEvent>,
): SessionState {
  return events.reduce(reduceSession, createSession(options));
}
