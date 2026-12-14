import { expect, describe as group, it } from "vitest";
import {
  averageModels,
  calibration,
  calibrationError,
  createRandom,
  describe,
  emptyModel,
  FEATURES,
  factors,
  hardestWords,
  isMeasurable,
  learningCurve,
  modelQuality,
  replaySession,
  riskRatio,
  type SessionEvent,
  stamina,
  type TypistModel,
  trainModel,
  WORDS,
} from "../src/index.js";

const index = (id: string) => FEATURES.findIndex((feature) => feature.id === id);

/**
 * A made up typist with known habits: slips a lot on same finger
 * transitions and is slow jumping between the top and bottom rows.
 */
function simulatedRun(seed: number) {
  const random = createRandom(seed);
  const words = Array.from(
    { length: 60 },
    () => WORDS[Math.floor(random() * WORDS.length)] ?? "the",
  );
  const target = words.join(" ");
  const events: SessionEvent[] = [];
  let at = 0;
  let prev: string | undefined;
  for (const char of target) {
    const x = describe(prev, char, { progress: 0.5, afterSlip: false });
    const slipChance = x[index("sameFinger")] ? 0.3 : 0.02;
    const gap = 150 * (x[index("rowJump2")] ? 1.6 : 1) * (0.9 + random() * 0.2);
    at += gap;
    const slip = char !== " " && random() < slipChance;
    events.push({ type: "insert", char: slip ? (char === "q" ? "w" : "q") : char, at });
    prev = char;
  }
  return replaySession({ target }, events);
}

function trained(runs: number): TypistModel {
  let model = emptyModel();
  for (let run = 0; run < runs; run++) model = trainModel(model, simulatedRun(run + 1));
  return model;
}

group("the typist model", () => {
  const model = trained(60);

  it("finds the habits that were planted", () => {
    const found = Object.fromEntries(factors(model).map((factor) => [factor.id, factor]));
    expect(found.sameFinger?.slipOdds).toBeGreaterThan(4);
    expect(found.rowJump2?.timeFactor).toBeGreaterThan(1.35);
    // And nothing it was not told about stands out.
    expect(found.offHome?.slipOdds).toBeGreaterThan(0.6);
    expect(found.offHome?.slipOdds).toBeLessThan(1.6);
  });

  it("predicts unseen keystrokes better than the typist's average does", () => {
    const quality = modelQuality(model);
    expect(quality.keystrokes).toBeGreaterThan(10_000);
    expect(quality.slipLift).toBeGreaterThan(0.1);
    expect(quality.timeLift).toBeGreaterThan(0.1);
    expect(quality.ready).toBe(true);
  });

  it("is not ready with little data", () => {
    expect(modelQuality(trained(1)).ready).toBe(false);
  });

  it("learns nothing from a pasted run", () => {
    const run = simulatedRun(1);
    const pasted = { ...run, flags: { ...run.flags, pasted: true } };
    expect(trainModel(emptyModel(), pasted)).toEqual(emptyModel());
  });

  it("picks drill words full of the habit that causes slips", () => {
    const words = hardestWords(model, 30, 7);
    expect(words).toHaveLength(30);
    const sameFingerWords = words.filter((word) =>
      [...word].some(
        (char, at) =>
          at > 0 &&
          describe(word[at - 1], char, { progress: 0.5, afterSlip: false })[index("sameFinger")],
      ),
    );
    expect(sameFingerWords.length).toBeGreaterThan(25);
  });
});

group("deeper reads", () => {
  it("reads stamina from the middle of a run to its end", () => {
    expect(stamina([[60, 70, 70]])).toBeNull();
    const fading = Array.from({ length: 12 }, (_, at) => [60, 80, 72 + (at % 3)] as const);
    expect(stamina(fading)?.change).toBeCloseTo(-0.0875, 2);
    expect(stamina(fading)?.clear).toBe(true);
    // Up some runs, down others: no clear change.
    const mixed = Array.from({ length: 12 }, (_, at) => [60, 80, at % 2 ? 88 : 72] as const);
    expect(stamina(mixed)?.clear).toBe(false);
  });

  it("recovers the power law of practice", () => {
    // Speed = 20 * minutes ^ 0.3, with a little noise.
    const random = createRandom(3);
    const runs = Array.from({ length: 30 }, (_, at) => {
      const minutes = (at + 1) * 2;
      return { minutes, wpm: 20 * minutes ** 0.3 * (0.97 + random() * 0.06) };
    });
    const curve = learningCurve(runs, 90);
    expect(curve?.exponent).toBeCloseTo(0.3, 1);
    expect(curve?.fit).toBeGreaterThan(0.9);
    // 20 * m ^ 0.3 reaches 90 at about 150 minutes; 60 are done.
    expect(curve?.minutesTo).toBeGreaterThan(60);
    expect(curve?.minutesTo).toBeLessThan(130);
    expect(learningCurve(runs.slice(0, 5), 60)).toBeNull();
  });

  it("says when a target is out of reach rather than guessing", () => {
    const flat = Array.from({ length: 12 }, (_, at) => ({ minutes: at + 1, wpm: 40 }));
    expect(learningCurve(flat, 80)?.minutesTo).toBeNull();
  });
});

group("calibration", () => {
  it("predicts slip rates close to what happens", () => {
    let model = emptyModel();
    for (let run = 0; run < 60; run++) model = trainModel(model, simulatedRun(run + 1));
    expect(calibration(model).length).toBeGreaterThan(2);
    // Off by under two points of slip rate, averaged over every key.
    expect(calibrationError(model)).toBeLessThan(0.02);
  });
});

group("a prior from other typists", () => {
  it("is only made from enough ready typists", () => {
    expect(averageModels([trained(30)])).toBeNull();
  });

  it("gets a new typist useful sooner, and still learns them", () => {
    // Five typists who share the habits a new one also has.
    const others = [1, 2, 3, 4, 5].map((offset) => {
      let model = emptyModel();
      for (let run = 0; run < 25; run++)
        model = trainModel(model, simulatedRun(100 * offset + run));
      return model;
    });
    const prior = averageModels(others);
    expect(prior?.typists).toBe(5);

    let cold = emptyModel();
    let warm = emptyModel(prior);
    for (let run = 0; run < 3; run++) {
      cold = trainModel(cold, simulatedRun(900 + run));
      warm = trainModel(warm, simulatedRun(900 + run));
    }
    // Scored on keys before learning from them: the warm start predicts better early.
    expect(warm.score.slipModel).toBeLessThan(cold.score.slipModel);
    expect(modelQuality(warm).ready).toBe(true);
    expect(modelQuality(cold).ready).toBe(false);
  });
});

group("measurable runs", () => {
  it("leaves out a screen that found one key", () => {
    expect(isMeasurable({ elapsedMs: 0, positionsAttempted: 1 })).toBe(false);
    expect(isMeasurable({ elapsedMs: 30_000, positionsAttempted: 120 })).toBe(true);
  });
});

group("riskRatio", () => {
  it("turns an odds ratio into a change in chance", () => {
    // Odds of 2.1 take a 5% chance to 9.95%, a 20% chance to 34.4%.
    expect(riskRatio(2.1, 0.05) * 0.05).toBeCloseTo(0.0995, 4);
    expect(riskRatio(2.1, 0.2) * 0.2).toBeCloseTo(0.3443, 4);
    // Rare events: the two agree. No effect: 1.
    expect(riskRatio(2.1, 0.001)).toBeCloseTo(2.1, 2);
    expect(riskRatio(1, 0.3)).toBe(1);
  });
});
