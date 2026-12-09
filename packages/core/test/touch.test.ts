import { describe, expect, it } from "vitest";
import {
  applyLesson,
  createRandom,
  emptyTouch,
  LEARNED_TRIES,
  lessonText,
  madeUpWords,
  NEXT_KEYS,
  readyKeys,
  replaySession,
  type SessionEvent,
  START_KEYS,
  STUCK_LESSONS,
  standing,
  TOUCH_ORDER,
  type TouchState,
} from "../src/index.js";
import { COMMON, FAMILIAR } from "../src/words/common.js";

const WORDS = { common: COMMON, familiar: FAMILIAR };
const real = new Set([...COMMON, ...FAMILIAR]);

/**
 * A simulated learner: each key takes `ms(key)` and is missed at random
 * with chance `miss(key)`, fixed with Backspace like a person would.
 */
function typeLesson(
  text: string,
  ms: (key: string) => number,
  miss: (key: string) => number,
  rng: () => number,
) {
  const events: SessionEvent[] = [];
  let at = 0;
  for (const char of text) {
    at += char === " " ? 120 : ms(char);
    if (char !== " " && rng() < miss(char)) {
      events.push({ type: "insert", char: char === "q" ? "w" : "q", at });
      at += 150;
      events.push({ type: "backspace", at });
      at += 150;
    }
    events.push({ type: "insert", char, at });
  }
  return replaySession({ target: text }, events);
}

function practise(
  lessons: number,
  ms: (key: string) => number,
  miss: (key: string) => number,
  seed = 1,
) {
  const rng = createRandom(seed);
  let state: TouchState = emptyTouch();
  let now = Date.UTC(2026, 0, 1);
  const added: string[] = [];
  for (let lesson = 0; lesson < lessons; lesson++) {
    const plan = lessonText(state, WORDS, rng);
    const session = typeLesson(plan.text, ms, miss, rng);
    now += 60_000;
    const outcome = applyLesson(state, session, now, WORDS);
    state = outcome.state;
    if (outcome.added) added.push(outcome.added);
  }
  return { state, added };
}

describe("touch typing course", () => {
  it("covers every letter once, starting on the home row", () => {
    expect([...TOUCH_ORDER].sort().join("")).toBe("abcdefghijklmnopqrstuvwxyz");
    expect(START_KEYS).toBe("asdfjkle");
    expect(NEXT_KEYS[0]).toBe("i");
  });

  it("starts with real words from the home row and e, the focus in every one", () => {
    const state = { ...emptyTouch(), focus: { key: "f", lessons: 0, best: 0, since: 0 } };
    const plan = lessonText(state, WORDS, createRandom(3));
    const words = plan.text.split(" ");
    expect(plan.real).toBe(true);
    expect(plan.text.length).toBeGreaterThanOrEqual(120);
    for (const word of words) {
      expect([...word].every((char) => START_KEYS.includes(char))).toBe(true);
      expect(word).toContain("f");
      expect(real.has(word)).toBe(true);
    }
  });

  it("adds keys for a learner who is fast and clean", () => {
    const { state, added } = practise(
      120,
      () => 250,
      () => 0.01,
    );
    expect(added.length).toBeGreaterThan(4);
    expect(added.join("")).toBe(NEXT_KEYS.slice(0, added.length));
    expect(state.keys.length).toBe(START_KEYS.length + added.length);
  });

  it("never unlocks on speed alone: fast but sloppy stays put", () => {
    // Fast enough everywhere, but one key in ten is missed.
    const { added } = practise(
      60,
      () => 200,
      () => 0.1,
    );
    expect(added).toEqual([]);
  });

  it("lets the next key in when one key is stuck, and keeps it in review", () => {
    // Every key is easy except k, which never gets fast.
    const { state, added } = practise(
      STUCK_LESSONS * 3,
      (key) => (key === "k" ? 700 : 250),
      () => 0.01,
    );
    expect(added.length).toBeGreaterThan(0);
    expect(state.behind).toContain("k");
    expect(standing("k", state.stats.k, 35).learned).toBe(false);
    expect(state.stats.k?.tries ?? 0).toBeGreaterThan(LEARNED_TRIES);
  });

  it("lets a key with almost no words wait instead of making up words", () => {
    const ready = readyKeys(emptyTouch().keys, WORDS);
    expect(ready.has("j")).toBe(false);
    expect(ready.has("f")).toBe(true);
    // j never becomes the focus from the first eight keys, so lessons stay real.
    const rng = createRandom(9);
    let state = emptyTouch();
    for (let lesson = 0; lesson < 10; lesson++) {
      const plan = lessonText(state, WORDS, rng);
      expect(plan.real).toBe(true);
      expect(plan.focus).not.toBe("j");
      const session = typeLesson(
        plan.text,
        () => 600,
        () => 0.05,
        rng,
      );
      state = applyLesson(state, session, Date.UTC(2026, 0, 1, 0, lesson), WORDS).state;
    }
  });

  it("makes up pronounceable words only from the keys in play", () => {
    const allowed = new Set("asdfjkle");
    const made = madeUpWords(WORDS, allowed, "j", createRandom(5), 20);
    expect(made.length).toBeGreaterThan(0);
    for (const word of made) {
      expect([...word].every((char) => allowed.has(char))).toBe(true);
      expect(word).toContain("j");
    }
  });
});
