import { describe, expect, it } from "vitest";
import {
  averageModels,
  emptyBandit,
  emptyModel,
  learnRun,
  makeTypist,
  modelMark,
  readBandit,
  readModel,
  soundWeights,
  startRecent,
  type TypistModel,
  trainModel,
  typeRun,
} from "../src/index.js";

/** A model that has learned something, as it would come back from storage. */
function learned(runs = 6): TypistModel {
  let state = { model: emptyModel(), recent: startRecent(emptyModel()) };
  for (let run = 1; run <= runs; run++)
    state = learnRun(state.model, state.recent, typeRun(makeTypist(21), run));
  return JSON.parse(JSON.stringify(state.model));
}

/** The model with one path replaced, as JSON would hold it. */
function damage(model: TypistModel, path: string, value: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(model));
  const keys = path.split(".");
  let at = copy;
  for (const key of keys.slice(0, -1)) at = at[key];
  at[keys[keys.length - 1] ?? ""] = value;
  return copy;
}

const good = learned();

describe("reading a stored model", () => {
  it("keeps a sound model exactly as it was", () => {
    const read = readModel(good);
    expect(read?.repaired).toEqual([]);
    expect(read?.model).toEqual(good);
    expect(modelMark(read?.model as TypistModel)).toBe(modelMark(good));
  });

  it("leaves drill choices out of the model, for readBandit", () => {
    const read = readModel({ ...good, bandit: { arms: {}, pending: null } });
    expect(read?.repaired).toEqual([]);
    expect(read?.model).not.toHaveProperty("bandit");
  });

  it("isn't a model at all: nothing, another version, the wrong shape", () => {
    for (const value of [null, undefined, 3, "model", [], {}, { ...good, version: 1 }])
      expect(readModel(value)).toBeNull();
  });

  const weights: ReadonlyArray<[string, unknown]> = [
    ["a string of the right length", "x".repeat(16)],
    ["strings", good.slip.w.map(String)],
    ["a missing number", good.slip.w.map((w, i) => (i === 3 ? null : w))],
    ["too few", good.slip.w.slice(1)],
    ["too large", good.slip.w.map((w, i) => (i === 0 ? -965694 : w))],
    ["not there", undefined],
  ];
  for (const [what, value] of weights) {
    it(`puts back slip weights that are ${what}, and keeps the rest`, () => {
      const read = readModel(damage(good, "slip.w", value));
      expect(read?.repaired).toEqual(["slip weights"]);
      expect(read?.model.slip.w).toEqual(emptyModel().slip.w);
      expect(read?.model.slip.n).toBe(good.slip.n);
      expect(read?.model.time).toEqual(good.time);
      expect(read?.model.score).toEqual(good.score);
      expect(read?.model.seen).toEqual(good.seen);
    });
  }

  it("puts weights back to the prior the model started from", () => {
    const prior = { slip: good.slip.w, time: good.time.w, typists: 7 };
    const model = JSON.parse(
      JSON.stringify(trainModel(emptyModel(prior), typeRun(makeTypist(2), 1))),
    );
    const read = readModel(damage(model, "time.w", "nope"));
    expect(read?.repaired).toEqual(["time weights"]);
    expect(read?.model.time.w).toEqual(good.time.w);
    expect(read?.model.anchor).toEqual(model.anchor);
  });

  it("drops a prior that can't be right and keeps the weights", () => {
    for (const anchor of [
      "anchor",
      { slip: good.slip.w },
      { slip: good.slip.w.map(() => 1e9), time: good.time.w },
    ]) {
      const read = readModel({ ...good, anchor });
      expect(read?.repaired).toEqual(["anchor"]);
      expect(read?.model).not.toHaveProperty("anchor");
      expect(read?.model.slip.w).toEqual(good.slip.w);
    }
  });

  it("takes a count that can't be right from the score", () => {
    for (const n of [-1, 2.5, "40", null]) {
      const read = readModel(damage(good, "slip.n", n));
      expect(read?.repaired).toEqual(["slip count"]);
      expect(read?.model.slip.n).toBe(good.score.keys);
      expect(read?.model.slip.w).toEqual(good.slip.w);
    }
    const read = readModel(damage(good, "time.n", good.slip.n + 1));
    expect(read?.repaired).toEqual(["time count"]);
    expect(read?.model.time.n).toBe(good.slip.n);
  });

  it("starts habit counts again when they can't be right", () => {
    for (const seen of [
      good.seen.slice(1),
      good.seen.map((n, i) => (i === 2 ? -1 : n)),
      good.seen.map((n, i) => (i === 2 ? good.slip.n + 1 : n)),
      "seen",
    ]) {
      const read = readModel(damage(good, "seen", seen));
      expect(read?.repaired).toEqual(["seen"]);
      expect(read?.model.seen.every((n) => n === 0)).toBe(true);
      expect(read?.model.slip).toEqual(good.slip);
    }
  });

  it("starts the score again when it doesn't add up, and keeps the weights", () => {
    for (const [path, value] of [
      ["score.slipModel", -1],
      ["score.timeBase", "1"],
      ["score.logSum", null],
      ["score.slips", good.score.keys + 1],
      ["score.timed", good.score.keys + 1],
      ["score.keys", 1.5],
      ["score", null],
    ] as const) {
      const read = readModel(damage(good, path, value));
      expect(read?.repaired).toContain("score");
      expect(read?.model.score.keys).toBe(0);
      expect(read?.model.slip.w).toEqual(good.slip.w);
      expect(read?.model.time.w).toEqual(good.time.w);
    }
  });

  it("starts calibration again when its buckets don't add up, and keeps the score", () => {
    const calibration = good.score.calibration;
    if (!calibration) throw new Error("expected calibration");
    const busy = calibration.keys.findIndex((n) => n > 0);
    for (const [path, value] of [
      ["score.calibration.keys", calibration.keys.slice(1)],
      ["score.calibration.slips", calibration.keys.map((n) => n + 1)],
      ["score.calibration.predicted", calibration.keys.map((n) => n + 5)],
      [
        "score.calibration.keys",
        calibration.keys.map((n, i) => (i === busy ? n + good.score.keys : n)),
      ],
      ["score.calibration", "calibration"],
    ] as const) {
      const read = readModel(damage(good, path, value));
      expect(read?.repaired).toEqual(["calibration"]);
      expect(read?.model.score.calibration?.keys.every((n) => n === 0)).toBe(true);
      expect(read?.model.score.keys).toBe(good.score.keys);
      expect(read?.model.score.slipModel).toBe(good.score.slipModel);
    }
  });

  it("keeps a model from before calibration was kept", () => {
    const { calibration: _, ...score } = good.score;
    const read = readModel({ ...good, score });
    expect(read?.repaired).toEqual([]);
    expect(read?.model.score).not.toHaveProperty("calibration");
  });

  it("learns on soundly from any repaired model", () => {
    const damaged = [
      damage(good, "slip.w", "x".repeat(16)),
      damage(good, "seen", null),
      damage(good, "score", null),
      { ...good, anchor: "anchor" },
    ];
    for (const value of damaged) {
      const model = readModel(value)?.model as TypistModel;
      const { model: next } = learnRun(model, startRecent(model), typeRun(makeTypist(21), 99));
      expect(soundWeights(next.slip.w)).toBe(true);
      expect(readModel(JSON.parse(JSON.stringify(next)))?.repaired).toEqual([]);
    }
  });

  it("leaves models that can't be read cleanly out of the shared prior", () => {
    const models = Array.from({ length: 6 }, () => learned(30));
    const damaged = [...models.slice(0, 4), damage(good, "slip.w", "x".repeat(16))];
    expect(averageModels(damaged)).toBeNull();
    expect(averageModels(models)).not.toBeNull();
  });
});

describe("reading stored drill choices", () => {
  it("keeps sound ones and starts damaged ones again", () => {
    const sound = {
      arms: { weak: { n: 3, sum: 1.5 }, model: { n: 0, sum: 0 }, broad: { n: 1, sum: -0.2 } },
      pending: "model",
    };
    expect(readBandit(sound)).toEqual(sound);
    for (const value of [
      null,
      "bandit",
      { arms: {}, pending: null },
      { ...sound, pending: "other" },
      { ...sound, arms: { ...sound.arms, weak: { n: -1, sum: 0 } } },
      { ...sound, arms: { ...sound.arms, broad: { n: 1, sum: "1" } } },
    ]) {
      expect(readBandit(value)).toEqual(emptyBandit());
    }
  });
});
