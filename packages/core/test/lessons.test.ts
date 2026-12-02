import { describe, expect, it } from "vitest";
import {
  buildLessonStep,
  fingerFor,
  KEYBOARD_ROWS,
  knownKeys,
  LESSONS,
  STEPS_PER_LESSON,
} from "../src/index.js";

describe("curriculum", () => {
  it("starts at the home row bumps", () => {
    expect(LESSONS[0]?.keys).toBe("fj");
  });

  it("teaches every key on the three rows exactly once", () => {
    const taught = [...knownKeys(LESSONS.length - 1)].sort().join("");
    const board = [...KEYBOARD_ROWS.join("")].sort().join("");
    expect(taught).toBe(board);
  });

  it("only teaches keys that have a recommended finger", () => {
    for (const key of knownKeys(LESSONS.length - 1)) expect(fingerFor(key)).not.toBeNull();
  });
});

describe("lesson text", () => {
  it("never asks for a key that has not been taught yet", () => {
    LESSONS.forEach((_, lessonIndex) => {
      const allowed = new Set(`${knownKeys(lessonIndex)} `);
      for (let step = 0; step < STEPS_PER_LESSON; step++) {
        const text = buildLessonStep(lessonIndex, step, 11 + step);
        expect(text.length).toBeGreaterThan(20);
        for (const char of text)
          expect(allowed.has(char), `${lessonIndex}/${step}: ${char}`).toBe(true);
      }
    });
  });

  it("opens the first lesson with only f and j", () => {
    expect(new Set(buildLessonStep(0, 0, 1).replaceAll(" ", ""))).toEqual(new Set("fj"));
  });

  it("puts a new key in every group of the mix step", () => {
    const groups = buildLessonStep(1, 1, 5).split(" ");
    for (const group of groups) expect(/[dk]/.test(group)).toBe(true);
  });

  it("uses real words once enough letters are known", () => {
    const words = buildLessonStep(LESSONS.length - 1, 2, 3).split(" ");
    expect(words).toContain(words.find((word) => word.length > 2));
    expect(words.every((word) => /^[a-z]+$/.test(word))).toBe(true);
  });

  it("is reproducible from its seed", () => {
    expect(buildLessonStep(6, 2, 9)).toBe(buildLessonStep(6, 2, 9));
  });
});
