import { describe, expect, it } from "vitest";
import {
  consistencyOf,
  replaySession,
  runDetail,
  type SessionEvent,
  typedWords,
} from "../src/index.js";

function typed(target: string, keys: string, gapMs: number) {
  const events: SessionEvent[] = [...keys].map((char, index) => ({
    type: "insert",
    char,
    at: index * gapMs,
  }));
  return replaySession({ target }, events);
}

describe("a run second by second", () => {
  it("is nothing before a key is typed", () => {
    expect(runDetail(replaySession({ target: "abc" }, []))).toBeNull();
  });

  it("reads a steady 60 wpm as flat raw and high consistency", () => {
    // One key every 200 ms is five a second: 60 words per minute.
    const target = "a".repeat(51);
    const detail = runDetail(typed(target, target, 200));
    // The first second also holds the key that started the clock.
    expect(detail?.raw).toEqual([72, ...Array(9).fill(60)]);
    expect(detail?.wpm.at(-1)).toBe(61.2);
    expect(detail?.consistency).toBeGreaterThan(90);
    expect(detail?.chars).toEqual({ correct: 51, incorrect: 0, extra: 0, missed: 0 });
  });

  it("counts slips in the second they happened and standing errors", () => {
    const detail = runDetail(typed("abcd", "axcy", 500));
    expect(detail?.slips).toEqual([1, 1]);
    expect(detail?.chars).toMatchObject({ correct: 2, incorrect: 2 });
  });

  it("counts letters past the end of a word and letters skipped", () => {
    const extra = runDetail(typed("ab cd", "abx cd", 100));
    expect(extra?.chars.extra).toBe(1);
    const skipped = runDetail(typed("abc de", "a de", 100));
    expect(skipped?.chars.missed).toBe(2);
  });
});

describe("consistency", () => {
  it("is high for small wobble and low for stalls", () => {
    expect(consistencyOf([70, 72, 68, 71])).toBeGreaterThan(95);
    expect(consistencyOf([80, 10, 80, 10])).toBeLessThan(50);
    expect(consistencyOf([60])).toBeNull();
  });
});

describe("the words typed", () => {
  it("marks each letter", () => {
    const events: SessionEvent[] = [
      ..."ax".split("").map((char, index) => ({ type: "insert" as const, char, at: index * 100 })),
      { type: "backspace", at: 250 },
      { type: "insert", char: "b", at: 300 },
      ..." cx dee".split("").map((char, index) => ({
        type: "insert" as const,
        char,
        at: 400 + index * 100,
      })),
    ];
    const words = typedWords(replaySession({ target: "ab cd de ef" }, events));
    expect(words.map((word) => word.map((letter) => letter.mark))).toEqual([
      ["correct", "fixed"],
      ["correct", "incorrect"],
      ["correct", "correct", "extra"],
    ]);
    expect(words[1]?.[1]).toMatchObject({ char: "d", typed: "x" });
  });
});
