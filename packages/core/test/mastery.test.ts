import { describe, expect, it } from "vitest";
import {
  ALL_KEYS,
  applySession,
  baseKey,
  buildPlacement,
  classifyError,
  createSession,
  emptyProfile,
  KEYBOARD_ROWS,
  keyProgress,
  PATH,
  PATH_KEYS,
  placeKeys,
  planLesson,
  reduceSession,
  replaySession,
  type SessionEvent,
  SHIFT_LEFT,
  SHIFT_RIGHT,
  type SkillProfile,
  shiftFor,
  summarizeErrors,
  teachKey,
} from "../src/index.js";

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

/** Types `text` cleanly at `gapMs` per key, as a finished session. */
function typed(text: string, gapMs = 200, wrong: ReadonlySet<number> = new Set()) {
  let at = 1000;
  const events: SessionEvent[] = [];
  [...text].forEach((char, index) => {
    if (wrong.has(index)) events.push({ type: "insert", char: char === "x" ? "y" : "x", at });
    at += gapMs;
    events.push({ type: "insert", char, at });
  });
  return replaySession({ target: text, stopOnError: true }, events);
}

function practice(profile: SkillProfile, text: string, nowMs: number, times = 1): SkillProfile {
  let out = profile;
  for (let round = 0; round < times; round++) out = applySession(out, typed(text), nowMs);
  return out;
}

describe("stop on error", () => {
  it("scores the miss but waits for the right key", () => {
    let state = createSession({ target: "ab", stopOnError: true });
    state = reduceSession(state, { type: "insert", char: "x", at: 0 });
    expect(state.cursor).toBe(0);
    expect(state.firstAttempts[0]).toBe("incorrect");
    state = reduceSession(state, { type: "insert", char: "z", at: 50 });
    expect(state.attempts).toHaveLength(1);
    state = reduceSession(state, { type: "insert", char: "a", at: 100 });
    expect(state.cursor).toBe(1);
    expect(state.firstAttempts[0]).toBe("incorrect");
  });
});

describe("the path", () => {
  it("starts at the bumps and covers every key once", () => {
    expect(PATH[0]).toBe("fj");
    expect([...ALL_KEYS].sort().join("")).toBe([...KEYBOARD_ROWS.join("")].sort().join(""));
  });

  it("explains each key as a finger and a reach", () => {
    expect(teachKey("f")).toContain("left index finger rests on it");
    expect(teachKey("e")).toBe("E: left middle finger. Reach up from D, then come straight back.");
    expect(teachKey("n")).toContain("down and inward from J");
  });
});

describe("mastery", () => {
  it("starts a new learner on f and j with the full guide", () => {
    const plan = planLesson(emptyProfile(), NOW, new Set(), 1);
    expect(plan.unit).toBe(0);
    expect(plan.focus).toEqual(["f", "j"]);
    expect(plan.guide).toBe("full");
    expect(new Set(plan.text.replaceAll(" ", ""))).toEqual(new Set("fj"));
  });

  it("never asks for a key beyond the pair being learned", () => {
    let profile = emptyProfile();
    for (let round = 0; round < 200; round++) {
      const plan = planLesson(profile, NOW, new Set(), round);
      if (plan.done) break;
      const allowed = new Set(`${PATH.slice(0, plan.unit + 1).join("")} `);
      for (const char of plan.text) {
        expect(allowed.has(baseKey(char))).toBe(true);
        const side = shiftFor(char);
        if (side) expect(allowed.has(side === "left" ? SHIFT_LEFT : SHIFT_RIGHT)).toBe(true);
      }
      profile = applySession(profile, typed(plan.text), NOW);
    }
  });

  it("moves on only when a key is solid, and reaches the end", () => {
    let profile = emptyProfile();
    let rounds = 0;
    let plan = planLesson(profile, NOW, new Set(), 0);
    while (!plan.done && rounds < 400) {
      profile = applySession(profile, typed(plan.text), NOW);
      plan = planLesson(profile, NOW, new Set(), ++rounds);
    }
    expect(plan.done).toBe(true);
    for (const key of PATH_KEYS) expect(keyProgress(profile, key, NOW).status).toBe("solid");
  });

  it("teaches capitals after the letters, then numbers and symbols", () => {
    let profile = emptyProfile();
    const seen: string[] = [];
    for (let round = 0; round < 400; round++) {
      const plan = planLesson(profile, NOW, new Set(), round);
      if (plan.done) break;
      const pair = PATH[plan.unit] ?? "";
      if (seen[seen.length - 1] !== pair) seen.push(pair);
      if (pair === "LR") expect(plan.text).toMatch(/[A-Z]/);
      if (pair === "47") expect(plan.text).toMatch(/[47]/);
      profile = applySession(profile, typed(plan.text), NOW);
    }
    expect(seen.slice(15, 18)).toEqual(["LR", "47", "38"]);
    expect(seen[seen.length - 1]).toBe("]\\");
  });
});

describe("shift", () => {
  it("is held by the hand that is not typing", () => {
    expect(shiftFor("A")).toBe("right");
    expect(shiftFor("J")).toBe("left");
    expect(shiftFor("?")).toBe("left");
    expect(shiftFor("!")).toBe("right");
    expect(shiftFor("a")).toBeNull();
    expect(baseKey("?")).toBe("/");
  });

  it("scores the Shift side when the keyboard reports it", () => {
    const run = (shift: "left" | "right") =>
      replaySession({ target: "A" }, [{ type: "insert", char: "A", at: 0, shift }]);
    const good = applySession(emptyProfile(), run("right"), NOW);
    const bad = applySession(emptyProfile(), run("left"), NOW);
    expect(good.keys.R?.successes).toBe(1);
    expect(bad.keys.R?.failures).toBe(1);
    expect(good.keys.a?.successes).toBe(1);
    expect(summarizeErrors(run("left"))).toEqual([{ kind: "shiftSide", count: 1 }]);
    expect(classifyError("A", "a", "x", "x")).toBe("shift");
  });

  it("holds a key back for misses and for hesitation", () => {
    const text = "fjf jfj fjf jfj fjf jfj fjf jfj fjf jfj fjf jfj fjf jfj fjf jfj fjf jfj";
    const misses = new Set([0, 8, 16, 24, 32, 40]);
    const sloppy = applySession(emptyProfile(), typed(text, 200, misses), NOW);
    expect(keyProgress(sloppy, "f", NOW).needs).toContain("fewer misses");
    const slow = applySession(emptyProfile(), typed(`${text} ${text}`, 900), NOW);
    expect(keyProgress(slow, "f", NOW).needs).toBe("less hesitation before it");
  });

  it("brings a key back for review once its evidence has faded", () => {
    const profile = practice(emptyProfile(), "fjf jfj fjf jfj fjf jfj fjf jfj", NOW, 2);
    expect(keyProgress(profile, "f", NOW).status).toBe("solid");
    expect(keyProgress(profile, "f", NOW + 40 * DAY).status).toBe("learning");
    expect(planLesson(profile, NOW + 40 * DAY, new Set(), 1).unit).toBe(0);
  });

  it("calls a key proven only after practice on two separate days", () => {
    let profile = practice(emptyProfile(), "fjf jfj fjf jfj fjf jfj fjf jfj", NOW, 2);
    profile = practice(profile, "fjf jfj fjf jfj", NOW + DAY);
    expect(keyProgress(profile, "f", NOW + DAY).status).toBe("proven");
  });

  it("hides the guide once the focus keys have been seen enough", () => {
    const profile = practice(emptyProfile(), "fjf jfj fjf jfj fjf jfj fjf jfj", NOW);
    const plan = planLesson(profile, NOW, new Set(), 3);
    expect(plan.unit).toBe(0);
    expect(plan.guide).toBe("onMiss");
  });
});

describe("placement", () => {
  it("asks for every key at least four times", () => {
    const text = buildPlacement();
    for (const key of ALL_KEYS) expect(text.split(key).length - 1).toBeGreaterThanOrEqual(4);
  });

  it("skips keys typed cleanly and fluently, and keeps the rest", () => {
    const text = buildPlacement();
    const wrong = new Set([...text].flatMap((char, index) => (char === "q" ? [index] : [])));
    const session = typed(text, 200, wrong);
    const placed = new Set(placeKeys(session));
    expect(placed.has("e")).toBe(true);
    expect(placed.has("q")).toBe(false);
    const plan = planLesson(applySession(emptyProfile(), session, NOW), NOW, placed, 1);
    expect(plan.focus).toEqual(["q"]);
    expect(plan.known).toBe(ALL_KEYS);
  });

  it("places nobody who hunts for keys", () => {
    expect(placeKeys(typed(buildPlacement(), 900))).toEqual([]);
  });
});

describe("error kinds", () => {
  it("names the kind of miss", () => {
    expect(classifyError("e", "i", "t", "r")).toBe("hand");
    expect(classifyError("e", "d", "t", "r")).toBe("row");
    expect(classifyError("e", "r", "t", "n")).toBe("neighbor");
    expect(classifyError("h", "e", "t", "e")).toBe("ahead");
    expect(classifyError("e", " ", "h", "n")).toBe("space");
    expect(classifyError("a", "p", "x", "x")).toBe("other");
  });

  it("counts kinds for a session, most common first", () => {
    const session = replaySession({ target: "the", stopOnError: true }, [
      { type: "insert", char: "t", at: 0 },
      { type: "insert", char: "e", at: 100 },
      { type: "insert", char: "h", at: 200 },
      { type: "insert", char: "e", at: 300 },
    ]);
    expect(summarizeErrors(session)).toEqual([{ kind: "ahead", count: 1 }]);
  });
});
