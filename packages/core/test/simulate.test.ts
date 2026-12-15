import { describe, expect, it } from "vitest";
import {
  emptyModel,
  FEATURES,
  keyPredictions,
  makeTypist,
  modelQuality,
  plantedEffects,
  simulateDrills,
  trainModel,
  typeRun,
  wordDifficulty,
} from "../src/index.js";

describe("keyPredictions", () => {
  it("adds up to the word's difficulty", () => {
    let model = emptyModel();
    const typist = makeTypist(4);
    for (let run = 1; run <= 6; run++) model = trainModel(model, typeRun(typist, run));
    const keys = keyPredictions(model, "between");
    const word = wordDifficulty(model, "between");
    expect(keys.map((key) => key.char).join("")).toBe("between");
    expect(keys[0]?.ms).toBeNull();
    expect(keys.slice(1).every((key) => (key.ms ?? 0) > 0)).toBe(true);
    expect(1 - keys.reduce((p, key) => p * (1 - key.slipChance), 1)).toBeCloseTo(word.slipChance);
    expect(keys.reduce((sum, key) => sum + (key.ms ?? 0), 0)).toBeCloseTo(word.ms);
  });
});

describe("plantedEffects", () => {
  it("gives one effect per habit, in the app's units", () => {
    const typist = makeTypist(2);
    const planted = plantedEffects(typist);
    expect(planted.map((p) => p.id)).toEqual(FEATURES.slice(1).map((f) => f.id));
    for (const habit of planted) {
      expect(habit.slipTimes).toBeGreaterThan(0);
      expect(habit.timeFactor).toBeGreaterThan(0);
    }
    // A habit with no planted effect reads as exactly 1.
    const none = typist.slipEffects.findIndex((value, at) => at > 0 && value === 0);
    if (none > 0) expect(planted[none - 1]?.slipTimes).toBe(1);
  });

  it("is recovered by the model from enough runs", () => {
    const typist = makeTypist(0);
    let model = emptyModel();
    for (let run = 1; run <= 20; run++) model = trainModel(model, typeRun(typist, run));
    expect(modelQuality(model).timingTrusted).toBe(true);
  });
});

describe("simulateDrills", () => {
  it("is the same for the same seed", () => {
    expect(simulateDrills("thompson", 9)).toEqual(simulateDrills("thompson", 9));
  });

  it("plays the best drill more often than random picks", () => {
    let bandit = 0;
    let random = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const late = (trial: ReturnType<typeof simulateDrills>) =>
        trial.picks.slice(-50).filter((arm) => trial.truth[arm] === trial.best).length;
      bandit += late(simulateDrills("thompson", seed));
      random += late(simulateDrills("random", seed));
    }
    expect(bandit).toBeGreaterThan(random * 1.5);
  });
});
