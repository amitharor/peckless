import { WORDS } from "./corpus.js";
import { baseKey, fingerFor, HOME_KEYS, keyPosition, needsShift } from "./layout.js";
import type { SessionState } from "./session.js";

/**
 * A small model of one typist, trained in the browser after every run.
 *
 * Two online regressions share one set of features that describe a single
 * keystroke in context (which keys and rows it moves between, what came
 * before, how far into the run). There are 15 habits plus a baseline; the
 * ids say "finger" for short, but every one is read from key positions,
 * since no keyboard reports which finger pressed a key:
 *
 * - slip: logistic regression for the chance that this keystroke is wrong
 *   on the first try.
 * - time: linear regression on the log of the clean gap before the key, so
 *   each weight reads as a speed multiplier.
 *
 * Both learn by stochastic gradient descent with L2 regularisation, one
 * keystroke at a time. Every keystroke is predicted before the model learns
 * from it (progressive validation), so the model is always being tested on
 * data it has not seen. That running score is what decides whether its
 * findings are shown.
 *
 * Why linear models and not trees or a network: one typist gives a few
 * thousand keystrokes, the model has to retrain in the browser after every
 * run, and each weight has to turn into a sentence someone can practise
 * from. The comparison is in docs/ml.md, "Every method, and why".
 */

/**
 * Bumped to 2 when Learn stopped training the model: guided lessons on
 * brand new keys don't show how someone types, so version 1 models were
 * reset rather than kept.
 */
export const MODEL_VERSION = 2;

/**
 * Labels read after "on", as in "a slip is twice as likely on ...". They
 * name keys and where they sit, never fingers: the app can't see which
 * finger anyone uses, so it doesn't claim to know.
 */
export const FEATURES = [
  { id: "bias", label: "any key" },
  { id: "sameFinger", label: "pairs like ed, un, ki and ft" },
  { id: "repeat", label: "double letters (ll, ee)" },
  { id: "sameHand", label: "two keys on the same side of the keyboard" },
  { id: "rowJump2", label: "jumps between top and bottom rows" },
  { id: "rowJump1", label: "moves up or down a row" },
  { id: "offHome", label: "keys off the middle row" },
  { id: "pinky", label: "the outer keys, like q, a, z and p" },
  { id: "ring", label: "keys like w, s, x, o and l" },
  { id: "shifted", label: "capitals and shifted symbols" },
  { id: "symbol", label: "numbers and symbols" },
  { id: "wordStart", label: "the first letter of a word" },
  { id: "afterSlip", label: "the key right after a slip" },
  { id: "late", label: "the last third of a run" },
  { id: "early", label: "the first seconds of a run" },
  { id: "space", label: "the space bar" },
] as const;

export type FeatureId = (typeof FEATURES)[number]["id"];
const SIZE = FEATURES.length;

interface Regression {
  readonly w: ReadonlyArray<number>;
  /** Keystrokes learned from. */
  readonly n: number;
}

export interface TypistModel {
  readonly version: typeof MODEL_VERSION;
  readonly slip: Regression;
  readonly time: Regression;
  /**
   * The prior it started from, if any. Regularisation pulls the weights
   * toward it rather than toward zero: shrinkage toward the population.
   */
  readonly anchor?: { readonly slip: ReadonlyArray<number>; readonly time: ReadonlyArray<number> };
  /** How often each feature has been seen, so thin evidence is not shown. */
  readonly seen: ReadonlyArray<number>;
  /** Progressive validation: losses on keystrokes before they were learned. */
  readonly score: {
    readonly slipModel: number;
    readonly slipBase: number;
    readonly timeModel: number;
    readonly timeBase: number;
    readonly slips: number;
    readonly keys: number;
    readonly timed: number;
    readonly logSum: number;
    /**
     * Calibration, in ten buckets of predicted slip chance: the sum of
     * predictions, the slips that happened, and the keys in each.
     */
    readonly calibration?: {
      readonly predicted: ReadonlyArray<number>;
      readonly slips: ReadonlyArray<number>;
      readonly keys: ReadonlyArray<number>;
    };
  };
}

/** One keystroke, described by where it falls and what came before. */
export interface Keystroke {
  readonly x: ReadonlyArray<number>;
  readonly slipped: boolean;
  /** Clean gap from the previous key, or null when there is none. */
  readonly gapMs: number | null;
}

export const START_SLIP = Math.log(0.05 / 0.95);
export const START_TIME = Math.log(220);
/**
 * No sound weight comes near this: 20 on the slip side is odds of five
 * hundred million to one, and on the time side a factor of e^20.
 */
export const MAX_WEIGHT = 20;
const RATE = 0.05;
const L2 = 1e-4;
const MAX_GAP_MS = 2000;
const MIN_SEEN = 80;
/** Keystrokes before the model's findings are worth showing. */
export const MODEL_READY = 1500;
/** With a prior from other typists to start from, a model is useful sooner. */
export const MODEL_READY_WITH_PRIOR = 500;

/**
 * What typists in general look like: the average weights of many typists'
 * models. A new model starts from it and is pulled toward it, so it says
 * something sensible early and your own evidence takes over as it builds.
 */
export interface Prior {
  readonly slip: ReadonlyArray<number>;
  readonly time: ReadonlyArray<number>;
  /** How many typists it was averaged from. */
  readonly typists: number;
}

/** Typists a prior needs before it is shared, so no one model can be read back from it. */
export const MIN_TYPISTS_FOR_PRIOR = 5;

/** Weights of the right length, every one finite and below MAX_WEIGHT. */
export const soundWeights = (w: ReadonlyArray<number> | undefined): boolean =>
  !!w && w.length === SIZE && w.every((v) => Number.isFinite(v) && Math.abs(v) <= MAX_WEIGHT);

/**
 * A stored model with weights that can't be right (a bug, a damaged
 * copy) gets those weights back from where it started, the prior or the
 * defaults. A prior it started from that can't be right is dropped. Its
 * counts, score and drill history are kept.
 */
export function repairModel(model: TypistModel): TypistModel {
  const slipOk = soundWeights(model.slip.w);
  const timeOk = soundWeights(model.time.w);
  const { anchor, ...rest } = model;
  const anchorOk = !anchor || (soundWeights(anchor.slip) && soundWeights(anchor.time));
  if (slipOk && timeOk && anchorOk) return model;
  // A damaged anchor is dropped: weights would be pulled toward it forever.
  const kept = anchor && anchorOk ? anchor : null;
  const start = emptyModel(kept ? { slip: kept.slip, time: kept.time, typists: 0 } : null);
  return {
    ...rest,
    ...(kept ? { anchor: kept } : {}),
    slip: slipOk ? model.slip : { ...model.slip, w: start.slip.w },
    time: timeOk ? model.time : { ...model.time, w: start.time.w },
  };
}

export function emptyModel(prior?: Prior | null): TypistModel {
  const zero = () => new Array<number>(SIZE).fill(0);
  const usable = prior && soundWeights(prior.slip) && soundWeights(prior.time);
  return {
    version: MODEL_VERSION,
    slip: { w: usable ? [...prior.slip] : [START_SLIP, ...zero().slice(1)], n: 0 },
    time: { w: usable ? [...prior.time] : [START_TIME, ...zero().slice(1)], n: 0 },
    ...(usable ? { anchor: { slip: [...prior.slip], time: [...prior.time] } } : {}),
    seen: zero(),
    score: {
      slipModel: 0,
      slipBase: 0,
      timeModel: 0,
      timeBase: 0,
      slips: 0,
      keys: 0,
      timed: 0,
      logSum: 0,
      calibration: { predicted: zero10(), slips: zero10(), keys: zero10() },
    },
  };
}

const zero10 = () => new Array<number>(10).fill(0);

const hand = (finger: string | null) =>
  finger === null || finger === "thumb" ? null : finger.startsWith("left") ? "left" : "right";

/** The features of typing `char` after `prev`. Shared by training and prediction. */
export function describe(
  prev: string | undefined,
  char: string,
  context: { progress: number; afterSlip: boolean },
): number[] {
  const x = new Array<number>(SIZE).fill(0);
  x[0] = 1;
  const key = baseKey(char);
  const set = (id: FeatureId) => {
    x[FEATURES.findIndex((feature) => feature.id === id)] = 1;
  };
  if (key === " ") set("space");
  if (prev === undefined || prev === " ") {
    if (key !== " ") set("wordStart");
  } else if (key !== " ") {
    const before = baseKey(prev);
    const fingerA = fingerFor(before);
    const fingerB = fingerFor(key);
    if (before === key) set("repeat");
    else if (fingerA !== null && fingerA === fingerB) set("sameFinger");
    else if (hand(fingerA) !== null && hand(fingerA) === hand(fingerB)) set("sameHand");
    const a = keyPosition(before);
    const b = keyPosition(key);
    if (a && b) {
      const rows = Math.abs(a.row - b.row);
      if (rows >= 2) set("rowJump2");
      else if (rows === 1) set("rowJump1");
    }
  }
  if (key !== " ") {
    if (!HOME_KEYS.includes(key)) set("offHome");
    const finger = fingerFor(key) ?? "";
    if (finger.endsWith("pinky")) set("pinky");
    if (finger.includes("ring")) set("ring");
    if (needsShift(char)) set("shifted");
    if (!/[a-z]/.test(key)) set("symbol");
  }
  if (context.afterSlip) set("afterSlip");
  if (context.progress > 2 / 3) set("late");
  if (context.progress < 1 / 6) set("early");
  return x;
}

/** Every first attempt of a finished run, as model input. */
export function keystrokes(session: SessionState): Keystroke[] {
  const out: Keystroke[] = [];
  const total =
    session.startedAt !== null && session.endedAt !== null
      ? Math.max(1, session.endedAt - session.startedAt)
      : 1;
  let previous: (typeof session.attempts)[number] | undefined;
  for (const attempt of session.attempts) {
    const slipped = attempt.actual !== attempt.expected;
    const follows =
      previous !== undefined &&
      previous.position === attempt.position - 1 &&
      previous.actual === previous.expected;
    const gap = follows && previous ? attempt.atMs - previous.atMs : null;
    out.push({
      x: describe(session.target[attempt.position - 1], attempt.expected, {
        progress: attempt.atMs / total,
        afterSlip: previous !== undefined && previous.actual !== previous.expected,
      }),
      slipped,
      gapMs: !slipped && gap !== null && gap > 0 && gap <= MAX_GAP_MS ? gap : null,
    });
    previous = attempt;
  }
  return out;
}

const dot = (w: ReadonlyArray<number>, x: ReadonlyArray<number>) =>
  w.reduce((sum, weight, index) => sum + weight * (x[index] ?? 0), 0);
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const clampP = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));

export function slipChance(model: TypistModel, x: ReadonlyArray<number>): number {
  return sigmoid(dot(model.slip.w, x));
}

export function expectedMs(model: TypistModel, x: ReadonlyArray<number>): number {
  return Math.exp(dot(model.time.w, x));
}

function step(
  w: ReadonlyArray<number>,
  x: ReadonlyArray<number>,
  error: number,
  n: number,
  anchor?: ReadonlyArray<number>,
) {
  // A slowly falling learning rate: quick to start, steady once it knows you.
  const rate = RATE / Math.sqrt(1 + n / 2000);
  return w.map((weight, index) => {
    const decay = index === 0 ? 0 : L2 * (weight - (anchor?.[index] ?? 0));
    return weight - rate * (error * (x[index] ?? 0) + decay);
  });
}

/**
 * Learns from one finished run. Each keystroke is scored before it is
 * learned, against a baseline that only knows the typist's average.
 * Pasted, composed or unverified runs teach nothing.
 */
export function trainModel(model: TypistModel, session: SessionState): TypistModel {
  const { pasted, composed, unverified } = session.flags;
  if (pasted || composed || unverified) return model;
  let slipW = [...model.slip.w];
  let timeW = [...model.time.w];
  let slipN = model.slip.n;
  let timeN = model.time.n;
  const seen = [...model.seen];
  const score = { ...model.score };
  const calibration = {
    predicted: [...(model.score.calibration?.predicted ?? zero10())],
    slips: [...(model.score.calibration?.slips ?? zero10())],
    keys: [...(model.score.calibration?.keys ?? zero10())],
  };
  for (const stroke of keystrokes(session)) {
    // Score first, on a keystroke the model has not learned from yet.
    const p = clampP(sigmoid(dot(slipW, stroke.x)));
    const base = clampP((score.slips + 1) / (score.keys + 20));
    const y = stroke.slipped ? 1 : 0;
    score.slipModel -= y ? Math.log(p) : Math.log(1 - p);
    score.slipBase -= y ? Math.log(base) : Math.log(1 - base);
    score.keys += 1;
    score.slips += y;
    // Buckets are narrow near zero, where nearly every key lands.
    const bucket = Math.min(9, Math.floor(Math.sqrt(p) * 10));
    calibration.predicted[bucket] = (calibration.predicted[bucket] ?? 0) + p;
    calibration.slips[bucket] = (calibration.slips[bucket] ?? 0) + y;
    calibration.keys[bucket] = (calibration.keys[bucket] ?? 0) + 1;
    slipW = step(slipW, stroke.x, p - y, slipN, model.anchor?.slip);
    slipN += 1;
    stroke.x.forEach((value, index) => {
      seen[index] = (seen[index] ?? 0) + value;
    });

    if (stroke.gapMs !== null) {
      const target = Math.log(stroke.gapMs);
      const guess = dot(timeW, stroke.x);
      const mean = score.timed ? score.logSum / score.timed : START_TIME;
      score.timeModel += (guess - target) ** 2;
      score.timeBase += (mean - target) ** 2;
      score.timed += 1;
      score.logSum += target;
      timeW = step(timeW, stroke.x, guess - target, timeN, model.anchor?.time);
      timeN += 1;
    }
  }
  return {
    version: MODEL_VERSION,
    slip: { w: slipW, n: slipN },
    time: { w: timeW, n: timeN },
    ...(model.anchor ? { anchor: model.anchor } : {}),
    seen,
    score: { ...score, calibration },
  };
}

/**
 * The prior from many typists' models: the mean of their weights. Only
 * models that are ready count, and fewer than MIN_TYPISTS_FOR_PRIOR gives
 * nothing, so no single typist's model can be read back out of it.
 */
export function averageModels(models: ReadonlyArray<TypistModel>): Prior | null {
  const ready = models.filter(
    (model) =>
      model.version === MODEL_VERSION &&
      soundWeights(model.slip.w) &&
      soundWeights(model.time.w) &&
      modelQuality(model).ready,
  );
  if (ready.length < MIN_TYPISTS_FOR_PRIOR) return null;
  const mean = (pick: (model: TypistModel) => ReadonlyArray<number>) =>
    Array.from(
      { length: SIZE },
      (_, index) => ready.reduce((sum, model) => sum + (pick(model)[index] ?? 0), 0) / ready.length,
    );
  return {
    slip: mean((model) => model.slip.w),
    time: mean((model) => model.time.w),
    typists: ready.length,
  };
}

/**
 * Predicted against observed slip rates, for buckets with enough keys. A
 * well calibrated model's points sit on the diagonal.
 */
export function calibration(model: TypistModel, minKeys = 40) {
  const table = model.score.calibration;
  if (!table) return [];
  return table.keys.flatMap((keys, index) =>
    keys >= minKeys
      ? [
          {
            predicted: (table.predicted[index] ?? 0) / keys,
            observed: (table.slips[index] ?? 0) / keys,
            keys,
          },
        ]
      : [],
  );
}

export interface ModelQuality {
  readonly keystrokes: number;
  /** Share of the baseline's log loss the model removes, on unseen keys. */
  readonly slipLift: number;
  /** Share of the baseline's squared error on log time the model removes. */
  readonly timeLift: number;
  /** Slip factors are only shown when this is true. */
  readonly slipsTrusted: boolean;
  /** Time factors are only shown when this is true. */
  readonly timingTrusted: boolean;
  readonly ready: boolean;
}

export function modelQuality(model: TypistModel): ModelQuality {
  const { score } = model;
  const slipLift = score.slipBase > 0 ? 1 - score.slipModel / score.slipBase : 0;
  const timeLift = score.timeBase > 0 ? 1 - score.timeModel / score.timeBase : 0;
  const enough = score.keys >= (model.anchor ? MODEL_READY_WITH_PRIOR : MODEL_READY);
  const slipsTrusted = enough && slipLift >= MIN_LIFT;
  const timingTrusted = enough && timeLift >= MIN_LIFT;
  return {
    keystrokes: score.keys,
    slipLift,
    timeLift,
    slipsTrusted,
    timingTrusted,
    ready: slipsTrusted || timingTrusted,
  };
}

/**
 * A side of the model (slips or timing) only reports factors once it
 * predicts at least 1% better than the typist's own averages on keys it
 * hadn't learned from yet.
 */
export const MIN_LIFT = 0.01;

export interface Factor {
  readonly id: FeatureId;
  readonly label: string;
  /** How much this multiplies the odds of a slip, all else equal. */
  readonly slipOdds: number;
  /**
   * How much this multiplies the chance of a slip, all else equal, for a key
   * at the typist's average slip rate. Odds and chances differ: odds of 2.1
   * turn a 5% chance into 9.95%, not 10.5%. This is the number to say aloud
   * as "times as likely"; for rare slips the two are close.
   */
  readonly slipTimes: number;
  /**
   * How much this multiplies the time a key takes, all else equal. The model
   * is linear on log time, so this scales the typical (median) time, and the
   * mean too as long as the spread on the log scale doesn't change.
   */
  readonly timeFactor: number;
  readonly seen: number;
}

/** What the model has learned, each factor with enough evidence behind it. */
export function factors(model: TypistModel): Factor[] {
  // A side that doesn't beat your averages says nothing: its factors are 1.
  const { slipsTrusted, timingTrusted } = modelQuality(model);
  const { slips, keys } = model.score;
  const usual = keys > 0 ? Math.min(0.99, Math.max(0.001, slips / keys)) : 0.05;
  return FEATURES.flatMap((feature, index) => {
    const seen = model.seen[index] ?? 0;
    if (index === 0 || seen < MIN_SEEN) return [];
    const odds = slipsTrusted ? Math.exp(model.slip.w[index] ?? 0) : 1;
    return [
      {
        id: feature.id,
        label: feature.label,
        slipOdds: odds,
        slipTimes: riskRatio(odds, usual),
        timeFactor: timingTrusted ? Math.exp(model.time.w[index] ?? 0) : 1,
        seen,
      },
    ];
  });
}

/**
 * The chance a key's slip goes from `usual` to, as a multiple of `usual`,
 * when its odds are multiplied by `odds`.
 */
export function riskRatio(odds: number, usual: number): number {
  return odds / (1 - usual + odds * usual);
}

/**
 * What the model expects for each key of a word, typed mid run: the chance
 * of a slip, and the typical (median) time since the key before. The first
 * key has no key before it, so no time.
 */
export function keyPredictions(model: TypistModel, word: string) {
  let prev: string | undefined;
  return [...word].map((char) => {
    const x = describe(prev, char, { progress: 0.5, afterSlip: false });
    const ms = prev === undefined ? null : expectedMs(model, x);
    prev = char;
    return { char, slipChance: slipChance(model, x), ms };
  });
}

/**
 * The chance of at least one slip in a word, and its typical time: the sum
 * of each key's median time, since the model predicts log time.
 */
export function wordDifficulty(model: TypistModel, word: string) {
  const keys = keyPredictions(model, word);
  const clean = keys.reduce((product, key) => product * (1 - key.slipChance), 1);
  const ms = keys.reduce((sum, key) => sum + (key.ms ?? 0), 0);
  return { slipChance: 1 - clean, ms };
}

/**
 * The words this typist is most likely to slip on, for a drill when no
 * single key stands out. Picks from the hardest fifth of the word list,
 * shuffled, never the same word twice in a row.
 */
export function hardestWords(
  model: TypistModel,
  count: number,
  seed: number,
  words: ReadonlyArray<string> = WORDS,
): string[] {
  const ranked = [...new Set(words)]
    .filter((word) => word.length >= 3)
    .map((word) => ({ word, ...wordDifficulty(model, word) }))
    .map((item) => ({ ...item, perChar: item.slipChance / item.word.length }))
    .sort((a, b) => b.perChar - a.perChar);
  const pool = ranked.slice(0, Math.max(12, Math.ceil(ranked.length / 5))).map((item) => item.word);
  let state = seed % 2 ** 32;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
  const out: string[] = [];
  while (out.length < count && pool.length) {
    const word = pool[Math.floor(random() * pool.length)] ?? "";
    if (word !== out[out.length - 1]) out.push(word);
  }
  return out;
}

/**
 * Expected calibration error: the gap between predicted and observed slip
 * rates, averaged over keys. 0 is perfect; under 0.02 is good.
 */
export function calibrationError(model: TypistModel): number | null {
  const points = calibration(model, 1);
  const keys = points.reduce((sum, point) => sum + point.keys, 0);
  return keys
    ? points.reduce(
        (sum, point) => sum + Math.abs(point.predicted - point.observed) * point.keys,
        0,
      ) / keys
    : null;
}
