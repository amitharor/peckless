import { describe, expect, it } from "vitest";
import { charsAt, curveFromSpeeds, fastest } from "./ghost.js";

describe("ghost of the best run", () => {
  it("turns speed so far into correct characters so far", () => {
    // 60 wpm after one second is 5 characters; 60 wpm after two is 10.
    expect(curveFromSpeeds([60, 60, 30], 3000)).toEqual([5, 10, 7.5]);
    // A last second cut short counts only its part.
    expect(curveFromSpeeds([60, 60], 1500)).toEqual([5, 7.5]);
  });

  it("moves between seconds in a straight line and stops at the end", () => {
    const curve = [5, 10, 18];
    expect(charsAt(curve, 0)).toBe(0);
    expect(charsAt(curve, 500)).toBe(2.5);
    expect(charsAt(curve, 1000)).toBe(5);
    expect(charsAt(curve, 2500)).toBe(14);
    expect(charsAt(curve, 9000)).toBe(18);
  });

  it("races the fastest run that has a curve", () => {
    expect(
      fastest([{ wpm: 70, curve: [] }, { wpm: 64, curve: [5] }, null, { wpm: 61, curve: [4] }]),
    ).toEqual({ wpm: 64, curve: [5] });
    expect(fastest([])).toBeNull();
  });
});
