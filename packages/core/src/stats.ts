/**
 * Small, honest statistics for one typist's runs. Every function here says
 * how sure it is: medians come with bootstrap intervals, differences with
 * Welch intervals, fits with their correlation. Small samples use Student's
 * t, not the normal curve, so a handful of runs needs a bigger effect. The
 * Stats page shows a finding only when its interval clears zero.
 */

export function quantile(values: ReadonlyArray<number>, q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return (sorted[low] ?? 0) + ((sorted[high] ?? 0) - (sorted[low] ?? 0)) * (at - low);
}

export const median = (values: ReadonlyArray<number>) => quantile(values, 0.5);

export function mean(values: ReadonlyArray<number>): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function variance(values: ReadonlyArray<number>): number {
  const m = mean(values) ?? 0;
  return values.length > 1
    ? values.reduce((sum, value) => sum + (value - m) ** 2, 0) / (values.length - 1)
    : 0;
}

/**
 * The two sided 95% critical value of Student's t for `df` degrees of
 * freedom. Small samples need a wider interval than the normal 1.96: with
 * four runs it is 2.78, so three lucky evenings can't pass for a pattern.
 * Exact to two decimals from a table, then Cornish and Fisher's expansion.
 */
const T95 = [
  12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18, 2.16, 2.14, 2.13, 2.12,
  2.11, 2.1, 2.09, 2.09, 2.08, 2.07, 2.07, 2.06, 2.06, 2.06, 2.05, 2.05, 2.05, 2.04,
];
export function tCritical95(df: number): number {
  if (!(df >= 1)) return Number.POSITIVE_INFINITY;
  if (df <= 30) {
    // Interpolated for the fractional df a Welch interval gives.
    const low = Math.floor(df);
    const a = T95[low - 1] ?? 1.96;
    const b = T95[Math.min(29, low)] ?? a;
    return a + (b - a) * (df - low);
  }
  const z = 1.959964;
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2);
}

/** A seeded generator, so the same runs always give the same interval. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** The median with a 90% bootstrap interval. Needs at least 5 values. */
export function medianInterval(values: ReadonlyArray<number>, rounds = 600) {
  if (values.length < 5) return null;
  const random = seeded(values.length * 7919);
  const medians: number[] = [];
  for (let round = 0; round < rounds; round++) {
    const sample = values.map(() => values[Math.floor(random() * values.length)] ?? 0);
    medians.push(median(sample) ?? 0);
  }
  return {
    median: median(values) ?? 0,
    low: quantile(medians, 0.05) ?? 0,
    high: quantile(medians, 0.95) ?? 0,
  };
}

/**
 * The difference between two groups' means with a 95% Welch interval: the
 * groups may differ in size and spread, so each keeps its own variance and
 * the degrees of freedom come from Welch and Satterthwaite's formula.
 * `clear` is true when the interval does not include zero.
 */
export function difference(a: ReadonlyArray<number>, b: ReadonlyArray<number>) {
  if (a.length < 3 || b.length < 3) return null;
  const diff = (mean(a) ?? 0) - (mean(b) ?? 0);
  const va = variance(a) / a.length;
  const vb = variance(b) / b.length;
  const error = Math.sqrt(va + vb);
  const df =
    va + vb > 0 ? (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1)) : 1;
  const margin = tCritical95(df) * error;
  const low = diff - margin;
  const high = diff + margin;
  return { diff, low, high, clear: low > 0 || high < 0 };
}

/** Least squares line and Pearson correlation. */
export function linearFit(xs: ReadonlyArray<number>, ys: ReadonlyArray<number>) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = mean(xs.slice(0, n)) ?? 0;
  const my = mean(ys.slice(0, n)) ?? 0;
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
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r: syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy), n };
}

/** Counts of values in equal bins from `from` to `to`; the last bin takes the rest. */
export function histogram(values: ReadonlyArray<number>, from: number, to: number, bins: number) {
  const counts = new Array<number>(bins).fill(0);
  const width = (to - from) / bins;
  for (const value of values) {
    const index = Math.min(bins - 1, Math.max(0, Math.floor((value - from) / width)));
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts;
}

/** Local calendar day, as YYYY-MM-DD. */
export function dayOf(at: number | string): string {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Days practised, and the current and longest runs of consecutive days. */
export function streaks(times: ReadonlyArray<number | string>, now: number) {
  const days = [...new Set(times.map(dayOf))].sort();
  let longest = 0;
  let run = 0;
  let previous: number | null = null;
  for (const day of days) {
    const at = new Date(`${day}T12:00:00`).getTime();
    run = previous !== null && Math.round((at - previous) / 86_400_000) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = at;
  }
  const today = dayOf(now);
  const yesterday = dayOf(now - 86_400_000);
  const last = days.at(-1);
  const current = last === today || last === yesterday ? run : 0;
  return { days: days.length, current, longest };
}

export interface TimedRun {
  readonly at: number;
  readonly wpm: number;
}

/**
 * Warm up: speed by a run's place in the day's practice (1st, 2nd, ...),
 * as the change from that day's first run, so slow and fast days compare.
 */
export function warmUp(runs: ReadonlyArray<TimedRun>, places = 5) {
  const byDay = new Map<string, TimedRun[]>();
  for (const run of [...runs].sort((a, b) => a.at - b.at)) {
    const day = dayOf(run.at);
    byDay.set(day, [...(byDay.get(day) ?? []), run]);
  }
  const changes: number[][] = Array.from({ length: places }, () => []);
  for (const day of byDay.values()) {
    const first = day[0]?.wpm;
    if (first === undefined || day.length < 2) continue;
    day.slice(0, places).forEach((run, index) => {
      changes[index]?.push(run.wpm - first);
    });
  }
  return changes.map((values, index) => ({
    place: index + 1,
    change: mean(values),
    runs: values.length,
    /** True when this place's change from the first run is more than noise. */
    clear: index > 0 && meanIsClear(values),
  }));
}

export const DAY_PARTS = [
  { id: "night", label: "Night", from: 0, to: 6 },
  { id: "morning", label: "Morning", from: 6, to: 12 },
  { id: "afternoon", label: "Afternoon", from: 12, to: 18 },
  { id: "evening", label: "Evening", from: 18, to: 24 },
] as const;

/**
 * Speed by time of day, and whether the best part of the day is really
 * faster than the rest or just noise.
 */
export function timeOfDay(runs: ReadonlyArray<TimedRun>) {
  const parts = DAY_PARTS.map((part) => {
    const values = runs
      .filter((run) => {
        const hour = new Date(run.at).getHours();
        return hour >= part.from && hour < part.to;
      })
      .map((run) => run.wpm);
    return { ...part, wpm: mean(values), runs: values.length };
  });
  const usable = parts.filter((part) => part.runs >= 3);
  const best = [...usable].sort((a, b) => (b.wpm ?? 0) - (a.wpm ?? 0))[0];
  const verdict = best
    ? difference(
        runs
          .filter((run) => {
            const hour = new Date(run.at).getHours();
            return hour >= best.from && hour < best.to;
          })
          .map((run) => run.wpm),
        runs
          .filter((run) => {
            const hour = new Date(run.at).getHours();
            return hour < best.from || hour >= best.to;
          })
          .map((run) => run.wpm),
      )
    : null;
  return { parts, best: best ?? null, verdict };
}

/**
 * Whether a correlation from n points is more than noise: its t statistic,
 * r times the square root of (n minus 2) over (1 minus r squared), passes
 * the two sided 95% critical value for n minus 2 degrees of freedom.
 */
export function correlationIsClear(r: number, n: number): boolean {
  if (n < 8 || Math.abs(r) >= 1) return n >= 8 && Math.abs(r) >= 1;
  return Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r)) > tCritical95(n - 2);
}

/** Whether a mean of values clearly differs from zero: a one sample t test at 95%. */
export function meanIsClear(values: ReadonlyArray<number>): boolean {
  if (values.length < 5) return false;
  const m = mean(values) ?? 0;
  const error = Math.sqrt(variance(values) / values.length);
  return error > 0 && Math.abs(m) > tCritical95(values.length - 1) * error;
}
