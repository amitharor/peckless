import { describe, expect, it } from "vitest";
import { replaySession, rhythmOf, type SessionEvent } from "../src/index.js";

function typedWithGaps(text: string, gapFor: (index: number) => number) {
  let at = 0;
  const events: SessionEvent[] = [...text].map((char, index) => {
    at += gapFor(index);
    return { type: "insert", char, at };
  });
  return replaySession({ target: text }, events);
}

describe("rhythm", () => {
  const text = "the quick brown fox jumps";

  it("scores a steady typist as perfectly even", () => {
    const rhythm = rhythmOf(typedWithGaps(text, () => 200));
    expect(rhythm.evenness).toBe(1);
    expect(rhythm.medianMs).toBe(200);
    expect(rhythm.hesitations).toEqual([]);
  });

  it("scores lower for uneven typing and names the keys waited on", () => {
    const rhythm = rhythmOf(typedWithGaps(text, (index) => (text[index] === "q" ? 900 : 200)));
    expect(rhythm.evenness).toBeLessThan(0.6);
    expect(rhythm.hesitations).toEqual([{ key: "q", count: 1 }]);
  });

  it("says nothing about very short runs", () => {
    expect(rhythmOf(typedWithGaps("the", () => 200)).evenness).toBeNull();
  });

  it("ignores breaks longer than two seconds", () => {
    const rhythm = rhythmOf(typedWithGaps(text, (index) => (index === 10 ? 9000 : 200)));
    expect(rhythm.evenness).toBe(1);
  });
});
