import { expect, test } from "vitest";
import { createSession, createTypist, replaySession } from "../src/index.js";

test("learners are isolated and withhold early predictions", () => {
  const learner = createTypist();
  const options = { target: "hello" };
  expect(() => learner.learn(createSession(options))).toThrow();
  const events = [...options.target].map((char, i) => ({
    type: "insert" as const,
    char,
    at: i * 170,
  }));
  learner.learn(replaySession(options, events));
  expect(learner.analyze().quality.keystrokes).toBe(5);
  expect(learner.analyze().factors).toEqual([]);
  expect(createTypist().analyze().quality.keystrokes).toBe(0);
  expect(learner.predict("hello")).toEqual({ slipChance: null, typicalGapSumMs: null });
  expect(learner.recommend()).toEqual([]);
});
