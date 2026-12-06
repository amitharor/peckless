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
};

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
  };
}

type LearnMetadata = Pick<
  LearnState,
  "placed" | "checked" | "stars" | "days" | "badges" | "results" | "gameBest"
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
