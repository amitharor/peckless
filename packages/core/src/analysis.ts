import { medianInterval } from "./stats.js";
import type { Timeline } from "./timeline.js";

/**
 * Deeper reads of a typist's data. Each answers a question that leads to a
 * different kind of practice: how long you hold pace, and how fast you are
 * still improving.
 */

/** Speed in each third of one run, from its timeline. */
export function thirdsOf(timeline: Timeline): [number, number, number] | null {
  const { points, durationMs } = timeline;
  if (points.length < 6 || durationMs <= 0) return null;
  const mean = (from: number, to: number) => {
    const inside = points.filter((point) => point.atMs > from && point.atMs <= to);
    return inside.length ? inside.reduce((sum, point) => sum + point.wpm, 0) / inside.length : 0;
  };
  const third = durationMs / 3;
  return [mean(0, third), mean(third, 2 * third), mean(2 * third, durationMs)];
}

/**
 * How much pace holds from the middle of a run to its end, over many runs.
 * The first third is left out: it includes the start, which is slow for
 * everyone. Negative means you fade.
 */
export function stamina(thirds: ReadonlyArray<readonly [number, number, number]>) {
  const usable = thirds.filter(([, middle]) => middle > 0);
  if (usable.length < MIN_STAMINA_RUNS) return null;
  const changes = usable.map(([, middle, last]) => (last - middle) / middle);
  const interval = medianInterval(changes);
  if (!interval) return null;
  // Only a change whose 90% interval leaves out zero is a real one.
  const clear = interval.low > 0 || interval.high < 0;
  return {
    runs: usable.length,
    change: interval.median,
    low: interval.low,
    high: interval.high,
    clear,
  };
}

export const MIN_STAMINA_RUNS = 10;

export interface LearningCurve {
  /** Speed grows as practice time to this power. */
  readonly exponent: number;
  /** How well the curve fits, from 0 to 1. */
  readonly fit: number;
  /** Speed the curve gives for the practice time so far. */
  readonly now: number;
  /** More practice minutes to reach `target`, or null if out of reach. */
  readonly minutesTo: number | null;
  readonly target: number;
  readonly runs: number;
}

/**
 * The power law of practice: speed grows as a power of practice time, fast
 * at first and slower later. Fitted by least squares on log speed against
 * log cumulative minutes, over comparable Flow runs in order. Give each run
 * as cumulative practice minutes when it ended, and its speed.
 */
export function learningCurve(
  runs: ReadonlyArray<{ readonly minutes: number; readonly wpm: number }>,
  target: number,
): LearningCurve | null {
  const usable = runs.filter((run) => run.minutes > 0 && run.wpm > 0);
  if (usable.length < 8) return null;
  const xs = usable.map((run) => Math.log(run.minutes));
  const ys = usable.map((run) => Math.log(run.wpm));
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let index = 0; index < n; index++) {
    const dx = (xs[index] ?? 0) - mx;
    const dy = (ys[index] ?? 0) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0) return null;
  const exponent = sxy / sxx;
  const intercept = my - exponent * mx;
  const fit = syy === 0 ? 0 : (sxy * sxy) / (sxx * syy);
  const lastMinutes = usable[usable.length - 1]?.minutes ?? 0;
  const now = Math.exp(intercept + exponent * Math.log(lastMinutes));
  let minutesTo: number | null = null;
  if (now >= target) minutesTo = 0;
  else if (exponent > 0.01) {
    const needed = Math.exp((Math.log(target) - intercept) / exponent);
    // Beyond 100 hours of practice the curve is a guess, not a forecast.
    minutesTo = needed - lastMinutes <= 6000 ? needed - lastMinutes : null;
  }
  return { exponent, fit, now, minutesTo, target, runs: n };
}

/** Shorter runs, like a Learn screen to find one key, aren't measured. */
export const MIN_RUN_MS = 2000;
export const MIN_RUN_KEYS = 5;

/** Whether a saved run is long enough to say anything about speed or accuracy. */
export function isMeasurable(summary: { elapsedMs?: number; positionsAttempted?: number }) {
  return (
    (summary.elapsedMs ?? 0) >= MIN_RUN_MS && (summary.positionsAttempted ?? 0) >= MIN_RUN_KEYS
  );
}
