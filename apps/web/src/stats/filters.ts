import { TOUCH_ORDER } from "@peckless/core";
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

/** A personal record, with when it happened. A span has an end too. */
export interface PersonalRecord {
  readonly id: "fastest" | "cleanest" | "steadiest" | "bestDay" | "streak";
  readonly at: number;
  readonly until?: number;
  readonly value: number;
  /** A second number that gives the record context, like the speed of the cleanest run. */
  readonly with?: number;
}

const localDay = (time: number) => {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const noon = (day: string) => new Date(`${day}T12:00:00`).getTime();
const middle = (values: ReadonlyArray<number>) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[half] ?? 0)
    : ((sorted[half - 1] ?? 0) + (sorted[half] ?? 0)) / 2;
};
/** A day's median speed only counts once the day has this many runs. */
export const BEST_DAY_RUNS = 3;

/**
 * Your records: speed, first try accuracy and steadiness from runs of one
 * length; the best day and the longest streak from every run. A tie goes
 * to the earlier run, since that's when the record was set.
 */
export function records(flow: ReadonlyArray<Typed>, all: ReadonlyArray<Typed>): PersonalRecord[] {
  const found: PersonalRecord[] = [];
  const best = <T>(items: ReadonlyArray<T>, score: (item: T) => number | null) => {
    let top: T | null = null;
    let topScore = Number.NEGATIVE_INFINITY;
    for (const item of items) {
      const value = score(item);
      if (value !== null && value > topScore) {
        top = item;
        topScore = value;
      }
    }
    return top;
  };

  const fastest = best(flow, (item) => item.s.wpm ?? null);
  if (fastest) found.push({ id: "fastest", at: fastest.at, value: fastest.s.wpm ?? 0 });

  // Cleanest: highest first try accuracy, the faster run breaking a tie.
  const cleanest = best(flow, (item) =>
    typeof item.s.firstAttemptAccuracy === "number"
      ? item.s.firstAttemptAccuracy * 1000 + (item.s.wpm ?? 0) / 1000
      : null,
  );
  if (cleanest)
    found.push({
      id: "cleanest",
      at: cleanest.at,
      value: cleanest.s.firstAttemptAccuracy ?? 0,
      with: cleanest.s.wpm ?? 0,
    });

  const steadiest = best(flow, (item) =>
    typeof item.s.consistency === "number" ? item.s.consistency : null,
  );
  if (steadiest)
    found.push({ id: "steadiest", at: steadiest.at, value: steadiest.s.consistency ?? 0 });

  const byDay = new Map<string, number[]>();
  for (const item of flow) {
    const day = localDay(item.at);
    byDay.set(day, [...(byDay.get(day) ?? []), item.s.wpm ?? 0]);
  }
  const days = [...byDay]
    .filter(([, speeds]) => speeds.length >= BEST_DAY_RUNS)
    .map(([day, speeds]) => ({ day, wpm: middle(speeds), runs: speeds.length }));
  const bestDay = best(days, (day) => day.wpm);
  if (bestDay)
    found.push({ id: "bestDay", at: noon(bestDay.day), value: bestDay.wpm, with: bestDay.runs });

  const practised = [...new Set(all.map((item) => localDay(item.at)))].sort();
  let start = 0;
  let longest: { from: string; to: string; length: number } | null = null;
  practised.forEach((day, index) => {
    const previous = practised[index - 1];
    if (previous === undefined || Math.round((noon(day) - noon(previous)) / 86_400_000) !== 1) {
      start = index;
    }
    const length = index - start + 1;
    if (!longest || length > longest.length) {
      longest = { from: practised[start] ?? day, to: day, length };
    }
  });
  const streak = longest as { from: string; to: string; length: number } | null;
  if (streak)
    found.push({
      id: "streak",
      at: noon(streak.from),
      until: noon(streak.to),
      value: streak.length,
    });

  return found;
}

/** Smoothed time into a key, as the speed it means. */
export const wpmOfMs = (ms: number) => 12_000 / ms;

/**
 * The lesson where each letter first appeared in Learn: the first saved
 * lesson that asked for it. Every lesson uses only the keys in play, so
 * this is when the key came into your lessons.
 */
export function arrivals(lessons: ReadonlyArray<Typed>) {
  const first = new Map<string, number>();
  lessons.forEach((lesson, index) => {
    for (const [key, outcome] of Object.entries(lesson.s.keys ?? {})) {
      if (!first.has(key) && outcome[0] > 0 && TOUCH_ORDER.includes(key)) {
        first.set(key, index);
      }
    }
  });
  return first;
}

/**
 * The records a new run broke: each one it beat, with the value it beat.
 * Nothing counts until there was a record to beat, so a first run sets
 * records without celebrating them; a tie keeps the earlier record.
 */
export function brokenRecords(history: ReadonlyArray<Typed>, latest: Typed) {
  const length = lengthOf(latest);
  const flowOf = (list: ReadonlyArray<Typed>) =>
    list.filter((item) => isFlow(item) && lengthOf(item) === length);
  const with_ = [...history, latest];
  const before = records(flowOf(history), history);
  return records(flowOf(with_), with_).flatMap((record) => {
    const was = before.find((old) => old.id === record.id);
    return was && record.value > was.value ? [{ record, was: was.value }] : [];
  });
}

/** A word needs this many times typed before it can be called a problem. */
export const WORD_MIN_SEEN = 3;

export interface ProblemWord {
  readonly word: string;
  readonly seen: number;
  readonly missed: number;
  /**
   * How much slower than the rest of the same runs, on its clean timed
   * tries: 0.3 is 30% slower. Null without two of them.
   */
  readonly slower: number | null;
  /** How far it costs you: share missed plus how much slower. */
  readonly cost: number;
}

/**
 * Words you slip on or slow down on, from Flow, Drill and Code runs that
 * kept their words (Learn's words are chosen for the keys being taught).
 * Each word's time is compared with the rest of the run it was typed in,
 * so a slow day doesn't make every word slow. A word counts as a problem
 * once seen three times and either missed on a fifth of them (at least
 * twice) or a quarter slower. Ordered by share missed plus how much slower.
 */
export function problemWords(typed: ReadonlyArray<Typed>, limit = 12) {
  // seen, missed, sum of (time / the run's usual time for that length), timed
  const totals = new Map<string, [number, number, number, number]>();
  let runs = 0;
  for (const item of typed) {
    const words = item.s.words;
    if (!words || item.run.mode === "learn") continue;
    runs++;
    let ms = 0;
    let letters = 0;
    for (const [word, [, , time, timed]] of Object.entries(words)) {
      ms += time;
      letters += timed * word.length;
    }
    const usual = letters > 0 ? ms / letters : null;
    for (const [word, [seen, missed, time, timed]] of Object.entries(words)) {
      const entry = totals.get(word) ?? [0, 0, 0, 0];
      entry[0] += seen;
      entry[1] += missed;
      if (usual && timed > 0) {
        entry[2] += time / (usual * word.length);
        entry[3] += timed;
      }
      totals.set(word, entry);
    }
  }
  const list: ProblemWord[] = [];
  for (const [word, [seen, missed, ratio, timed]] of totals) {
    if (seen < WORD_MIN_SEEN) continue;
    const share = missed / seen;
    const slower = timed >= 2 ? ratio / timed - 1 : null;
    const slips = share >= 0.2 && missed >= 2;
    if (!slips && (slower ?? 0) < 0.25) continue;
    list.push({ word, seen, missed, slower, cost: share + Math.max(0, slower ?? 0) });
  }
  list.sort((a, b) => b.cost - a.cost || b.seen - a.seen);
  return { words: list.slice(0, limit), runs, counted: totals.size };
}

const WEEK_MS = 7 * 86_400_000;

/**
 * The last seven days against the seven before: practice time, runs, days
 * practised, median Flow speed at one length (once a week has three runs),
 * Learn lessons, and the records set this week.
 */
export function weekRecap(typed: ReadonlyArray<Typed>, now: number, length: number) {
  const since = now - WEEK_MS;
  const before = since - WEEK_MS;
  const week = typed.filter((item) => item.at > since && item.at <= now);
  const last = typed.filter((item) => item.at > before && item.at <= since);
  const minutes = (list: ReadonlyArray<Typed>) =>
    list.reduce((sum, item) => sum + (item.s.elapsedMs ?? 0), 0) / 60_000;
  const speed = (list: ReadonlyArray<Typed>) => {
    const speeds = list
      .filter((item) => isFlow(item) && lengthOf(item) === length)
      .map((item) => item.s.wpm ?? 0)
      .sort((a, b) => a - b);
    if (speeds.length < 3) return null;
    const half = Math.floor(speeds.length / 2);
    return speeds.length % 2
      ? (speeds[half] ?? 0)
      : ((speeds[half - 1] ?? 0) + (speeds[half] ?? 0)) / 2;
  };
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = localDay(now - (6 - index) * 86_400_000);
    return {
      day,
      minutes: minutes(week.filter((item) => localDay(item.at) === day)),
    };
  });
  const upTo = typed.filter((item) => item.at <= now);
  const set = records(
    upTo.filter((item) => isFlow(item) && lengthOf(item) === length),
    upTo,
  ).filter((record) => (record.until ?? record.at) > since);
  return {
    from: noon(days[0]?.day ?? localDay(since)),
    to: noon(days[6]?.day ?? localDay(now)),
    minutes: minutes(week),
    lastMinutes: minutes(last),
    runs: week.length,
    lastRuns: last.length,
    days,
    practised: days.filter((day) => day.minutes > 0).length,
    wpm: speed(week),
    lastWpm: speed(last),
    lessons: week.filter((item) => item.run.mode === "learn").length,
    records: set,
  };
}

/** How a record reads, the same on Stats and on the result. */
export function recordWords(record: PersonalRecord, length: number) {
  switch (record.id) {
    case "fastest":
      return {
        name: `Fastest ${length} s run`,
        value: `${Math.round(record.value)} wpm`,
        detail: null,
      };
    case "cleanest":
      return {
        name: "Cleanest run",
        value: `${`${Math.round(record.value * 1000) / 10}%`} first try`,
        detail: `at ${Math.round(record.with ?? 0)} wpm`,
      };
    case "steadiest":
      return {
        name: "Steadiest run",
        value: `${Math.round(record.value)}% consistency`,
        detail: null,
      };
    case "bestDay":
      return {
        name: "Best day",
        value: `${Math.round(record.value)} wpm median`,
        detail: `over ${record.with} runs`,
      };
    case "streak":
      return {
        name: "Longest streak",
        value: `${record.value} ${record.value === 1 ? "day" : "days"}`,
        detail: null,
      };
  }
}
