import { keystrokes, type TypistModel, trainModel } from "./model.js";
import type { SessionState } from "./session.js";

/**
 * A second pass after every run. Learning one key at a time with a falling
 * rate is cheap but slow: after 20 runs it still shows habits at a fraction
 * of their size, and a habit the typist has fixed keeps showing for many
 * runs (docs/experiment.md, section 6). So after each run the app also fits
 * the same two regressions exactly on the typist's recent keys, newer runs
 * counting more, and keeps those weights.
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
  /** Newton steps for the logistic fit; it settles in a handful. */
  steps: 8,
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
 * started here, more when it came from another device.
 */
export interface Recent {
  readonly from: number;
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
  return { from: recent.from, keys };
}

/** Nothing kept yet, for a model that has learned `from` keys elsewhere. */
export const startRecent = (model: TypistModel): Recent => ({ from: model.slip.n, keys: [] });

/**
 * What the app does after a finished run: learn its keys one at a time,
 * keep them, then refit on the recent keys. Returns both, so the caller
 * can store the keys on the device and the model with the account.
 */
export function learnRun(
  model: TypistModel,
  recent: Recent,
  session: SessionState,
): { model: TypistModel; recent: Recent } {
  const next = keepRecent(recent, session);
  return { model: refitModel(trainModel(model, session), next), recent: next };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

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

/**
 * Fits both regressions on the recent keys, weighted by age, with a ridge
 * pull toward the prior the model started from (or toward no effect).
 * Too few keys, and the model is returned as it was.
 */
export function refitModel(
  model: TypistModel,
  recent: Recent,
  options: { halfLife: number; ridge: number; steps: number } = REFIT,
): TypistModel {
  const size = model.slip.w.length;
  const kept = recent.keys;
  // A model that learned elsewhere first (another device, a cleared
  // browser) is left alone until this device has a full window of its own,
  // so a few local runs can't overwrite months of learning.
  const newest = kept[kept.length - 1]?.run ?? 0;
  const ownWindow = recent.from === 0 || newest >= REFIT.runs;
  if (kept.length < 200 || !ownWindow || size > 30) return model;
  const weight = kept.map((key) => 0.5 ** ((newest - key.run) / options.halfLife));
  const xs = kept.map((key) =>
    Array.from({ length: size }, (_, i) => (i === 0 ? 1 : (key.bits >> i) & 1)),
  );
  const anchorSlip = model.anchor?.slip ?? new Array<number>(size).fill(0);
  const anchorTime = model.anchor?.time ?? new Array<number>(size).fill(0);
  const ridge = (i: number) => (i === 0 ? 1e-6 : options.ridge);

  // Slips: weighted logistic regression by Newton's method, from the current weights.
  let w = [...model.slip.w];
  for (let step = 0; step < options.steps; step++) {
    const grad = w.map((wi, i) => (i === 0 ? 0 : options.ridge * (wi - (anchorSlip[i] ?? 0))));
    const hess = Array.from({ length: size }, (_, i) =>
      Array.from({ length: size }, (_, j) => (i === j ? ridge(i) : 0)),
    );
    for (let k = 0; k < kept.length; k++) {
      const x = xs[k] ?? [];
      let z = 0;
      for (let i = 0; i < size; i++) z += (w[i] ?? 0) * (x[i] ?? 0);
      const p = sigmoid(z);
      const c = weight[k] ?? 0;
      const err = c * (p - (kept[k]?.slipped ? 1 : 0));
      const curve = c * Math.max(1e-6, p * (1 - p));
      for (let i = 0; i < size; i++) {
        if (!(x[i] ?? 0)) continue;
        grad[i] = (grad[i] ?? 0) + err;
        const row = hess[i] ?? [];
        for (let j = 0; j < size; j++) if (x[j]) row[j] = (row[j] ?? 0) + curve;
      }
    }
    const move = solve(hess, grad);
    w = w.map((wi, i) => wi - (move[i] ?? 0));
  }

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
    slip: { ...model.slip, w },
    time: { ...model.time, w: t },
  };
}
