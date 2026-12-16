import { describe, expect, it } from "vitest";
import {
  emptyModel,
  FEATURES,
  keepRecent,
  learnRun,
  makeTypist,
  REFIT,
  type Recent,
  refitModel,
  startRecent,
  trainModel,
  typeRun,
} from "../src/index.js";

const HABIT = FEATURES.findIndex((feature) => feature.id === "sameFinger");
const none: Recent = { from: 0, keys: [] };

describe("the refit after each run", () => {
  it("keeps a window of recent runs and nothing from runs that teach nothing", () => {
    const typist = makeTypist(2);
    let recent = none;
    for (let run = 1; run <= REFIT.runs + 5; run++)
      recent = keepRecent(recent, typeRun(typist, run));
    const runs = new Set(recent.keys.map((key) => key.run));
    expect(runs.size).toBe(REFIT.runs);
    expect(Math.min(...runs)).toBe(6);
    expect(recent.keys.length).toBeLessThanOrEqual(REFIT.keys);

    const pasted = typeRun(typist, 99);
    const flagged = { ...pasted, flags: { ...pasted.flags, pasted: true } };
    expect(keepRecent(recent, flagged)).toBe(recent);
  });

  it("finds a habit closer to its real size than learning key by key alone", () => {
    const errors = { refit: [] as number[], online: [] as number[] };
    for (let id = 0; id < 12; id++) {
      const typist = makeTypist(id);
      let state = { model: emptyModel(), recent: none };
      let online = emptyModel();
      for (let run = 1; run <= 20; run++) {
        const session = typeRun(typist, run);
        state = learnRun(state.model, state.recent, session);
        online = trainModel(online, session);
      }
      const truth = typist.slipEffects[HABIT] ?? 0;
      errors.refit.push(Math.abs((state.model.slip.w[HABIT] ?? 0) - truth));
      errors.online.push(Math.abs((online.slip.w[HABIT] ?? 0) - truth));
    }
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean(errors.refit)).toBeLessThan(mean(errors.online));
  });

  it("keeps the score and counts that learning key by key gave", () => {
    const session = typeRun(makeTypist(5), 1);
    const { model } = learnRun(emptyModel(), none, session);
    const online = trainModel(emptyModel(), session);
    expect(model.score).toEqual(online.score);
    expect(model.seen).toEqual(online.seen);
    expect(model.slip.n).toBe(online.slip.n);
  });

  it("leaves a model alone until this device has a window of its own", () => {
    const typist = makeTypist(7);
    let learned = emptyModel();
    for (let run = 1; run <= 10; run++) learned = trainModel(learned, typeRun(typist, run));
    // A new device: the model came with the account, the keys start here.
    let state = { model: learned, recent: startRecent(learned) };
    for (let run = 11; run <= 13; run++) {
      const session = typeRun(typist, run);
      const online = trainModel(state.model, session);
      state = learnRun(state.model, state.recent, session);
      expect(state.model.slip.w).toEqual(online.slip.w);
    }
  });

  it("a habit taken out of the kept keys gets no weight", () => {
    const typist = makeTypist(3);
    let state = { model: emptyModel(), recent: none };
    for (let run = 1; run <= 8; run++)
      state = learnRun(state.model, state.recent, typeRun(typist, run));
    const keys = state.recent.keys.map((key) => ({ ...key, bits: key.bits & ~(1 << HABIT) }));
    const without = refitModel(state.model, { from: 0, keys });
    expect(Math.abs(without.slip.w[HABIT] ?? 1)).toBeLessThan(1e-6);
    expect(Math.abs(without.time.w[HABIT] ?? 1)).toBeLessThan(1e-6);
  });
});
