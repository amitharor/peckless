import { makeTypist, REFIT, typeRun } from "@peckless/core";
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
const { learnFrom, loadModel } = await import("./model.js");
const { write } = await import("../account/vault.js");

const kept = () =>
  JSON.parse(store.get("peckless.recent.v1.guest") ?? "null") as {
    from: number;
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
});
