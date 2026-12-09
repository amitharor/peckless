import { emptyTouch, START_KEYS, type TouchState } from "@peckless/core";
import { awardLearnCounters, type Counted, type LearnReward } from "../account/learnCounters.js";
import { learnWriter } from "../account/learnWriter.js";
import { read, write } from "../account/vault.js";

/**
 * What Learn keeps besides the skill profile: the stars earned per lesson,
 * the days practiced, the badges, and which keys the placement check let the
 * typist skip.
 */
export interface LearnState {
  readonly placed: ReadonlyArray<string>;
  /** Whether the placement check has been taken. */
  readonly checked: boolean;
  /** Best stars per lesson index. */
  readonly stars: Readonly<Record<string, number>>;
  /** Local dates (YYYY-MM-DD) on which a lesson was finished. */
  readonly days: ReadonlyArray<string>;
  readonly badges: ReadonlyArray<string>;
  /** Experience earned in lessons. */
  readonly xp: number;
  /** Lesson typing time on the most recent day practiced. */
  readonly daily: { readonly date: string; readonly ms: number };
  /** Lifetime lesson typing: time, keys attempted and first try misses. */
  readonly totals: { readonly ms: number; readonly keys: number; readonly errors: number };
  /** Speed and accuracy of each finished lesson, by lesson index. */
  readonly results: Readonly<Record<string, { wpm: number; accuracy: number }>>;
  /** Best score in the arcade game. */
  readonly gameBest: number;
  /** The touch typing course: keys in play and how each is going. See docs/learn.md. */
  readonly touch: TouchState;
  /** Whether the hand position screen has been seen. */
  readonly handsShown: boolean;
}

const START: LearnState = {
  placed: [],
  checked: false,
  stars: {},
  days: [],
  badges: [],
  xp: 0,
  daily: { date: "", ms: 0 },
  totals: { ms: 0, keys: 0, errors: 0 },
  results: {},
  gameBest: 0,
  touch: emptyTouch(),
  handsShown: false,
};

/** A stored course, checked enough that a bad copy starts over instead of breaking. */
function readTouch(value: unknown): TouchState {
  const touch = value as Partial<TouchState> | null | undefined;
  if (touch?.version !== 1 || !Array.isArray(touch.keys)) return emptyTouch();
  const keys = touch.keys.filter((key) => typeof key === "string" && key.length === 1);
  return {
    version: 1,
    keys: keys.length >= START_KEYS.length ? keys : [...START_KEYS],
    stats: touch.stats && typeof touch.stats === "object" ? touch.stats : {},
    pairs: touch.pairs && typeof touch.pairs === "object" ? touch.pairs : {},
    lessons: Number(touch.lessons) || 0,
    focus:
      touch.focus && typeof touch.focus.key === "string"
        ? {
            key: touch.focus.key,
            lessons: Number(touch.focus.lessons) || 0,
            best: Number(touch.focus.best) || 0,
            since: Number(touch.focus.since) || 0,
          }
        : null,
    behind: Array.isArray(touch.behind)
      ? touch.behind.filter((key) => typeof key === "string")
      : [],
    days: touch.days && typeof touch.days === "object" ? touch.days : {},
  };
}

export function loadLearn(): LearnState {
  const stored = read<Partial<LearnState>>("learn");
  if (!stored) return START;
  return {
    placed: Array.isArray(stored.placed) ? stored.placed.map(String) : [],
    checked: stored.checked === true,
    stars: stored.stars && typeof stored.stars === "object" ? stored.stars : {},
    days: Array.isArray(stored.days) ? stored.days.map(String) : [],
    badges: Array.isArray(stored.badges) ? stored.badges.map(String) : [],
    xp: Math.max(0, Number(stored.xp) || 0),
    daily:
      stored.daily && typeof stored.daily.date === "string"
        ? { date: stored.daily.date, ms: Number(stored.daily.ms) || 0 }
        : START.daily,
    totals: {
      ms: Number(stored.totals?.ms) || 0,
      keys: Number(stored.totals?.keys) || 0,
      errors: Number(stored.totals?.errors) || 0,
    },
    results: stored.results && typeof stored.results === "object" ? stored.results : {},
    gameBest: Number(stored.gameBest) || 0,
    touch: readTouch(stored.touch),
    handsShown: stored.handsShown === true,
  };
}

type LearnMetadata = Pick<
  LearnState,
  | "placed"
  | "checked"
  | "stars"
  | "days"
  | "badges"
  | "results"
  | "gameBest"
  | "touch"
  | "handsShown"
>;

/** Apply a single practice action to the vault, not to a React snapshot. */
export function updateLearn(
  update: (current: LearnState) => Partial<LearnMetadata>,
  reward?: LearnReward,
): LearnState {
  const current = loadLearn();
  const stored = read<Counted>("learn");
  const counters = {
    xp: current.xp,
    daily: current.daily,
    totals: current.totals,
    ...(stored?.learnCountersV1 ? { learnCountersV1: stored.learnCountersV1 } : {}),
  };
  const progress = update(current);
  write("learn", {
    ...current,
    ...progress,
    ...(reward ? awardLearnCounters(counters, learnWriter(), reward) : counters),
  });
  return loadLearn();
}

/** Today as a local calendar date. */
export function today(): string {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
