import { describe, expect, it } from "vitest";
import {
  emptyModel,
  FEATURES,
  fitSlips,
  keepRecent,
  learnRun,
  MAX_WEIGHT,
  makeTypist,
  modelMark,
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
const none: Recent = startRecent(emptyModel());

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
    const without = refitModel(state.model, { from: 0, mark: "", keys });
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
      const recent = { from: 0, mark: "", keys };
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

  it("leaves the model and the kept keys exactly as they were after a run that teaches nothing", () => {
    const typist = makeTypist(9);
    let state = { model: emptyModel(), recent: none };
    for (let run = 1; run <= 6; run++)
      state = learnRun(state.model, state.recent, typeRun(typist, run));
    // Even with a stale window, which would otherwise be refit.
    const synced = trainModel(state.model, typeRun(typist, 7));
    for (const flag of ["pasted", "composed", "unverified"] as const) {
      const session = typeRun(typist, 8);
      const flagged = { ...session, flags: { ...session.flags, [flag]: true } };
      const after = learnRun(synced, state.recent, flagged);
      expect(after.model).toBe(synced);
      expect(after.recent).toBe(state.recent);
    }
  });

  it("drops this device's keys once the model has learned on another device", () => {
    const typist = makeTypist(10);
    // Two laptops, taking turns, each keeping its own keys.
    let model = emptyModel();
    const kept: Record<"air" | "pro", Recent> = { air: none, pro: none };
    for (let run = 1; run <= 24; run++) {
      const device = run % 3 === 0 ? "pro" : "air";
      const session = typeRun(typist, run);
      const stale = kept[device].mark !== modelMark(model);
      const after = learnRun(model, kept[device], session);
      if (stale) {
        // Keys from before the other laptop's runs are gone, and with less
        // than a window of its own the model only learns key by key.
        expect(after.recent.keys.every((key) => key.run === 1)).toBe(true);
        expect(after.recent.from).toBe(model.slip.n);
        expect(after.model.slip.w).toEqual(trainModel(model, session).slip.w);
      }
      expect(after.recent.mark).toBe(modelMark(after.model));
      model = after.model;
      kept[device] = after.recent;
    }
    expect(soundWeights(model.slip.w)).toBe(true);
  });

  it("keeps the slip weights learned key by key when the fit doesn't settle", () => {
    const typist = makeTypist(11);
    let state = { model: emptyModel(), recent: none };
    for (let run = 1; run <= 5; run++)
      state = learnRun(state.model, state.recent, typeRun(typist, run));
    const trained = trainModel(state.model, typeRun(typist, 6));
    const recent = keepRecent(state.recent, typeRun(typist, 6));
    const once = { ...REFIT, steps: 1 };
    expect(fitSlips(trained, recent, once).converged).toBe(false);
    expect(refitModel(trained, recent, once).slip.w).toEqual(trained.slip.w);
  });

  it("stays sound through 100 perfect runs, then runs full of slips", () => {
    let state = { model: emptyModel(), recent: none };
    for (let run = 1; run <= 100; run++)
      state = learnRun(state.model, state.recent, typeRun(perfectly(12), run));
    const calm = state.model.slip.w[0] ?? 0;
    expect(soundWeights(state.model.slip.w)).toBe(true);
    const sloppy = { ...makeTypist(12), baseSlip: 0.3 };
    for (let run = 101; run <= 110; run++) {
      state = learnRun(state.model, state.recent, typeRun(sloppy, run));
      expect(soundWeights(state.model.slip.w)).toBe(true);
    }
    // It notices: the baseline rises a long way.
    expect((state.model.slip.w[0] ?? 0) - calm).toBeGreaterThan(2);
  });

  it("drops a prior that can't be right, even when the weights are sound", () => {
    const learned = trainModel(emptyModel(), typeRun(makeTypist(13), 1));
    const damaged = {
      ...learned,
      anchor: { slip: learned.slip.w.map((v, i) => (i === 0 ? -965000 : v)), time: learned.time.w },
    };
    const repaired = repairModel(damaged);
    expect(repaired.anchor).toBeUndefined();
    expect(repaired.slip.w).toEqual(learned.slip.w);
    let state = { model: damaged as typeof learned, recent: none };
    for (let run = 2; run <= 8; run++)
      state = learnRun(state.model, state.recent, typeRun(makeTypist(13), run));
    expect(state.model.anchor).toBeUndefined();
    expect(Math.max(...state.model.slip.w.map(Math.abs))).toBeLessThan(MAX_WEIGHT);
    // And a new model won't start from one.
    const bad = { slip: damaged.anchor.slip, time: learned.time.w, typists: 9 };
    expect(emptyModel(bad).anchor).toBeUndefined();
    expect(emptyModel(bad).slip.w).toEqual(emptyModel().slip.w);
  });

  it("tells apart two models that learned the same number of keys", () => {
    // Two laptops, offline, each learning four runs from the same start.
    const start = learnRun(emptyModel(), none, typeRun(makeTypist(14), 1));
    let a = start;
    let b = start;
    for (let run = 2; run <= 5; run++) {
      a = learnRun(a.model, a.recent, typeRun(makeTypist(14), run));
      b = learnRun(b.model, b.recent, typeRun(makeTypist(14), 100 + run));
    }
    // Force the counts to agree, as in the review's reproduction.
    const twin = {
      ...b.model,
      slip: { ...b.model.slip, n: a.model.slip.n },
      time: { ...b.model.time, n: a.model.time.n },
      score: { ...b.model.score, keys: a.model.score.keys },
    };
    expect(twin.slip.n).toBe(a.model.slip.n);
    expect(modelMark(twin)).not.toBe(modelMark(a.model));
    // B's model arrives on A: A's keys are stale and start again.
    const next = typeRun(makeTypist(14), 50);
    const after = learnRun(twin, a.recent, next);
    expect(after.recent.keys.every((key) => key.run === 1)).toBe(true);
    expect(after.model.slip.w).toEqual(trainModel(twin, next).slip.w);
  });

  it("gives the same mark to the same model, after a trip through storage too", () => {
    let state = { model: emptyModel(), recent: none };
    for (let run = 1; run <= 6; run++)
      state = learnRun(state.model, state.recent, typeRun(makeTypist(15), run));
    const stored = JSON.parse(JSON.stringify(state.model));
    expect(modelMark(stored)).toBe(modelMark(state.model));
    // Property order and drill choices don't matter.
    const reordered = {
      score: stored.score,
      seen: stored.seen,
      time: { n: stored.time.n, w: stored.time.w },
      slip: { n: stored.slip.n, w: stored.slip.w },
      version: stored.version,
      bandit: { arms: { weak: { n: 3, sum: 1 } }, pending: "weak" },
    };
    expect(modelMark(reordered)).toBe(modelMark(state.model));
    // So learning goes on with the same kept keys after a reload.
    const after = learnRun(stored, state.recent, typeRun(makeTypist(15), 7));
    expect(after.recent.keys.length).toBeGreaterThan(state.recent.keys.length);
  });
});
