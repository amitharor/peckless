import { emptyBandit, makeTypist, modelMark, REFIT, typeRun } from "@peckless/core";
import { beforeEach, describe, expect, it } from "vitest";

// Tests run without a browser: a small stand in for localStorage is enough.
const store = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    },
    addEventListener: () => {},
  },
});
const { learnFrom, loadBandit, loadModel } = await import("./model.js");
const { write } = await import("../account/vault.js");

const KEY = "peckless.recent.v1.guest";
const kept = () =>
  JSON.parse(store.get(KEY) ?? "null") as {
    from: number;
    mark: string;
    keys: number[][];
  } | null;

describe("learning after a run", () => {
  beforeEach(() => {
    store.clear();
    write("model", {});
  });

  it("keeps the recent keys on the device, compactly, and the model learns", () => {
    const typist = makeTypist(1);
    for (let run = 1; run <= 3; run++) learnFrom(typeRun(typist, run));
    const recent = kept();
    expect(recent?.from).toBe(0);
    expect(recent?.keys.length).toBe(loadModel().slip.n);
    expect(new Set(recent?.keys.map((key) => key[3]))).toEqual(new Set([1, 2, 3]));
    // Habit bits, slipped, gap or -1, run: no letters.
    for (const key of recent?.keys ?? []) expect(key).toHaveLength(4);
  });

  it("starts the kept keys again when the model was reset", () => {
    const typist = makeTypist(2);
    learnFrom(typeRun(typist, 1));
    learnFrom(typeRun(typist, 2));
    // The model is reset; the device still has the old keys.
    write("model", {});
    expect(loadModel().slip.n).toBe(0);
    learnFrom(typeRun(typist, 3));
    expect(new Set(kept()?.keys.map((key) => key[3]))).toEqual(new Set([1]));
  });

  it("never keeps more than the window", () => {
    const typist = makeTypist(3);
    for (let run = 1; run <= REFIT.runs + 3; run++) learnFrom(typeRun(typist, run));
    expect(new Set(kept()?.keys.map((key) => key[3])).size).toBe(REFIT.runs);
  });

  it("starts again from damaged or outdated kept keys, and the model stays sound", () => {
    const typist = makeTypist(4);
    learnFrom(typeRun(typist, 1));
    learnFrom(typeRun(typist, 2));
    for (const damaged of [
      "{not json",
      JSON.stringify({ from: 0, keys: [[1, 0, 120, 1]] }), // kept before marks
      JSON.stringify({ from: 0, n: 300, keys: [[1, 0, 120, 1]] }), // kept with a count
      JSON.stringify({ from: 0, mark: modelMark(loadModel()), keys: [[1, 0, null, 1]] }),
      JSON.stringify({ from: 0, mark: modelMark(loadModel()), keys: [[-1, 0, 120, 1]] }),
      JSON.stringify({ from: 0, mark: modelMark(loadModel()), keys: [[1, 2, 120, 1]] }),
      JSON.stringify({ from: -1, mark: modelMark(loadModel()), keys: [] }),
      JSON.stringify({ from: 0, mark: "another model", keys: [[1, 0, 120, 1]] }),
    ]) {
      store.set(KEY, damaged);
      const model = learnFrom(typeRun(typist, 3));
      expect(model.slip.w.every(Number.isFinite)).toBe(true);
      // The window started again at this run.
      expect(new Set(kept()?.keys.map((key) => key[3]))).toEqual(new Set([1]));
      expect(kept()?.mark).toBe(modelMark(model));
    }
  });

  it("repairs a stored model with weights that can't be right", () => {
    learnFrom(typeRun(makeTypist(5), 1));
    const model = loadModel();
    write("model", { ...model, slip: { ...model.slip, w: model.slip.w.map(() => -965000) } });
    expect(loadModel().slip.w.every((w) => Math.abs(w) < 20)).toBe(true);
    expect(loadModel().slip.n).toBe(model.slip.n);
    // And the next run learns soundly from it.
    expect(learnFrom(typeRun(makeTypist(5), 2)).slip.w.every((w) => Math.abs(w) < 20)).toBe(true);
  });

  it("starts a new model from stored JSON that isn't a model, and keeps drill choices apart", () => {
    for (const stored of ["model", { version: 1 }, { version: 2, slip: "x".repeat(16) }]) {
      write("model", stored);
      expect(loadModel().slip.w.every(Number.isFinite)).toBe(true);
      expect(loadBandit()).toEqual(emptyBandit());
    }
    learnFrom(typeRun(makeTypist(6), 1));
    write("model", { ...loadModel(), bandit: { arms: "damaged", pending: null } });
    expect(loadBandit()).toEqual(emptyBandit());
    expect(loadModel().slip.n).toBeGreaterThan(0);
  });
});
