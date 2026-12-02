import { describe, expect, it } from "vitest";
import {
  baseKey,
  buildScreen,
  dayStreak,
  earnedBadges,
  lessonScreens,
  PATH,
  SHIFT_LEFT,
  SHIFT_RIGHT,
  shiftFor,
  starsFor,
  UNITS,
} from "../src/index.js";

describe("course", () => {
  it("puts every lesson in exactly one unit, in order", () => {
    expect(UNITS.flatMap((unit) => unit.lessons)).toEqual(PATH.map((_, index) => index));
  });

  it("gives each lesson a meet screen per key, then three more", () => {
    const kinds = lessonScreens(1).map((screen) => screen.kind);
    expect(kinds).toEqual(["meet", "meet", "together", "words", "checkpoint"]);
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

  it("starts a new key alone and reaches from its home key", () => {
    expect(buildScreen(0, 0, 1)).toBe("f ff fff f ff fff ff ff");
    const meetT = buildScreen(3, 0, 1);
    expect(new Set(meetT.replaceAll(" ", ""))).toEqual(new Set("tf"));
    expect(buildScreen(15, 0, 1)).toMatch(/[A-Z]/);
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
