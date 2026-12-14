import { describe, expect, it } from "vitest";
import {
  createSession,
  generateWords,
  reduceSession,
  replaySession,
  type SessionEvent,
  summarizeSession,
} from "../src/index.js";

/** Types `text` one character at a time, `stepMs` apart, starting at `startAt`. */
function typeText(text: string, startAt = 1000, stepMs = 100): SessionEvent[] {
  return [...text].map((char, index) => ({ type: "insert", char, at: startAt + index * stepMs }));
}

describe("scoring contract", () => {
  it("scores a clean run of the whole text", () => {
    const state = replaySession({ target: "the cat" }, typeText("the cat"));
    const summary = summarizeSession(state);

    expect(state.status).toBe("finished");
    expect(state.finishReason).toBe("text");
    expect(summary.firstAttemptAccuracy).toBe(1);
    expect(summary.correctStanding).toBe(7);
    expect(summary.elapsedMs).toBe(600);
    expect(summary.comparable).toBe(true);
  });

  it("starts the clock on the first scored insertion, not on creation", () => {
    const state = replaySession({ target: "ab" }, [
      { type: "tick", at: 0 },
      { type: "tick", at: 50_000 },
      { type: "insert", char: "a", at: 60_000 },
    ]);
    expect(state.startedAt).toBe(60_000);
  });

  it("keeps the original error when a mistake is corrected", () => {
    const state = replaySession({ target: "cat" }, [
      { type: "insert", char: "c", at: 0 },
      { type: "insert", char: "x", at: 100 },
      { type: "backspace", at: 200 },
      { type: "insert", char: "a", at: 300 },
      { type: "insert", char: "t", at: 400 },
    ]);
    const summary = summarizeSession(state);

    expect(state.firstAttempts).toEqual(["correct", "incorrect", "correct"]);
    expect(state.typed).toEqual(["c", "a", "t"]);
    expect(summary.firstAttemptErrors).toBe(1);
    expect(summary.corrections).toBe(1);
    expect(summary.correctStanding).toBe(3);
    expect(summary.firstAttemptAccuracy).toBeCloseTo(2 / 3);
    expect(summary.backspaces).toBe(1);
  });

  it("does not let a retype erase or improve a first attempt", () => {
    const state = replaySession({ target: "ab" }, [
      { type: "insert", char: "a", at: 0 },
      { type: "backspace", at: 100 },
      { type: "insert", char: "z", at: 200 },
    ]);
    expect(state.firstAttempts[0]).toBe("correct");
    expect(state.attempts).toHaveLength(1);
    expect(summarizeSession(state, 300).correctStanding).toBe(0);
  });

  it("records an uncorrected error without stopping the typist", () => {
    const state = replaySession({ target: "dog" }, typeText("dig"));
    const summary = summarizeSession(state);

    expect(summary.firstAttemptErrors).toBe(1);
    expect(summary.corrections).toBe(0);
    expect(summary.correctStanding).toBe(2);
  });

  it("ignores backspace at the start and before the session runs", () => {
    const idle = reduceSession(createSession({ target: "ab" }), { type: "backspace", at: 5 });
    expect(idle.status).toBe("idle");
    expect(idle.backspaceCount).toBe(0);
  });

  it("separates net and raw speed", () => {
    // 10 inserts in one minute: 5 stand correct.
    const target = "aaaaaaaaaa";
    const events = typeText("aaaaabbbbb", 0, 1000);
    const state = replaySession({ target, durationMs: 60_000 }, [
      ...events,
      { type: "tick", at: 60_000 },
    ]);
    // The text ended first, so the interval is first key to last key.
    const summary = summarizeSession(state);
    expect(summary.elapsedMs).toBe(9000);
    expect(summary.rawWpm).toBeCloseTo(10 / 5 / (9000 / 60_000));
    expect(summary.wpm).toBeCloseTo(5 / 5 / (9000 / 60_000));
  });
});

describe("timed tests", () => {
  const target = generateWords(60, 7);

  it("ends at the deadline and uses the full interval", () => {
    const state = replaySession({ target, durationMs: 30_000 }, [
      ...typeText(target.slice(0, 50), 1000, 200),
      { type: "tick", at: 31_000 },
    ]);
    const summary = summarizeSession(state);

    expect(state.status).toBe("finished");
    expect(state.finishReason).toBe("time");
    expect(summary.elapsedMs).toBe(30_000);
    // 50 correct characters in half a minute.
    expect(summary.wpm).toBeCloseTo(20);
  });

  it("never scores a key pressed after the deadline", () => {
    const state = replaySession({ target, durationMs: 30_000 }, [
      { type: "insert", char: target[0] ?? "", at: 0 },
      { type: "insert", char: target[1] ?? "", at: 30_000 },
    ]);
    expect(state.status).toBe("finished");
    expect(state.insertCount).toBe(1);
    expect(state.endedAt).toBe(30_000);
  });

  it("does not remove long pauses from speed", () => {
    const state = replaySession({ target, durationMs: 30_000 }, [
      ...typeText(target.slice(0, 25), 0, 100),
      { type: "tick", at: 30_000 },
    ]);
    expect(summarizeSession(state).wpm).toBeCloseTo(10);
  });
});

describe("comparability", () => {
  it("flags a pasted session and scores none of the pasted text", () => {
    const state = replaySession({ target: "hello" }, [
      { type: "insert", char: "h", at: 0 },
      { type: "paste", at: 100 },
      { type: "insert", char: "ello", at: 200 },
    ]);
    expect(state.flags.pasted).toBe(true);
    expect(state.cursor).toBe(1);
    expect(summarizeSession(state, 300).comparable).toBe(false);
  });

  it("flags IME composition", () => {
    const state = replaySession({ target: "hello" }, [
      { type: "insert", char: "h", at: 0 },
      { type: "composition", at: 100 },
    ]);
    expect(summarizeSession(state, 200).comparable).toBe(false);
  });

  it("flags a blur during a running test but not before it starts", () => {
    const before = replaySession({ target: "hello" }, [{ type: "blur", at: 0 }]);
    expect(before.flags.blurred).toBe(false);

    const during = replaySession({ target: "hello" }, [
      { type: "insert", char: "h", at: 0 },
      { type: "blur", at: 100 },
    ]);
    expect(during.flags.blurred).toBe(true);
  });
});

describe("determinism", () => {
  it("replays the same events to the same state", () => {
    const target = generateWords(20, 42);
    const events = typeText(target, 500, 87);
    expect(replaySession({ target }, events)).toEqual(replaySession({ target }, events));
  });

  it("builds the same text from the same seed", () => {
    expect(generateWords(30, 99)).toBe(generateWords(30, 99));
    expect(generateWords(30, 99)).not.toBe(generateWords(30, 100));
  });

  it("ignores every event after the session has finished", () => {
    const finished = replaySession({ target: "a" }, typeText("a"));
    expect(reduceSession(finished, { type: "insert", char: "b", at: 9999 })).toBe(finished);
  });

  it("rejects an empty target or a non positive duration", () => {
    expect(() => createSession({ target: "" })).toThrow();
    expect(() => createSession({ target: "a", durationMs: 0 })).toThrow();
  });
});

describe("word based typing", () => {
  const type = (target: string, keys: string) => {
    let at = 1000;
    const events: SessionEvent[] = [...keys].map((char) => {
      at += 100;
      return char === "<" ? { type: "backspace", at } : { type: "insert", char, at };
    });
    return replaySession({ target }, events);
  };

  it("keeps one slip from shifting everything after it", () => {
    // An extra letter at the end of "the" does not eat the space.
    const state = type("the cat", "thee cat");
    expect(state.status).toBe("finished");
    expect(state.extras[3]).toBe("e");
    expect(state.typed.slice(4).join("")).toBe("cat");
    const summary = summarizeSession(state);
    expect(summary.firstAttemptErrors).toBe(1);
    expect(summary.correctStanding).toBe(7);
  });

  it("lets space skip the rest of a word and counts what was missed", () => {
    const state = type("hello you", "he you");
    expect(state.status).toBe("finished");
    expect(state.firstAttempts.slice(2, 5)).toEqual(["incorrect", "incorrect", "incorrect"]);
    expect(state.typed.slice(2, 5)).toEqual([null, null, null]);
    expect(summarizeSession(state).firstAttemptErrors).toBe(3);
  });

  it("ignores a space before anything is typed in a word", () => {
    const state = type("ab cd", " ab  cd");
    expect(state.status).toBe("finished");
    expect(summarizeSession(state).firstAttemptAccuracy).toBe(1);
  });

  it("removes extra letters first, then letters of the word", () => {
    const state = type("ab cd", "abxy<<<");
    expect(state.extras[2]).toBeUndefined();
    expect(state.cursor).toBe(1);
  });

  it("steps back into the previous word only if it is wrong", () => {
    expect(type("ab cd", "ab <").cursor).toBe(3);
    const wrong = type("ab cd", "ax <");
    expect(wrong.cursor).toBe(2);
    expect(wrong.typed[2]).toBeNull();
    // Back into a skipped word lands on the first missing letter.
    expect(type("hello you", "he <").cursor).toBe(2);
  });

  it("stops piling up extra letters after a limit", () => {
    const state = type("a b", "axxxxxxxxxxxx");
    expect(state.extras[1]).toHaveLength(8);
  });
});
