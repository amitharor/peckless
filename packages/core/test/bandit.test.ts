import { describe, expect, it } from "vitest";
import {
  chooseArm,
  createRandom,
  type DrillArm,
  emptyBandit,
  flowReward,
  playArm,
  rewardArm,
} from "../src/index.js";

describe("drill bandit", () => {
  it("scores a Flow run against the typist's recent spread", () => {
    expect(flowReward([50, 52, 51], 60)).toBeNull();
    expect(flowReward([50, 52, 51, 49, 50, 51], 50.5)).toBeCloseTo(0, 0);
    expect(flowReward([50, 52, 51, 49, 50, 51], 80)).toBe(3);
  });

  it("learns which drill helps and plays it most, while still trying the others", () => {
    // In this world, weak spot drills help a little and the others don't.
    const truth: Record<DrillArm, number> = { weak: 0.5, model: 0, broad: -0.2 };
    const noise = createRandom(9);
    let bandit = emptyBandit();
    const plays: DrillArm[] = [];
    for (let round = 0; round < 300; round++) {
      const arm = chooseArm(bandit, ["weak", "model", "broad"], round);
      plays.push(arm);
      bandit = rewardArm(playArm(bandit, arm), truth[arm] + (noise() * 2 - 1));
    }
    const late = plays.slice(-100);
    expect(late.filter((arm) => arm === "weak").length).toBeGreaterThan(70);
    expect(new Set(plays.slice(0, 30)).size).toBe(3);
  });

  it("only rewards a drill that was played", () => {
    expect(rewardArm(emptyBandit(), 2)).toEqual(emptyBandit());
  });
});
