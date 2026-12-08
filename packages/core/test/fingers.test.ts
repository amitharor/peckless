import { describe, expect, it } from "vitest";
import {
  createRandom,
  FINGER_ORDER,
  fingerFor,
  fingerMap,
  type SkillProfile,
  WORDS,
} from "../src/index.js";
import { keyPosition } from "../src/layout.js";

const NOW = 1_800_000_000_000;
const standard = (key: string) =>
  FINGER_ORDER.indexOf(fingerFor(key) as (typeof FINGER_ORDER)[number]);

/** Someone who types with index and middle fingers only, never ring or pinky. */
function twoFingers(key: string): number {
  const group = standard(key);
  if (group <= 2) return 2; // left pinky, ring and middle keys: left middle
  if (group === 3) return 3;
  if (group === 4) return 4;
  return 5; // right middle, ring and pinky keys: right middle
}

/**
 * A profile whose pair times come from a typist with the given finger map:
 * one finger typing both keys has to travel, so it is slow for the
 * distance; two fingers of one hand are a little slower than two hands.
 */
function profileFor(finger: (key: string) => number, seed: number): SkillProfile {
  const random = createRandom(seed);
  const counts = new Map<string, number>();
  for (const word of WORDS) {
    for (let index = 1; index < word.length; index++) {
      const pair = word.slice(index - 1, index + 1);
      if (/^[a-z]{2}$/.test(pair)) counts.set(pair, (counts.get(pair) ?? 0) + 1);
    }
  }
  const pairs: Record<string, SkillProfile["pairs"][string]> = {};
  for (const [pair, count] of counts) {
    const [a, b] = [pair[0] ?? "", pair[1] ?? ""];
    if (a === b) continue;
    const p = keyPosition(a);
    const q = keyPosition(b);
    const distance = p && q ? Math.hypot(p.column - q.column, p.row - q.row) : 0;
    const same = finger(a) === finger(b);
    const hand = finger(a) < 4 === finger(b) < 4;
    const ms =
      170 *
      (same ? 1.35 + 0.18 * distance : hand ? 1.08 : 1) *
      (1 + 0.04 * distance) *
      Math.exp(0.08 * (random() * 2 - 1));
    const attempts = 6 + Math.min(40, count * 3);
    pairs[pair] = { successes: attempts, failures: 0, cleanMs: ms, lastAt: NOW };
  }
  return { version: 1, keys: {}, pairs, sessions: 40 };
}

/** A touch typist who never uses either pinky; the ring fingers cover for them. */
function noPinky(key: string): number {
  const group = standard(key);
  return group === 0 ? 1 : group === 7 ? 6 : group;
}

describe("finger map", () => {
  it("says nothing without enough pairs", () => {
    expect(fingerMap({ version: 1, keys: {}, pairs: {}, sessions: 0 }, NOW)).toBeNull();
  });

  it("leaves a touch typist's map alone", () => {
    const read = fingerMap(profileFor(standard, 1), NOW);
    expect(read?.verdict).toBe("touch");
    expect(read?.moved.length).toBeLessThanOrEqual(2);
    expect(read?.sameFingerCost).toBeGreaterThan(1.3);
    expect(read?.pinkies).toEqual({ left: true, right: true });
  });

  it("notices pinkies that are never used, and nothing else", () => {
    const read = fingerMap(profileFor(noPinky, 3), NOW);
    expect(read?.pinkies).toEqual({ left: false, right: false });
    expect(read?.moved.every((move) => move.from === 0 || move.from === 7)).toBe(true);
  });

  it("finds a typist who never uses the ring finger or pinky", () => {
    const read = fingerMap(profileFor(twoFingers, 2), NOW);
    expect(read?.verdict).toBe("not-yet");
    expect(read?.fingersUsed).toBe(4);
    expect(read?.pinkies).toEqual({ left: false, right: false });
    // Named after the strongest finger each one covers.
    expect(read?.groups.a).toBe(2);
    expect(read?.groups.p).toBe(5);
  });
});
