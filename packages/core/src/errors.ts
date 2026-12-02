import { baseKey, fingerFor, keyPosition, mirrorKey, shiftFor } from "./layout.js";
import type { SessionState } from "./session.js";

/**
 * What kind of mistake a first try miss was. Different kinds need different
 * fixes, so Learn names the most common one instead of only counting misses.
 * This is read from which key was hit; it is a best guess, not a certainty.
 */
export type ErrorKind =
  | "ahead"
  | "repeat"
  | "hand"
  | "row"
  | "neighbor"
  | "space"
  | "shift"
  | "shiftSide"
  | "other";

export const ERROR_HELP: Readonly<Record<ErrorKind, { title: string; fix: string }>> = {
  ahead: {
    title: "Ran ahead",
    fix: "You typed the next letter too early. Slow the pair down and press the keys in order.",
  },
  repeat: {
    title: "Stuck on the last key",
    fix: "The previous letter was pressed again. Lift the finger fully before the next key.",
  },
  hand: {
    title: "Wrong hand",
    fix: "Right finger, wrong hand. Say left or right to yourself before the reach.",
  },
  row: {
    title: "Wrong row",
    fix: "The right finger reached to the wrong row. Come back to the home key before each reach.",
  },
  neighbor: {
    title: "Neighbor key",
    fix: "A finger drifted sideways. Feel for the bumps on F and J to line your hands up again.",
  },
  shift: {
    title: "Shift timing",
    fix: "Right key, wrong case. Hold Shift down first, press the key, then release Shift.",
  },
  shiftSide: {
    title: "Same hand Shift",
    fix: "You held Shift with the hand that also typed the key. Use the pinky of the other hand.",
  },
  space: {
    title: "Spacing",
    fix: "The space came early or late. Use a thumb, and only after the word is finished.",
  },
  other: {
    title: "Lost your place",
    fix: "These misses were far from the right key. Stop, find F and J by feel and start again.",
  },
};

export function classifyError(
  expected: string,
  actual: string,
  previous: string | undefined,
  next: string | undefined,
): ErrorKind {
  if (expected !== actual && baseKey(expected) === baseKey(actual)) return "shift";
  const want = baseKey(expected);
  const got = baseKey(actual);
  if (want === " " || got === " ") return "space";
  if (got === next?.toLowerCase()) return "ahead";
  if (got === previous?.toLowerCase()) return "repeat";
  if (fingerFor(got) !== null && fingerFor(got) === fingerFor(want)) return "row";
  if (mirrorKey(want) === got) return "hand";
  const a = keyPosition(want);
  const b = keyPosition(got);
  if (a && b && Math.abs(a.row - b.row) <= 1 && Math.abs(a.column - b.column) <= 1.3) {
    return "neighbor";
  }
  return "other";
}

/** First try misses of a session by kind, most common first. */
export function summarizeErrors(
  session: SessionState,
): ReadonlyArray<{ kind: ErrorKind; count: number }> {
  const counts = new Map<ErrorKind, number>();
  for (const attempt of session.attempts) {
    if (attempt.actual === attempt.expected) {
      const side = shiftFor(attempt.expected);
      if (side && attempt.shift && attempt.shift !== side) {
        counts.set("shiftSide", (counts.get("shiftSide") ?? 0) + 1);
      }
      continue;
    }
    const kind = classifyError(
      attempt.expected,
      attempt.actual,
      session.target[attempt.position - 1],
      session.target[attempt.position + 1],
    );
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [...counts].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count);
}
