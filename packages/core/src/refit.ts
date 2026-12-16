import { keystrokes, START_SLIP, soundWeights, type TypistModel, trainModel } from "./model.js";
import type { SessionState } from "./session.js";
import { modelMark, repairModel } from "./stored.js";

/**
 * A second pass after every run. Learning one key at a time with a falling
 * rate is cheap but slow: after 20 runs it still shows habits at a fraction
 * of their size, and a habit the typist has fixed keeps showing for many
 * runs (docs/experiment.md, section 6). So after each run the app also fits
 * the same two regressions on the typist's recent keys, newer runs counting
 * more, and keeps those weights: key times exactly, by a closed form solve,
 * and slips by Newton's method with a line search, to convergence.
 *
 * The recent keys stay on the device. Only the weights sync, as before.
 */

/** One keystroke kept for the refit: its habits as bits, and what happened. */
export interface RecentKey {
  /** Bit i set when habit i applies; bit 0, the baseline, is implied. */
  readonly bits: number;
  readonly slipped: boolean;
  /** Milliseconds since the key before, when it counts as a timing. */
  readonly gapMs: number | null;
  /** Which run it came from, counting up; older runs weigh less. */
  readonly run: number;
}

export const REFIT = {
  /** Runs kept on the device. */
  runs: 30,
  /** At most this many keys, however long the runs. */
  keys: 6000,
  /** A run this many runs old counts half as much as the newest. */
  halfLife: 12,
  /** Ridge strength, in keys: how strongly thin evidence is pulled to the anchor. */
  ridge: 3,
  /** Ridge strength on the slip baseline, in keys, toward where the model started. */
  baseline: 1,
  /** At most this many Newton steps; it usually settles in a handful. */
  steps: 25,
} as const;

/** The keys of a finished run in the form the refit keeps. */
export function recentKeys(session: SessionState, run: number): RecentKey[] {
  return keystrokes(session).map((stroke) => ({
    bits: stroke.x.reduce((bits, value, i) => (i > 0 && value > 0 ? bits | (1 << i) : bits), 0),
    slipped: stroke.slipped,
    gapMs: stroke.gapMs,
    run,
  }));
}

/**
 * The keys this device keeps. `from` is how many keys the model had
 * already learned when this device started keeping them: 0 when the model
 * started here, more when it came from another device. `mark` is the
 * model's mark (modelMark) when this device last learned from a run: if the
 * model has changed since, it learned on another device, and these keys no
 * longer tell its whole recent story.
 */
export interface Recent {
  readonly from: number;
  readonly mark: string;
  readonly keys: ReadonlyArray<RecentKey>;
}

/** Adds a run's keys and drops runs that have aged out. Runs that teach nothing add nothing. */
export function keepRecent(recent: Recent, session: SessionState): Recent {
  const { pasted, composed, unverified } = session.flags;
  if (pasted || composed || unverified) return recent;
  const run = (recent.keys[recent.keys.length - 1]?.run ?? 0) + 1;
  const keys = [...recent.keys, ...recentKeys(session, run)]
    .filter((key) => key.run > run - REFIT.runs)
    .slice(-REFIT.keys);
  return { from: recent.from, mark: recent.mark, keys };
}

/** Nothing kept yet, for a model that has learned `from` keys elsewhere. */
export const startRecent = (model: TypistModel): Recent => ({
  from: model.slip.n,
  mark: modelMark(model),
  keys: [],
});

/**
 * What the app does after a finished run: learn its keys one at a time,
 * keep them, then refit on the recent keys. Returns both, so the caller
 * can store the keys on the device and the model with the account.
 *
 * A pasted, composed or unverified run changes nothing at all, not even
 * by setting off a refit. And if the model has learned on another device
 * since this one last did, the keys kept here are stale: they start again,
 * and the model learns key by key until this device has a window of its own.
 */
export function learnRun(
  model: TypistModel,
  recent: Recent,
  session: SessionState,
): { model: TypistModel; recent: Recent } {
  const { pasted, composed, unverified } = session.flags;
  if (pasted || composed || unverified) return { model, recent };
  const base = repairModel(model);
  const current = recent.mark === modelMark(base) ? recent : startRecent(base);
  const next = keepRecent(current, session);
  const learned = refitModel(trainModel(base, session), next);
  return { model: learned, recent: { ...next, mark: modelMark(learned) } };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
/** log(1 + e^z) without overflow. */
const softplus = (z: number) => Math.max(z, 0) + Math.log1p(Math.exp(-Math.abs(z)));

/** Solves A x = b for a small symmetric positive definite A (Gaussian elimination). */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r]?.[col] ?? 0) > Math.abs(m[pivot]?.[col] ?? 0)) pivot = r;
    }
    [m[col], m[pivot]] = [m[pivot] ?? [], m[col] ?? []];
    const lead = m[col]?.[col] ?? 0;
    if (Math.abs(lead) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = (m[r]?.[col] ?? 0) / lead;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        const row = m[r] ?? [];
        row[c] = (row[c] ?? 0) - factor * (m[col]?.[c] ?? 0);
      }
    }
  }
  return m.map((row, i) => {
    const lead = row[i] ?? 0;
    return Math.abs(lead) < 1e-12 ? 0 : (row[n] ?? 0) / lead;
  });
}

/** What the slip fit did: its weights, the steps it took, and whether it settled. */
export interface SlipFit {
  readonly w: number[];
  readonly steps: number;
  readonly converged: boolean;
}

type FitOptions = { halfLife: number; ridge: number; baseline: number; steps: number };

/** The keys as rows of 0s and 1s with the baseline first, and each key's weight by age. */
function design(recent: Recent, size: number, halfLife: number) {
  const kept = recent.keys;
  const newest = kept[kept.length - 1]?.run ?? 0;
  return {
    xs: kept.map((key) =>
      Array.from({ length: size }, (_, i) => (i === 0 ? 1 : (key.bits >> i) & 1)),
    ),
    weight: kept.map((key) => 0.5 ** ((newest - key.run) / halfLife)),
  };
}

/**
 * Weighted logistic regression for slips, by Newton's method with a
 * backtracking line search, so every step lowers the penalised loss. The
 * baseline has a weak ridge too: a window with no slips at all has no
 * finite best baseline without one, and Newton steps from there can run
 * off to minus a million.
 */
export function fitSlips(model: TypistModel, recent: Recent, options: FitOptions = REFIT): SlipFit {
  const size = model.slip.w.length;
  const kept = recent.keys;
  const { xs, weight } = design(recent, size, options.halfLife);
  const anchor = [...(model.anchor?.slip ?? new Array<number>(size).fill(0))];
  if (!model.anchor) anchor[0] = START_SLIP;
  const ridge = (i: number) => (i === 0 ? options.baseline : options.ridge);
  const y = kept.map((key) => (key.slipped ? 1 : 0));

  const loss = (w: ReadonlyArray<number>) => {
    let total = 0;
    for (let i = 0; i < size; i++) total += 0.5 * ridge(i) * ((w[i] ?? 0) - (anchor[i] ?? 0)) ** 2;
    for (let k = 0; k < kept.length; k++) {
      const x = xs[k] ?? [];
      let z = 0;
      for (let i = 0; i < size; i++) z += (w[i] ?? 0) * (x[i] ?? 0);
      total += (weight[k] ?? 0) * (softplus(z) - (y[k] ?? 0) * z);
    }
    return total;
  };

  // Start from the weights learned key by key, unless they can't be right.
  let w = soundWeights(model.slip.w) ? [...model.slip.w] : [...anchor];
  let current = loss(w);
  for (let step = 1; step <= options.steps; step++) {
    const grad = w.map((wi, i) => ridge(i) * (wi - (anchor[i] ?? 0)));
    const hess = Array.from({ length: size }, (_, i) =>
      Array.from({ length: size }, (_, j) => (i === j ? ridge(i) : 0)),
    );
    for (let k = 0; k < kept.length; k++) {
      const x = xs[k] ?? [];
      let z = 0;
      for (let i = 0; i < size; i++) z += (w[i] ?? 0) * (x[i] ?? 0);
      const p = sigmoid(z);
      const c = weight[k] ?? 0;
      const err = c * (p - (y[k] ?? 0));
      const curve = c * p * (1 - p);
      for (let i = 0; i < size; i++) {
        if (!(x[i] ?? 0)) continue;
        grad[i] = (grad[i] ?? 0) + err;
        const row = hess[i] ?? [];
        for (let j = 0; j < size; j++) if (x[j]) row[j] = (row[j] ?? 0) + curve;
      }
    }
    const move = solve(hess, grad);
    const slope = move.reduce((sum, m, i) => sum + m * (grad[i] ?? 0), 0);
    // Already at the best weights: the Newton decrement is about nothing.
    if (slope < 1e-10 || Math.max(...move.map(Math.abs)) < 1e-7)
      return { w, steps: step - 1, converged: true };
    // Halve the step until the loss falls by enough (Armijo's rule).
    let stepSize = 1;
    let next = w;
    let nextLoss = current;
    while (stepSize > 1e-6) {
      next = w.map((wi, i) => wi - stepSize * (move[i] ?? 0));
      nextLoss = loss(next);
      if (Number.isFinite(nextLoss) && nextLoss <= current - 1e-4 * stepSize * slope) break;
      stepSize /= 2;
    }
    if (stepSize <= 1e-6) return { w, steps: step, converged: false };
    const moved = Math.max(...move.map((m) => Math.abs(stepSize * m)));
    w = next;
    current = nextLoss;
    if (moved < 1e-7) return { w, steps: step, converged: true };
  }
  return { w, steps: options.steps, converged: false };
}

/**
 * Fits both regressions on the recent keys, weighted by age, with a ridge
 * pull toward the prior the model started from (or toward no effect).
 * Too few keys, and the model is returned as it was. A slip fit that
 * doesn't settle, or any fit whose weights can't be right, is thrown away
 * for the weights learned key by key.
 */
export function refitModel(
  model: TypistModel,
  recent: Recent,
  options: FitOptions = REFIT,
): TypistModel {
  const size = model.slip.w.length;
  const kept = recent.keys;
  // A model that learned elsewhere first (another device, a cleared
  // browser) is left alone until this device has a full window of its own,
  // so a few local runs can't overwrite months of learning.
  const newest = kept[kept.length - 1]?.run ?? 0;
  const ownWindow = recent.from === 0 || newest >= REFIT.runs;
  if (kept.length < 200 || !ownWindow || size > 30) return model;
  const { xs, weight } = design(recent, size, options.halfLife);
  const anchorTime = model.anchor?.time ?? new Array<number>(size).fill(0);
  const ridge = (i: number) => (i === 0 ? 1e-6 : options.ridge);

  // A fit that didn't settle keeps the slip weights learned key by key.
  const fit = fitSlips(model, recent, options);
  const w = fit.converged ? fit.w : [...model.slip.w];

  // Times: weighted ridge regression on log time, solved exactly.
  const timed = kept.flatMap((key, k) => (key.gapMs === null ? [] : [k]));
  let t = [...model.time.w];
  if (timed.length >= 100) {
    const lhs = Array.from({ length: size }, (_, i) =>
      Array.from({ length: size }, (_, j) => (i === j ? ridge(i) : 0)),
    );
    const rhs = anchorTime.map((a, i) => (i === 0 ? 0 : options.ridge * a));
    for (const k of timed) {
      const x = xs[k] ?? [];
      const c = weight[k] ?? 0;
      const y = Math.log(kept[k]?.gapMs ?? 1);
      for (let i = 0; i < size; i++) {
        if (!(x[i] ?? 0)) continue;
        rhs[i] = (rhs[i] ?? 0) + c * y;
        const row = lhs[i] ?? [];
        for (let j = 0; j < size; j++) if (x[j]) row[j] = (row[j] ?? 0) + c;
      }
    }
    t = solve(lhs, rhs);
  }
  return {
    ...model,
    slip: soundWeights(w) ? { ...model.slip, w } : model.slip,
    time: soundWeights(t) ? { ...model.time, w: t } : model.time,
  };
}
