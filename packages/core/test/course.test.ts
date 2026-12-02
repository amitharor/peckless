import { describe, expect, it } from "vitest";
import {
  baseKey,
  buildScreen,
  dayStreak,
  earnedBadges,
  lessonScreens,
  levelFor,
  PATH,
  SHIFT_LEFT,
  SHIFT_RIGHT,
  shiftFor,
  starsFor,
  UNITS,
  xpFor,
} from "../src/index.js";

describe("course", () => {
  it("puts every lesson in exactly one unit, in order", () => {
    expect(UNITS.flatMap((unit) => unit.lessons)).toEqual(PATH.map((_, index) => index));
  });

  it("builds a lesson out of many small steps", () => {
    const kinds = lessonScreens(1).map((screen) => screen.kind);
    expect(kinds).toEqual([
      "find",
      "meet",
      "find",
      "meet",
      "together",
      "combos",
      "words",
      "words",
      "review",
      "checkpoint",
    ]);
    // Shift can not be found as a character, so it has no find screens.
    expect(lessonScreens(15).map((screen) => screen.kind)).not.toContain("find");
  });

  it("never asks for a key that has not been taught", () => {
    PATH.forEach((_, index) => {
      const allowed = new Set(`${PATH.slice(0, index + 1).join("")} `);
      lessonScreens(index).forEach((_screen, screen) => {
        for (const char of buildScreen(index, screen, index * 10 + screen)) {
          expect(allowed.has(baseKey(char))).toBe(true);
          const side = shiftFor(char);
          if (side) expect(allowed.has(side === "left" ? SHIFT_LEFT : SHIFT_RIGHT)).toBe(true);
        }
      });
    });
  });

  it("starts with one key press, then that key alone", () => {
    expect(buildScreen(0, 0, 1)).toBe("f");
    expect(buildScreen(0, 1, 1)).toBe("f f f f f f f f f f");
    expect(buildScreen(0, 4, 1)).toBe("f j f j fj jf ff jj fjf jfj");
    expect(buildScreen(15, 0, 1)).toMatch(/[A-Z]/);
  });

  it("levels up with experience", () => {
    expect(xpFor(3)).toBe(700);
    expect(levelFor(0).name).toBe("Egg");
    expect(levelFor(4000 + 1000)).toMatchObject({ index: 1, name: "Hatchling", into: 0.25 });
    expect(levelFor(999_999).name).toBe("Peckless");
  });

  it("scores stars from accuracy", () => {
    expect([1, 0.98, 0.95, 0.9, 0.8].map(starsFor)).toEqual([3, 3, 2, 1, 0]);
  });

  it("counts days in a row, allowing today to be still open", () => {
    expect(dayStreak(["2026-12-01", "2026-11-30", "2026-11-28"], "2026-12-02")).toBe(2);
    expect(dayStreak(["2026-12-02", "2026-12-01"], "2026-12-02")).toBe(2);
    expect(dayStreak(["2026-11-20"], "2026-12-02")).toBe(0);
  });

  it("awards badges from progress and evidence", () => {
    const badges = earnedBadges(
      { stars: { "0": 3 }, days: ["2026-12-02"] },
      { bestStreak: 45, bestEvenness: 0.5, today: "2026-12-02" },
    );
    expect(badges).toEqual(["first_lesson", "home_base", "clean_40"]);
  });
});
