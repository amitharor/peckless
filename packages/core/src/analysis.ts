import { fingerFor, keyPosition } from "./layout.js";
import { estimate, type SkillProfile } from "./skills.js";
import { wpmFromMs } from "./speed.js";
import type { Timeline } from "./timeline.js";

/**
 * Deeper reads of a typist's data. Each answers a question that leads to a
 * different kind of practice: which finger, how long you hold pace, and how
 * fast you are still improving.
 */

export const FINGER_ORDER = [
  "left pinky",
  "left ring finger",
  "left middle finger",
  "left index finger",
  "right index finger",
  "right middle finger",
  "right ring finger",
  "right pinky",
] as const;

export interface Group {
  readonly name: string;
  readonly attempts: number;
  readonly errorRate: number | null;
  readonly wpm: number | null;
}

function pool(name: string, stats: ReadonlyArray<ReturnType<typeof estimate>>): Group {
  const attempts = stats.reduce((sum, stat) => sum + stat.attempts, 0);
  const errors = stats.reduce((sum, stat) => sum + stat.errors, 0);
  const timed = stats.filter((stat) => stat.cleanMs !== null);
  const weight = timed.reduce((sum, stat) => sum + stat.attempts, 0);
  const ms = weight
    ? timed.reduce((sum, stat) => sum + (stat.cleanMs ?? 0) * stat.attempts, 0) / weight
    : null;
  return {
    name,
    attempts,
    errorRate: attempts >= 1 ? errors / attempts : null,
    wpm: ms === null ? null : wpmFromMs(ms),
  };
}

/** Speed and accuracy per finger, per hand and per row, from letter keys. */
export function handsBreakdown(profile: SkillProfile, nowMs: number) {
  const letters = Object.entries(profile.keys)
    .filter(([key]) => /^[a-z;,./]$/.test(key))
    .map(([key, stat]) => ({ key, stat: estimate(stat, nowMs) }));
  const by = (test: (key: string) => boolean) =>
    letters.filter((item) => test(item.key)).map((item) => item.stat);
  const fingers = FINGER_ORDER.map((finger) =>
    pool(
      finger,
      by((key) => fingerFor(key) === finger),
    ),
  );
  const hands = (["left", "right"] as const).map((side) =>
    pool(
      side,
      by((key) => (fingerFor(key) ?? "").startsWith(side)),
    ),
  );
  const rows = (["top", "home", "bottom"] as const).map((name, row) =>
    pool(
      name,
      by((key) => keyPosition(key)?.row === row),
    ),
  );
  return { fingers, hands, rows };
}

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
  if (usable.length < 5) return null;
  const changes = usable.map(([, middle, last]) => (last - middle) / middle);
  const sorted = [...changes].sort((a, b) => a - b);
  return { runs: usable.length, change: sorted[Math.floor(sorted.length / 2)] ?? 0 };
}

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
