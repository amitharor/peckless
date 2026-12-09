import type { Typed } from "./types.js";

export const RANGES = [
  { id: "day", label: "day", days: 1 },
  { id: "week", label: "week", days: 7 },
  { id: "month", label: "month", days: 30 },
  { id: "quarter", label: "3 months", days: 91 },
  { id: "year", label: "year", days: 365 },
  { id: "all", label: "all time", days: null },
] as const;

export type RangeId = (typeof RANGES)[number]["id"];

export const LENGTHS = [15, 30, 60, 120] as const;

/** Runs saved before lengths existed were all 30 seconds. */
export const lengthOf = (item: Typed) => Math.round((item.s.durationMs ?? 30_000) / 1000);

/** A Flow run that can be compared with others: not interrupted, and scored. */
export const isFlow = (item: Typed) =>
  item.run.mode === "flow" && item.s.comparable !== false && (item.s.wpm ?? 0) > 0;

export function inRange(typed: ReadonlyArray<Typed>, range: RangeId, now: number): Typed[] {
  const days = RANGES.find((option) => option.id === range)?.days ?? null;
  if (days === null) return [...typed];
  const since = now - days * 86_400_000;
  return typed.filter((item) => item.at >= since);
}

/** The length with the most Flow runs, so the page opens on the one you use. */
export function usualLength(typed: ReadonlyArray<Typed>): number {
  const counts = new Map<number, number>();
  for (const item of typed) {
    if (isFlow(item)) counts.set(lengthOf(item), (counts.get(lengthOf(item)) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 30;
}

const mean = (values: ReadonlyArray<number>) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

/** A rolling mean of the last `size` values at each point, once there are that many. */
export function rolling(values: ReadonlyArray<number>, size: number): (number | null)[] {
  let sum = 0;
  return values.map((value, index) => {
    sum += value;
    if (index >= size) sum -= values[index - size] ?? 0;
    return index >= size - 1 ? sum / size : null;
  });
}

export interface MetricRow {
  readonly label: string;
  readonly best: number | null;
  readonly average: number | null;
  readonly recent: number | null;
  readonly format: (value: number) => string;
}

/** Best, average and last 10 for each number a run is judged by. */
export function metricRows(flow: ReadonlyArray<Typed>): MetricRow[] {
  const pick = (read: (item: Typed) => number | null | undefined) =>
    flow.map(read).filter((value): value is number => typeof value === "number");
  const row = (label: string, values: number[], format: (value: number) => string): MetricRow => ({
    label,
    best: values.length ? Math.max(...values) : null,
    average: mean(values),
    recent: mean(values.slice(-10)),
    format,
  });
  const whole = (value: number) => String(Math.round(value));
  const share = (value: number) => `${(value * 100).toFixed(1)}%`;
  const score = (value: number) => `${Math.round(value)}%`;
  return [
    row(
      "wpm",
      pick((item) => item.s.wpm),
      whole,
    ),
    row(
      "raw",
      pick((item) => item.s.rawWpm),
      whole,
    ),
    row(
      "first try",
      pick((item) => item.s.firstAttemptAccuracy),
      share,
    ),
    row(
      "consistency",
      pick((item) => item.s.consistency),
      score,
    ),
  ];
}

export function clock(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
}

/**
 * The first run where your average of 10 reached each new ten: 40, 50, 60.
 * The average, not a single run, so one lucky run doesn't plant a flag.
 */
export function milestones(ten: ReadonlyArray<number | null>) {
  const flags: { index: number; wpm: number }[] = [];
  let next: number | null = null;
  ten.forEach((value, index) => {
    if (value === null) return;
    if (next === null) {
      next = (Math.floor(value / 10) + 1) * 10;
      return;
    }
    while (value >= next) {
      flags.push({ index, wpm: next });
      next += 10;
    }
  });
  return flags;
}
