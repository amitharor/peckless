import { describe, expect, it } from "vitest";
import { replaySession, type SessionEvent, speedTimeline } from "../src/index.js";

/** Types one character every `gapMs`, starting at 0. */
function typed(target: string, keys: string, gapMs: number) {
  const events: SessionEvent[] = [...keys].map((char, index) => ({
    type: "insert",
    char,
    at: index * gapMs,
  }));
  return replaySession({ target }, events);
}

describe("speed through a run", () => {
  it("is empty before anything is typed", () => {
    expect(speedTimeline(replaySession({ target: "abc" }, []))).toEqual({
      points: [],
      slips: [],
      durationMs: 0,
    });
  });

  it("reads a steady pace as a flat line", () => {
    // One correct key every 200 ms is 60 words per minute.
    const target = "a".repeat(51);
    const { points, durationMs } = speedTimeline(typed(target, target, 200), 1000, 5000);
    expect(durationMs).toBe(10_000);
    expect(points).toHaveLength(10);
    // From 5 s on, the window is full and the count is exact.
    for (const point of points.slice(4)) expect(point.wpm).toBe(60);
    expect(points.at(-1)?.atMs).toBe(10_000);
  });

  it("marks when each first try error happened", () => {
    const { slips } = speedTimeline(typed("abcd", "axcy", 500));
    expect(slips).toEqual([500, 1500]);
  });

  it("does not count a slip as speed", () => {
    const clean = speedTimeline(typed("aaaaaa", "aaaaaa", 200)).points.at(-1)?.wpm ?? 0;
    const sloppy = speedTimeline(typed("aaaaaa", "aaxxaa", 200)).points.at(-1)?.wpm ?? 0;
    expect(sloppy).toBeLessThan(clean);
  });
});
