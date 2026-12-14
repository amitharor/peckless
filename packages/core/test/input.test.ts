import { describe, expect, it } from "vitest";
import {
  applySession,
  emptyProfile,
  interpretEdit,
  measureTimerResolution,
  replaySession,
  type SessionEvent,
  summarizeSession,
} from "../src/index.js";

const edit = (inputType: string, data: string | null = null, trusted = true) =>
  interpretEdit({ inputType, data, trusted });

describe("reading browser edits", () => {
  it("scores one typed character and one backspace", () => {
    expect(edit("insertText", "a")).toEqual({ type: "insert", char: "a" });
    expect(edit("deleteContentBackward")).toEqual({ type: "backspace" });
  });

  it("treats paste, drop and autocorrect replacement as paste", () => {
    for (const type of ["insertFromPaste", "insertFromDrop", "insertReplacementText"]) {
      expect(edit(type, "word")).toEqual({ type: "paste" });
    }
  });

  it("treats every composition edit, dead keys included, as composition", () => {
    expect(edit("insertCompositionText", "´")).toEqual({ type: "composition" });
    expect(edit("insertFromComposition", "é")).toEqual({ type: "composition" });
    expect(edit("deleteCompositionText")).toEqual({ type: "composition" });
  });

  it("ignores edits that have no meaning in a typing test", () => {
    for (const type of ["insertLineBreak", "deleteWordBackward", "historyUndo", "formatBold"]) {
      expect(edit(type)).toBeNull();
    }
    expect(edit("insertText", "")).toBeNull();
  });

  it("never guesses at an edit it can not vouch for", () => {
    expect(edit("insertText", "a", false)).toEqual({ type: "unverified" });
    expect(edit("", "a")).toEqual({ type: "unverified" });
    expect(edit("insertSomethingNew", "a")).toEqual({ type: "unverified" });
  });
});

describe("unverified sessions", () => {
  const events: SessionEvent[] = [
    { type: "insert", char: "h", at: 0 },
    { type: "unverified", at: 100 },
    { type: "insert", char: "i", at: 200 },
  ];

  it("keeps scoring but is not comparable and teaches nothing", () => {
    const state = replaySession({ target: "hi" }, events);
    expect(state.flags.unverified).toBe(true);
    expect(state.status).toBe("finished");
    expect(summarizeSession(state).comparable).toBe(false);
    const profile = emptyProfile();
    expect(applySession(profile, state, 0)).toBe(profile);
  });
});

describe("Caps Lock", () => {
  it("scores a capital typed for a small letter as an error, like any wrong key", () => {
    const state = replaySession({ target: "hi" }, [
      { type: "insert", char: "H", at: 0 },
      { type: "insert", char: "I", at: 100 },
    ]);
    const summary = summarizeSession(state);
    expect(summary.firstAttemptErrors).toBe(2);
    expect(summary.correctStanding).toBe(0);
    // Wrong keys are still typing: the run stays comparable.
    expect(summary.comparable).toBe(true);
  });
});

describe("timer resolution", () => {
  /** A clock that advances `tick` per read and reports multiples of `step`. */
  const clock = (step: number, tick: number) => {
    let real = 0;
    return () => {
      real += tick;
      return Math.floor(real / step) * step;
    };
  };

  it("finds the step of a fine, a millisecond and a privacy rounded clock", () => {
    expect(measureTimerResolution(clock(0.1, 0.001))).toBe(0.1);
    expect(measureTimerResolution(clock(1, 0.001))).toBe(1);
    expect(measureTimerResolution(clock(100, 0.01))).toBe(100);
  });

  it("reports the smallest step when a read is slow enough to skip some", () => {
    let reads = 0;
    const uneven = () => [0, 0, 3, 3, 4, 4, 6, 9, 12, 20][Math.min(reads++, 9)] ?? 20;
    expect(measureTimerResolution(uneven)).toBe(1);
  });

  it("returns null for a clock that never moves", () => {
    expect(measureTimerResolution(() => 5)).toBeNull();
  });
});
