import { describe, expect, it } from "vitest";
import {
  applySession,
  autoTargetWpm,
  buildDrill,
  buildWordDrill,
  emptyProfile,
  forecast,
  keyOutcomes,
  missedWords,
  msFromWpm,
  rankTargets,
  replaySession,
  type SessionEvent,
  type SkillProfile,
  wordOutcomes,
  wpmFromMs,
} from "../src/index.js";

/** Types `typed` against `target`, one key every `gapMs`. */
function run(target: string, typed: string, gapMs = 200) {
  const events: SessionEvent[] = [...typed].map((char, index) =>
    char === "<"
      ? { type: "backspace", at: index * gapMs }
      : { type: "insert", char, at: index * gapMs },
  );
  return replaySession({ target }, events);
}

describe("speed units", () => {
  it("converts between words per minute and milliseconds per key", () => {
    expect(msFromWpm(60)).toBe(200);
    expect(wpmFromMs(150)).toBe(80);
  });
});

describe("the automatic target", () => {
  it("starts at 40 with no history", () => {
    expect(autoTargetWpm([])).toBe(40);
  });

  it("sits a tenth above the usual speed, to the nearest 5", () => {
    expect(autoTargetWpm([70, 72, 75, 71, 74])).toBe(80);
  });

  it("follows the last ten runs, so it rises with the typist", () => {
    const early = Array.from({ length: 30 }, () => 40);
    const late = Array.from({ length: 10 }, () => 90);
    expect(autoTargetWpm([...early, ...late])).toBe(100);
  });

  it("ignores one lucky run and stays within sane limits", () => {
    expect(autoTargetWpm([50, 50, 50, 50, 120])).toBe(55);
    expect(autoTargetWpm([10])).toBe(30);
    expect(autoTargetWpm([400])).toBe(200);
  });
});

describe("forecast", () => {
  it("needs four sessions before it says anything", () => {
    expect(forecast([300, 280, 260], 150)).toBeNull();
  });

  it("extends a steady improvement to the target", () => {
    // 20 ms faster each session, 100 ms still to go.
    expect(forecast([300, 280, 260, 240], 140)).toEqual({ sessions: 5, nowMs: 240 });
  });

  it("reports zero once the key is at the target", () => {
    expect(forecast([200, 180, 160, 140], 150)?.sessions).toBe(0);
  });

  it("stays silent when a key is not getting faster or is too far away", () => {
    expect(forecast([250, 255, 250, 256], 150)).toBeNull();
    expect(forecast([400, 399, 398, 397], 150)).toBeNull();
  });
});

describe("speed in the skill profile", () => {
  it("keeps one trend point per key per session, from clean presses only", () => {
    let profile: SkillProfile = emptyProfile();
    profile = applySession(profile, run("aaaa aaaa", "aaaa aaaa", 200), 1000);
    profile = applySession(profile, run("aaaa aaaa", "aaaa aaaa", 150), 2000);
    expect(profile.keys.a?.trend).toEqual([200, 150]);
  });

  it("does not make a trend point from one or two presses", () => {
    const profile = applySession(emptyProfile(), run("ab ab", "ab ab"), 1000);
    expect(profile.keys.b?.trend).toBeUndefined();
  });

  it("ranks a slow key only after everything that is missed", () => {
    let profile: SkillProfile = emptyProfile();
    // "e" is typed cleanly but slowly; "o" is fast but missed twice per run.
    const target = "eeee oooo eeee oooo eeee";
    const typed = "eeee xo<oxo eeee oooo eeee";
    for (let round = 0; round < 3; round++)
      profile = applySession(profile, run(target, typed, 400), round);
    const ranked = rankTargets(profile, 3, 5, msFromWpm(60));
    expect(ranked.map((item) => `${item.id}:${item.reason}`)).toEqual([
      "o:errors",
      "oo:errors",
      "ee:speed",
      "e:speed",
    ]);
    // Without a target nothing is ever called slow.
    expect(rankTargets(profile, 3).map((item) => item.id)).toEqual(["o", "oo"]);
  });

  it("builds the drill around a slow key when nothing is missed", () => {
    let profile: SkillProfile = emptyProfile();
    for (let round = 0; round < 3; round++) {
      profile = applySession(profile, run("eeee eeee eeee", "eeee eeee eeee", 400), round);
    }
    const plan = buildDrill(profile, 3, 20, 1, undefined, msFromWpm(60));
    expect(plan.focus).toMatchObject({ reason: "speed" });
    expect(buildDrill(profile, 3, 20, 1).focus).toBeNull();
  });
});

describe("what one run says about each key", () => {
  it("counts first attempts, first attempt errors and mean clean time", () => {
    const outcomes = keyOutcomes(run("abab", "abxb"));
    expect(outcomes).toEqual({ a: [2, 1, null], b: [2, 0, 200] });
  });
});

describe("missed words", () => {
  it("lists each word with a first attempt error once, in order", () => {
    const session = run("the quick fox the lazy dog", "thx<e quick fax the lazy dog");
    expect(missedWords(session)).toEqual(["the", "fox"]);
  });

  it("is empty for a clean run", () => {
    expect(missedWords(run("so it goes", "so it goes"))).toEqual([]);
  });

  it("builds a drill that uses every word evenly and never twice in a row", () => {
    const words = buildWordDrill(["fox", "the", "lazy"], 12, 5).split(" ");
    expect(words).toHaveLength(12);
    for (const word of ["fox", "the", "lazy"]) {
      expect(words.filter((item) => item === word)).toHaveLength(4);
    }
    words.forEach((word, index) => {
      expect(word).not.toBe(words[index - 1]);
    });
    expect(buildWordDrill([], 12, 5)).toBe("");
  });
});

describe("word outcomes", () => {
  it("counts each word typed in full, its slips and its clean time", () => {
    // "the cat the dog", typed with a slip in the second "the" (x for h).
    const state = run("the cat the dog", "the cat txe dog", 100);
    const words = wordOutcomes(state);
    // Seen twice, slipped once; the clean one is the first word, which has no time.
    expect(words.the).toEqual([2, 1, 0, 0]);
    // "cat": three letters timed from the space before it: 300 ms.
    expect(words.cat).toEqual([1, 0, 300, 1]);
    expect(words.dog).toEqual([1, 0, 300, 1]);
  });

  it("leaves out words not finished, single letters and pauses", () => {
    const words = wordOutcomes(run("a cat sat", "a cat s", 100));
    expect(words.a).toBeUndefined();
    expect(words.sat).toBeUndefined();
    const slow = wordOutcomes(run("go now", "go now", 5000));
    expect(slow.now).toEqual([1, 0, 0, 0]);
  });
});
