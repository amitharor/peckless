import { type Bandit, type DrillArm, emptyBandit } from "./bandit.js";
import {
  emptyModel,
  FEATURES,
  MIN_TYPISTS_FOR_PRIOR,
  MODEL_VERSION,
  modelQuality,
  type Prior,
  soundWeights,
  type TypistModel,
} from "./model.js";

/**
 * Stored models come back from browser storage and the database as plain
 * JSON, which TypeScript's types can't vouch for: a bug, an old version, a
 * hand edit or a damaged copy can put anything there. readModel checks
 * every field. What can be put right is put right, and what is still sound
 * is kept, so a damaged copy never costs more progress than it has to.
 */

const SIZE = FEATURES.length;
const BUCKETS = 10;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const amount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const counts = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every(count);
const amounts = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every(amount);

type Score = TypistModel["score"];

/** The progressive score, if every number in it is possible. */
function readScore(
  value: unknown,
  slipCount: number | null,
  timeCount: number | null,
): Score | null {
  if (!isObject(value)) return null;
  const { slipModel, slipBase, timeModel, timeBase, slips, keys, timed, logSum } = value;
  if (
    !amount(slipModel) ||
    !amount(slipBase) ||
    !amount(timeModel) ||
    !amount(timeBase) ||
    !count(slips) ||
    !count(keys) ||
    !count(timed) ||
    typeof logSum !== "number" ||
    !Number.isFinite(logSum) ||
    slips > keys ||
    timed > keys ||
    (slipCount !== null && keys > slipCount) ||
    (timeCount !== null && timed > timeCount)
  ) {
    return null;
  }
  return { slipModel, slipBase, timeModel, timeBase, slips, keys, timed, logSum };
}

/** Calibration buckets, if they add up: no bucket more slips or more predicted than keys. */
function readCalibration(value: unknown, score: Score): Score["calibration"] | null {
  if (!isObject(value)) return null;
  const { predicted, slips, keys: bucketKeys } = value;
  if (!amounts(predicted, BUCKETS) || !counts(slips, BUCKETS) || !counts(bucketKeys, BUCKETS)) {
    return null;
  }
  // Calibration can cover only part of the score after an upgrade or repair.
  let remainingSlips = score.slips;
  let remainingClean = score.keys - score.slips;
  for (let i = 0; i < BUCKETS; i++) {
    const n = bucketKeys[i] ?? 0;
    const errors = slips[i] ?? 0;
    if (errors > n || (predicted[i] ?? 0) > n + 1e-6) return null;
    remainingSlips -= errors;
    remainingClean -= n - errors;
    if (remainingSlips < 0 || remainingClean < 0) return null;
  }
  return { predicted: [...predicted], slips: [...slips], keys: [...bucketKeys] };
}

export interface ReadModel {
  readonly model: TypistModel;
  /** What had to be put right, for tests and logs; empty when it was sound. */
  readonly repaired: ReadonlyArray<string>;
}

/**
 * A stored model, checked field by field. Null when it isn't a model of
 * this version at all, so the caller starts a new one, as before.
 *
 * - Weights that can't be right go back to where the model started.
 * - A prior that can't be right is dropped.
 * - A count that can't be right is taken from the score, or starts again.
 * - A score that doesn't add up starts again: the model has to earn its
 *   place again rather than show findings on a record that can't be trusted.
 * - Calibration buckets that don't add up start again; the rest is kept.
 */
export function readModel(value: unknown): ReadModel | null {
  if (!isObject(value) || value.version !== MODEL_VERSION) return null;
  const repaired: string[] = [];
  const start = emptyModel();

  let anchor: TypistModel["anchor"];
  if (value.anchor !== undefined) {
    const a = value.anchor;
    if (isObject(a) && soundWeights(a.slip) && soundWeights(a.time)) {
      anchor = { slip: [...a.slip], time: [...a.time] };
    } else {
      repaired.push("anchor");
    }
  }
  const origin = anchor ? emptyModel({ slip: anchor.slip, time: anchor.time, typists: 0 }) : start;

  const rawSlip = isObject(value.slip) ? value.slip : {};
  const rawTime = isObject(value.time) ? value.time : {};
  const slipCount = count(rawSlip.n) ? rawSlip.n : null;
  const timeCount =
    count(rawTime.n) && (slipCount === null || rawTime.n <= slipCount) ? rawTime.n : null;

  // Training totals survive score resets, so they bound each validation history from above.
  const read = readScore(value.score, slipCount, timeCount);
  if (!read) repaired.push("score");
  let score: Score = read ?? start.score;
  const calibrationValue = isObject(value.score) ? value.score.calibration : undefined;
  if (read && calibrationValue !== undefined) {
    const calibration = readCalibration(calibrationValue, read);
    if (!calibration) repaired.push("calibration");
    const fresh = start.score.calibration;
    const kept = calibration ?? fresh;
    if (kept) score = { ...read, calibration: kept };
  }

  const regression = (
    name: "slip" | "time",
    raw: Record<string, unknown>,
    n: number | null,
    fallback: number,
  ) => {
    const w = soundWeights(raw.w) ? [...raw.w] : null;
    if (!w) repaired.push(`${name} weights`);
    if (n === null) repaired.push(`${name} count`);
    return { w: w ?? [...origin[name].w], n: n ?? fallback };
  };
  // Every timed observation was also a slip prediction.
  const slip = regression("slip", rawSlip, slipCount, Math.max(score.keys, timeCount ?? 0));
  const time = regression("time", rawTime, timeCount, score.timed);

  let seen = counts(value.seen, SIZE) ? [...value.seen] : null;
  if (!seen || seen.some((n) => n > slip.n)) {
    repaired.push("seen");
    seen = new Array<number>(SIZE).fill(0);
  }

  const model: TypistModel = {
    version: MODEL_VERSION,
    slip,
    time,
    ...(anchor ? { anchor } : {}),
    seen,
    score,
  };
  return { model, repaired };
}

/**
 * A model with weights or a prior that can't be right (a bug, a damaged
 * copy) gets them back from where it started. Its counts, score and drill
 * history are kept. See readModel.
 */
export function repairModel(model: TypistModel): TypistModel {
  const read = readModel(model);
  if (!read) return emptyModel();
  return read.repaired.length === 0 ? model : read.model;
}

const ARMS: ReadonlyArray<DrillArm> = ["weak", "model", "broad"];

/** The drill bandit stored with the model; anything that doesn't add up starts again. */
export function readBandit(value: unknown): Bandit {
  if (!isObject(value) || !isObject(value.arms)) return emptyBandit();
  const arms = value.arms;
  const sound = ARMS.every((arm) => {
    const stats = arms[arm];
    return (
      isObject(stats) &&
      count(stats.n) &&
      typeof stats.sum === "number" &&
      Number.isFinite(stats.sum)
    );
  });
  const pending = value.pending;
  if (!sound || !(pending === null || ARMS.includes(pending as DrillArm))) return emptyBandit();
  const stats = (arm: DrillArm) => {
    const s = arms[arm] as { n: number; sum: number };
    return { n: s.n, sum: s.sum };
  };
  return {
    arms: { weak: stats("weak"), model: stats("model"), broad: stats("broad") },
    pending: pending as DrillArm | null,
  };
}

/** cyrb53: a small, well mixed 53 bit string hash. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Which state of the model this is: its counts, its weights and how many
 * keys it has scored, in a fixed order, so the same model always gives the
 * same mark, here or after a trip through the database. Two models that
 * learned the same number of keys from different runs get different marks.
 * Drill choices are left out: changing them doesn't change what the model
 * learned.
 */
export function modelMark(model: TypistModel): string {
  return hash(
    JSON.stringify([
      model.version,
      model.slip.n,
      model.time.n,
      model.score.keys,
      model.slip.w,
      model.time.w,
    ]),
  );
}

/**
 * The prior from many typists' models: the mean of their weights. Only
 * models that are ready, and read back with nothing to repair, count, and fewer than MIN_TYPISTS_FOR_PRIOR gives
 * nothing, so no single typist's model can be read back out of it.
 */
export function averageModels(stored: ReadonlyArray<unknown>): Prior | null {
  const ready = stored.flatMap((value) => {
    const read = readModel(value);
    return read && read.repaired.length === 0 && modelQuality(read.model).ready ? [read.model] : [];
  });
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
