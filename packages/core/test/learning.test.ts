import { describe, expect, it } from "vitest";
import {
  applySession,
  buildDrill,
  decayFactor,
  emptyProfile,
  estimate,
  fingerFor,
  rankTargets,
  replaySession,
  reviewsDue,
  type SessionEvent,
  type SkillProfile,
} from "../src/index.js";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

function typed(text: string): SessionEvent[] {
  return [...text].map((char, index) => ({ type: "insert", char, at: 1000 + index * 150 }));
}

function profileWith(pairs: Record<string, [number, number]>): SkillProfile {
  const table = Object.fromEntries(
    Object.entries(pairs).map(([id, [successes, failures]]) => [
      id,
      { successes, failures, cleanMs: null, lastAt: NOW },
    ]),
  );
  return { version: 1, keys: {}, pairs: table, sessions: 3 };
}

describe("skill estimates", () => {
  it("matches the worked example in docs/learning.md", () => {
    const stat = { successes: 28, failures: 4, cleanMs: null, lastAt: NOW };
    expect(estimate(stat, NOW).errorRate).toBeCloseTo(5 / 42);
    expect(estimate({ ...stat, successes: 48 }, NOW).errorRate).toBeCloseTo(5 / 62);
  });

  it("halves old evidence after one half life", () => {
    expect(decayFactor(NOW, NOW + 14 * DAY)).toBeCloseTo(0.5);
    const stat = { successes: 28, failures: 4, cleanMs: null, lastAt: NOW };
    expect(estimate(stat, NOW + 14 * DAY).attempts).toBeCloseTo(16);
  });

  it("starts from the prior with no evidence", () => {
    const stat = { successes: 0, failures: 0, cleanMs: null, lastAt: NOW };
    expect(estimate(stat, NOW).errorRate).toBeCloseTo(0.1);
  });
});

describe("learning from a session", () => {
  it("counts first attempts per key and per pair", () => {
    const session = replaySession({ target: "quit it" }, typed("qwit it"));
    const profile = applySession(emptyProfile(), session, NOW);

    expect(profile.sessions).toBe(1);
    expect(profile.keys.q?.successes).toBe(1);
    expect(profile.keys.u?.failures).toBe(1);
    expect(profile.pairs.qu?.failures).toBe(1);
    expect(profile.keys.i?.successes).toBe(2);
    // Pairs never cross a space, and space is not a key target.
    expect(profile.pairs["t "]).toBeUndefined();
    expect(profile.pairs[" i"]).toBeUndefined();
    expect(profile.keys[" "]).toBeUndefined();
  });

  it("still counts a mistake that was corrected", () => {
    const session = replaySession({ target: "qu" }, [
      { type: "insert", char: "q", at: 0 },
      { type: "insert", char: "w", at: 100 },
      { type: "backspace", at: 200 },
      { type: "insert", char: "u", at: 300 },
    ]);
    const profile = applySession(emptyProfile(), session, NOW);
    expect(profile.pairs.qu).toMatchObject({ successes: 0, failures: 1 });
  });

  it("records clean transition time and ignores long pauses", () => {
    const session = replaySession({ target: "abc" }, [
      { type: "insert", char: "a", at: 0 },
      { type: "insert", char: "b", at: 120 },
      { type: "insert", char: "c", at: 9000 },
    ]);
    const profile = applySession(emptyProfile(), session, NOW);
    expect(profile.pairs.ab?.cleanMs).toBe(120);
    expect(profile.pairs.bc?.cleanMs).toBeNull();
  });

  it("learns nothing from a pasted session", () => {
    const session = replaySession({ target: "quit" }, [
      { type: "insert", char: "q", at: 0 },
      { type: "paste", at: 50 },
    ]);
    const before = emptyProfile();
    expect(applySession(before, session, NOW)).toBe(before);
  });
});

describe("choosing what to practice", () => {
  it("ranks a proven weak pair and ignores thin evidence", () => {
    const profile = profileWith({ qu: [28, 4], br: [60, 2], zy: [2, 1] });
    const targets = rankTargets(profile, NOW);
    expect(targets.map((target) => target.id)).toEqual(["qu"]);
    expect(targets[0]).toMatchObject({ kind: "pair", attempts: 32, errors: 4 });
  });

  it("drops a weak spot once enough clean practice outweighs it", () => {
    const profile = profileWith({ qu: [200, 4] });
    expect(rankTargets(profile, NOW)).toEqual([]);
  });

  it("builds a drill that is mostly the weak spot", () => {
    const profile = profileWith({ qu: [28, 4] });
    const plan = buildDrill(profile, NOW, 30, 7);
    const words = plan.text.split(" ");
    const focused = words.filter((word) => word.includes("qu")).length;

    expect(plan.focus?.id).toBe("qu");
    expect(words).toHaveLength(30);
    expect(focused).toBeGreaterThanOrEqual(18);
    expect(focused).toBeLessThan(30);
  });

  it("is reproducible and changes with the evidence", () => {
    const weakQu = profileWith({ qu: [28, 4] });
    const weakBr = profileWith({ br: [28, 4] });
    expect(buildDrill(weakQu, NOW, 30, 7)).toEqual(buildDrill(weakQu, NOW, 30, 7));
    expect(buildDrill(weakBr, NOW, 30, 7).focus?.id).toBe("br");
    expect(buildDrill(weakBr, NOW, 30, 7).text).not.toBe(buildDrill(weakQu, NOW, 30, 7).text);
  });

  it("falls back to a broad warm up with no evidence", () => {
    const plan = buildDrill(emptyProfile(), NOW, 20, 3);
    expect(plan.focus).toBeNull();
    expect(plan.text.split(" ")).toHaveLength(20);
  });
});

describe("finger guide", () => {
  it("maps keys to the recommended finger", () => {
    expect(fingerFor("f")).toBe("left index finger");
    expect(fingerFor("J")).toBe("right index finger");
    expect(fingerFor(";")).toBe("right pinky");
    expect(fingerFor(" ")).toBe("thumb");
    expect(fingerFor("~")).toBeNull();
  });
});

describe("spaced review", () => {
  const DAY = 86_400_000;
  const clean = (target: string, at: number) =>
    replaySession(
      { target },
      [...target].map((char, index) => ({ type: "insert" as const, char, at: at + index * 150 })),
    );

  it("doubles a skill's half life after clean sessions and halves it after a slip", () => {
    let profile = emptyProfile();
    for (let day = 0; day < 3; day++)
      profile = applySession(profile, clean("quiz quiz quiz", 0), day * DAY);
    expect(profile.keys.q?.halfLife).toBe(8);
    const slip = replaySession({ target: "quiz quiz quiz" }, [
      { type: "insert", char: "w", at: 0 },
      ...[..."uiz quiz quiz"].map((char, index) => ({
        type: "insert" as const,
        char,
        at: 150 + index * 150,
      })),
    ]);
    profile = applySession(profile, slip, 3 * DAY);
    expect(profile.keys.q?.halfLife).toBe(4);
  });

  it("brings a learned skill back once it has gone longer than its half life", () => {
    let profile = emptyProfile();
    for (let day = 0; day < 3; day++)
      profile = applySession(profile, clean("quiz quiz quiz", 0), day * DAY);
    expect(reviewsDue(profile, 3 * DAY).map((item) => item.id)).not.toContain("q");
    expect(reviewsDue(profile, 12 * DAY).map((item) => item.id)).toContain("q");
  });
});
