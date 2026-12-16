import { describe, expect, it } from "vitest";
import {
  emptyModel,
  FEATURES,
  fitSlips,
  keepRecent,
  learnRun,
  makeTypist,
  REFIT,
  type Recent,
  type RecentKey,
  refitModel,
  repairModel,
  soundWeights,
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

  // A typist with no slips at all: the slip baseline has no finite best
  // value, and plain Newton steps once ran it off to about minus a million.
  const perfectly = (id: number) => {
    const typist = makeTypist(id);
    return { ...typist, baseSlip: 1e-12, slipEffects: typist.slipEffects.map(() => -30) };
  };

  it("stays sound after perfect runs, then a run with slips", () => {
    for (const perfect of [1, 2, 3, 4, 8, 16, 40]) {
      let state = { model: emptyModel(), recent: none };
      for (let run = 1; run <= perfect; run++)
        state = learnRun(state.model, state.recent, typeRun(perfectly(perfect), run));
      expect(soundWeights(state.model.slip.w)).toBe(true);
      state = learnRun(state.model, state.recent, typeRun(makeTypist(perfect), 1000));
      expect(soundWeights(state.model.slip.w)).toBe(true);
      // Somewhere sensible: rarer than the 5% start, but not impossible.
      const base = state.model.slip.w[0] ?? 0;
      expect(base).toBeLessThan(-3);
      expect(base).toBeGreaterThan(-9);
      const fit = fitSlips(state.model, state.recent);
      expect(fit.converged).toBe(true);
    }
  });

  it("settles on windows with every key slipped, or with one kind of key", () => {
    const key = (bits: number, slipped: boolean, run: number): RecentKey => ({
      bits,
      slipped,
      gapMs: slipped ? null : 150,
      run,
    });
    const windows: RecentKey[][] = [
      Array.from({ length: 600 }, (_, k) => key(0, true, 1 + Math.floor(k / 100))),
      Array.from({ length: 600 }, (_, k) => key(1 << HABIT, false, 1 + Math.floor(k / 100))),
      Array.from({ length: 600 }, (_, k) => key(1 << HABIT, k % 2 === 0, 1 + Math.floor(k / 100))),
      Array.from({ length: 600 }, (_, k) => key(0, k === 599, 1 + Math.floor(k / 100))),
    ];
    for (const keys of windows) {
      const recent = { from: 0, keys };
      const fit = fitSlips(emptyModel(), recent);
      expect(fit.converged).toBe(true);
      expect(soundWeights(fit.w)).toBe(true);
      const model = refitModel(emptyModel(), recent);
      expect(soundWeights(model.slip.w)).toBe(true);
      expect(soundWeights(model.time.w)).toBe(true);
    }
  });

  it("converges on ordinary typists, in a handful of steps", () => {
    for (let id = 0; id < 8; id++) {
      const typist = makeTypist(id);
      let state = { model: emptyModel(), recent: none };
      for (let run = 1; run <= 20; run++) {
        state = learnRun(state.model, state.recent, typeRun(typist, run));
        if (state.recent.keys.length < 200) continue;
        const fit = fitSlips(state.model, state.recent);
        expect(fit.converged).toBe(true);
        expect(fit.steps).toBeLessThanOrEqual(6);
      }
    }
  });

  it("repairs a stored model with weights that can't be right, keeping its counts", () => {
    let learned = emptyModel();
    learned = trainModel(learned, typeRun(makeTypist(4), 1));
    const damaged = {
      ...learned,
      slip: { ...learned.slip, w: learned.slip.w.map((v, i) => (i === 0 ? -965694 : v)) },
      time: { ...learned.time, w: learned.time.w.map((v, i) => (i === 2 ? Number.NaN : v)) },
    };
    const repaired = repairModel(damaged);
    expect(soundWeights(repaired.slip.w)).toBe(true);
    expect(soundWeights(repaired.time.w)).toBe(true);
    expect(repaired.slip.w).toEqual(emptyModel().slip.w);
    expect(repaired.slip.n).toBe(learned.slip.n);
    expect(repaired.score).toEqual(learned.score);
    expect(repairModel(learned)).toBe(learned);
    // Learning goes on from the repaired weights.
    const { model } = learnRun(damaged, none, typeRun(makeTypist(4), 2));
    expect(soundWeights(model.slip.w)).toBe(true);
  });
});
