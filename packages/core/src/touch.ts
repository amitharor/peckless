type RandomSource = () => number;

import type { SessionState } from "./session.js";

/**
 * Learn: touch typing taught one key at a time. See docs/learn.md.
 *
 * The alphabet starts on the home row and grows by one key when every key
 * in play is fast and clean. Each lesson is real words from the keys in
 * play, every word holding the focus key, which is the newest or weakest
 * one. Learn keeps its own record of every key, so typing done by looking,
 * in Flow, never counts as touch typing here.
 *
 * A key's accuracy is judged by the lower end of a Wilson interval, not the
 * raw share: 10 clean tries out of 10 is not yet proof, and the Wilson
 * bound, unlike the textbook normal interval, stays sensible at 100%.
 */

/** Home row anchors and `e`, one reach up from `d`. 59 real words from the start. */
export const START_KEYS = "asdfjkle";
/**
 * The rest of the letters by use, weighted by how easy the reach is from
 * the home row. Worked out from SCOWL word frequencies; see docs/learn.md.
 */
export const NEXT_KEYS = "irntocugmphyvbwxqz";
export const TOUCH_ORDER = START_KEYS + NEXT_KEYS;

/** First try accuracy a key must reach to count as learned. */
export const LEARNED_ACCURACY = 0.96;
/** Tries a key needs before it can be called learned at all. */
export const LEARNED_TRIES = 25;
/**
 * A focus key is stuck after this many lessons in a row without getting
 * closer to learned; then the next key comes in anyway.
 */
export const STUCK_LESSONS = 10;
/** And it must have had at least this many lessons as the focus. */
const MIN_FOCUS_LESSONS = 15;
/** Default speed every key is trained toward while learning. */
export const LEARN_WPM = 35;
/** Gaps longer than this are counted as this long: a pause, not a slow key. */
const GAP_CAP_MS = 2000;
/** How much one lesson moves a key's smoothed speed and accuracy. */
const SPEED_ALPHA = 0.2;
const ACCURACY_ALPHA = 0.15;
/** Each lesson's tries count a bit less than the one before, for accuracy. */
const TRY_DECAY = 0.9;

export interface TouchKey {
  /** Smoothed time into the key on clean first tries, ms. */
  readonly ms: number | null;
  /** Smoothed first try accuracy, or null before any tries. */
  readonly accuracy: number | null;
  /** Every first try ever made on this key. */
  readonly tries: number;
  /** Tries with recent ones counting most, for how sure the accuracy is. */
  readonly weight: number;
  /** When it was last practiced. */
  readonly lastAt: number;
}

export interface TouchState {
  readonly version: 1;
  /** Keys in play, in the order they arrived. */
  readonly keys: ReadonlyArray<string>;
  readonly stats: Readonly<Record<string, TouchKey>>;
  /** Letter pairs inside words, the same way. */
  readonly pairs: Readonly<Record<string, TouchKey>>;
  readonly lessons: number;
  /**
   * The key being worked on: for how many lessons in a row, its best
   * progress so far, and how many lessons since it last beat that.
   */
  readonly focus: {
    readonly key: string;
    readonly lessons: number;
    readonly best: number;
    readonly since: number;
  } | null;
  /** Keys let through while still weak, kept in review until learned. */
  readonly behind: ReadonlyArray<string>;
  /** Typing time per local day, YYYY-MM-DD. */
  readonly days: Readonly<Record<string, number>>;
}

export function emptyTouch(): TouchState {
  return {
    version: 1,
    keys: [...START_KEYS],
    stats: {},
    pairs: {},
    lessons: 0,
    focus: null,
    behind: [],
    days: {},
  };
}

export const msForWpm = (wpm: number) => 60_000 / (wpm * 5);

export interface KeyStanding {
  readonly key: string;
  readonly ms: number | null;
  readonly accuracy: number | null;
  readonly tries: number;
  /** Share of the way to learned: the lower of speed and accuracy, 0 to 1. */
  readonly progress: number;
  readonly learned: boolean;
}

/** The lower end of a one sigma Wilson interval for a share seen over `n` tries. */
function wilsonLow(share: number, n: number): number {
  if (n <= 0) return 0;
  const z = 1;
  const middle = share + (z * z) / (2 * n);
  const spread = z * Math.sqrt((share * (1 - share)) / n + (z * z) / (4 * n * n));
  return (middle - spread) / (1 + (z * z) / n);
}

/** How close one key is to learned, against the target speed. */
export function standing(key: string, stat: TouchKey | undefined, targetWpm: number): KeyStanding {
  if (!stat || stat.ms === null || stat.accuracy === null) {
    return { key, ms: null, accuracy: null, tries: stat?.tries ?? 0, progress: 0, learned: false };
  }
  const speed = Math.min(1, msForWpm(targetWpm) / stat.ms);
  // Accuracy is judged by how low it could plausibly be (a Wilson lower
  // bound on the recent tries), so two lucky lessons don't make a key
  // learned. It counts from 80%, where a key is barely known, to the bar.
  const sure = wilsonLow(stat.accuracy, stat.weight);
  const clean = Math.min(1, Math.max(0, (sure - 0.8) / (LEARNED_ACCURACY - 0.8)));
  const enough = Math.min(1, stat.tries / LEARNED_TRIES);
  const learned = speed >= 1 && clean >= 1 && stat.tries >= LEARNED_TRIES;
  return {
    key,
    ms: stat.ms,
    accuracy: stat.accuracy,
    tries: stat.tries,
    progress: learned ? 1 : Math.min(speed, clean, enough) * 0.999,
    learned,
  };
}

interface Tally {
  tries: number;
  misses: number;
  times: number[];
}

/** First tries and clean times per key and per pair in one finished lesson. */
export function tallyLesson(session: SessionState): {
  keys: Map<string, Tally>;
  pairs: Map<string, Tally>;
  ms: number;
} {
  const keys = new Map<string, Tally>();
  const pairs = new Map<string, Tally>();
  const get = (map: Map<string, Tally>, id: string) => {
    let tally = map.get(id);
    if (!tally) {
      tally = { tries: 0, misses: 0, times: [] };
      map.set(id, tally);
    }
    return tally;
  };
  const { target, attempts } = session;
  // The first attempt at each position, in order.
  const first = new Map<number, (typeof attempts)[number]>();
  for (const attempt of attempts)
    if (!first.has(attempt.position)) first.set(attempt.position, attempt);
  for (const [position, attempt] of first) {
    const char = target[position];
    if (!char || char === " ") continue;
    const right = attempt.actual === attempt.expected;
    const key = get(keys, char);
    key.tries++;
    if (!right) key.misses++;
    const before = first.get(position - 1);
    const previous = target[position - 1];
    if (!before || !previous || previous === " ") continue;
    const pair = get(pairs, previous + char);
    pair.tries++;
    if (!right) pair.misses++;
    // Time into the key only counts when both keys were right first time.
    if (right && before.actual === before.expected) {
      const gap = Math.min(GAP_CAP_MS, attempt.atMs - before.atMs);
      if (gap > 0) {
        key.times.push(gap);
        pair.times.push(gap);
      }
    }
  }
  const { startedAt, endedAt } = session;
  const ms = startedAt !== null && endedAt !== null ? endedAt - startedAt : 0;
  return { keys, pairs, ms };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

function updateStat(stat: TouchKey | undefined, tally: Tally, now: number): TouchKey {
  const lessonAccuracy = 1 - tally.misses / tally.tries;
  // The median keeps one slow hunt from swamping a lesson of good tries.
  const lessonMs = tally.times.length ? median(tally.times) : null;
  // Early on, one lesson says a lot; later it moves the estimate gently.
  const weight = (stat?.weight ?? 0) * TRY_DECAY + tally.tries;
  const share = Math.max(ACCURACY_ALPHA, tally.tries / weight);
  const accuracy =
    stat?.accuracy == null
      ? lessonAccuracy
      : stat.accuracy + (lessonAccuracy - stat.accuracy) * share;
  const ms =
    lessonMs === null
      ? (stat?.ms ?? null)
      : stat?.ms == null
        ? lessonMs
        : stat.ms + (lessonMs - stat.ms) * Math.max(SPEED_ALPHA, tally.times.length / weight);
  return { ms, accuracy, tries: (stat?.tries ?? 0) + tally.tries, weight, lastAt: now };
}

const dayOf = (time: number) => {
  const date = new Date(time);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

/** Real words a key needs, among the keys in play, before it can be practiced. */
export const MIN_WORDS = 6;

/**
 * Keys in play that have enough real words to be practiced. A rare key
 * such as `j` makes almost no words from the first eight keys, so it waits,
 * without holding anything up, until more letters make words for it.
 */
export function readyKeys(keys: ReadonlyArray<string>, words: LessonWords): Set<string> {
  const allowed = new Set(keys);
  const counts = new Map<string, number>();
  for (const word of [...words.common, ...words.familiar]) {
    if (word.length < 2 || ![...word].every((char) => allowed.has(char))) continue;
    for (const char of new Set(word)) counts.set(char, (counts.get(char) ?? 0) + 1);
  }
  return new Set(keys.filter((key) => (counts.get(key) ?? 0) >= MIN_WORDS));
}

/** The key to work on: a new key until it is learned, then the weakest. */
export function chooseFocus(
  state: TouchState,
  targetWpm: number,
  ready: ReadonlySet<string> = new Set(state.keys),
): string | null {
  const standings = state.keys
    .filter((key) => ready.has(key))
    .map((key) => standing(key, state.stats[key], targetWpm));
  const newest = standings.at(-1);
  // A key that just arrived stays the focus until it holds.
  if (
    newest &&
    !newest.learned &&
    state.keys.length > START_KEYS.length &&
    !state.behind.includes(newest.key)
  ) {
    return newest.key;
  }
  const weak = standings.filter((each) => !each.learned).sort((a, b) => a.progress - b.progress);
  return weak[0]?.key ?? null;
}

export interface LessonOutcome {
  readonly state: TouchState;
  /** A key that came into play after this lesson, if one did. */
  readonly added: string | null;
  /** Keys that crossed into learned in this lesson. */
  readonly learned: ReadonlyArray<string>;
}

/** Folds one finished lesson into the record and decides what comes next. */
export function applyLesson(
  state: TouchState,
  session: SessionState,
  now: number,
  words: LessonWords,
  targetWpm = LEARN_WPM,
): LessonOutcome {
  const { keys, pairs, ms } = tallyLesson(session);
  const stats = { ...state.stats };
  const before = new Map(
    state.keys.map((key) => [key, standing(key, stats[key], targetWpm).learned]),
  );
  for (const [key, tally] of keys) stats[key] = updateStat(stats[key], tally, now);
  const pairStats = { ...state.pairs };
  for (const [pair, tally] of pairs) pairStats[pair] = updateStat(pairStats[pair], tally, now);
  const day = dayOf(now);
  // Keep the last 120 days of practice time.
  const days = Object.fromEntries(
    [...Object.entries({ ...state.days, [day]: (state.days[day] ?? 0) + ms })]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-120),
  );
  let next: TouchState = { ...state, stats, pairs: pairStats, lessons: state.lessons + 1, days };

  const learned = state.keys.filter(
    (key) => !before.get(key) && standing(key, stats[key], targetWpm).learned,
  );
  const behind = next.behind.filter((key) => !standing(key, stats[key], targetWpm).learned);
  next = { ...next, behind };

  // Grow the alphabet when every key in play is learned, or when one weak
  // key has held the focus too long: it stays behind, in review.
  const focus = state.focus;
  const ready = readyKeys(next.keys, words);
  const allLearned = next.keys
    .filter((key) => ready.has(key))
    .every((key) => standing(key, stats[key], targetWpm).learned);
  const focusNow = focus ? standing(focus.key, stats[focus.key], targetWpm) : null;
  const improved = focus !== null && focusNow !== null && focusNow.progress > focus.best + 0.01;
  const stuck =
    focus !== null &&
    focusNow !== null &&
    !focusNow.learned &&
    focus.lessons + 1 >= MIN_FOCUS_LESSONS &&
    !improved &&
    focus.since + 1 >= STUCK_LESSONS;
  const upcoming = [...TOUCH_ORDER].find((key) => !next.keys.includes(key)) ?? null;
  let added: string | null = null;
  if (upcoming && (allLearned || stuck)) {
    added = upcoming;
    next = {
      ...next,
      keys: [...next.keys, upcoming],
      behind:
        stuck && focus && !next.behind.includes(focus.key)
          ? [...next.behind, focus.key]
          : next.behind,
    };
  }

  const key = chooseFocus(next, targetWpm, readyKeys(next.keys, words));
  const progress = key ? standing(key, stats[key], targetWpm).progress : 0;
  if (!key) next = { ...next, focus: null };
  else if (focus && key === focus.key && !added) {
    next = {
      ...next,
      focus: {
        key,
        lessons: focus.lessons + 1,
        best: Math.max(focus.best, progress),
        since: improved ? 0 : focus.since + 1,
      },
    };
  } else next = { ...next, focus: { key, lessons: 0, best: progress, since: 0 } };
  return { state: next, added, learned };
}

export interface LessonWords {
  readonly common: ReadonlyArray<string>;
  readonly familiar: ReadonlyArray<string>;
}

export interface LessonPlan {
  readonly text: string;
  readonly focus: string | null;
  /** Whether the words are real; false when too few real words fit the keys. */
  readonly real: boolean;
}

/**
 * Words that only use letters from `keys`, weighted toward common words,
 * words with the focus key, and words through slow letter pairs.
 */
export function lessonText(
  state: TouchState,
  words: LessonWords,
  rng: RandomSource,
  options: { readonly targetWpm?: number; readonly length?: number } = {},
): LessonPlan {
  const targetWpm = options.targetWpm ?? LEARN_WPM;
  const length = options.length ?? 120;
  const allowed = new Set(state.keys);
  const focus = state.focus?.key ?? chooseFocus(state, targetWpm, readyKeys(state.keys, words));
  const fits = (word: string) => [...word].every((char) => allowed.has(char));
  const pool: { word: string; weight: number }[] = [];
  const pairWeakness = (word: string) => {
    let extra = 0;
    for (let at = 1; at < word.length; at++) {
      const pair = state.pairs[(word[at - 1] ?? "") + (word[at] ?? "")];
      if (pair) extra += 1 - standing("", pair, targetWpm).progress;
    }
    return extra;
  };
  // Keys let through while weak, and keys not practiced lately, come back.
  const review = new Set(state.behind);
  const withFocus: { word: string; weight: number }[] = [];
  const without: { word: string; weight: number }[] = [];
  const addWords = (list: ReadonlyArray<string>, base: number) => {
    for (const word of list) {
      if (word.length < 2 || !fits(word)) continue;
      const reviewHits = [...word].filter((char) => review.has(char)).length;
      // Short words come round more: they are what fluent typing is made of.
      const short = word.length <= 6 ? 1 : 0.6 ** (word.length - 6);
      const item = {
        word,
        weight: base * short * (1 + pairWeakness(word) * 0.5 + reviewHits * 0.5),
      };
      (focus && !word.includes(focus) ? without : withFocus).push(item);
    }
  };
  addWords(words.common, 3);
  addWords(words.familiar, 1);
  let real = true;
  if (withFocus.length >= 15 || !focus) pool.push(...withFocus);
  else {
    // A key with few words: its real words get half the weight and other
    // real words keep the text varied, so it still comes up in about half
    // the words. Made up words only fill in when no real word fits at all.
    const focusWeight = without.reduce((sum, item) => sum + item.weight, 0) || 1;
    for (const item of withFocus) {
      pool.push({ word: item.word, weight: focusWeight / withFocus.length });
    }
    pool.push(...without);
    if (pool.length < 4) {
      real = false;
      for (const word of madeUpWords(words, allowed, focus, rng, 12, 5)) {
        pool.push({ word, weight: 1 });
      }
    }
  }
  const total = pool.reduce((sum, item) => sum + item.weight, 0);
  const pick = () => {
    let roll = rng() * total;
    for (const item of pool) {
      roll -= item.weight;
      if (roll <= 0) return item.word;
    }
    return pool.at(-1)?.word ?? "";
  };
  const out: string[] = [];
  let size = 0;
  let guard = 0;
  while (size < length && guard++ < 500) {
    const word = pick();
    // No word twice in a row, and not too often in one lesson.
    if (word === out.at(-1) || out.filter((each) => each === word).length >= 2) {
      if (pool.length > 3) continue;
    }
    out.push(word);
    size += word.length + 1;
  }
  return { text: out.join(" "), focus, real };
}

/**
 * Pronounceable words from a letter chain trained on the word lists, kept
 * only when every three letter run in them occurs in a real word. Used
 * when the keys in play make too few real words.
 */
export function madeUpWords(
  words: LessonWords,
  allowed: ReadonlySet<string>,
  focus: string | null,
  rng: RandomSource,
  count: number,
  maxLength = 8,
): string[] {
  const next = new Map<string, Map<string, number>>();
  const triples = new Set<string>();
  for (const word of [...words.common, ...words.familiar]) {
    const padded = `^^${word}$`;
    for (let at = 2; at < padded.length; at++) {
      const from = padded.slice(at - 2, at);
      const to = padded[at] ?? "$";
      if (to !== "$" && !allowed.has(to)) continue;
      const counts = next.get(from) ?? new Map<string, number>();
      counts.set(to, (counts.get(to) ?? 0) + 1);
      next.set(from, counts);
    }
    for (let at = 0; at + 3 <= word.length; at++) triples.add(word.slice(at, at + 3));
  }
  const made = new Set<string>();
  for (let attempt = 0; attempt < count * 40 && made.size < count; attempt++) {
    let word = "";
    let state = "^^";
    while (word.length < maxLength) {
      const counts = next.get(state);
      if (!counts) break;
      const options = [...counts].filter(([to]) => to !== "$" || word.length >= 3);
      const total = options.reduce((sum, [, n]) => sum + n, 0);
      if (total === 0) break;
      let roll = rng() * total;
      let to = "$";
      for (const [each, n] of options) {
        roll -= n;
        if (roll <= 0) {
          to = each;
          break;
        }
      }
      if (to === "$") break;
      word += to;
      state = state[1] + to;
    }
    const plausible =
      word.length >= 3 &&
      [...word].every((char) => allowed.has(char)) &&
      (!focus || word.includes(focus)) &&
      [...Array(word.length - 2).keys()].every((at) => triples.has(word.slice(at, at + 3)));
    if (plausible) made.add(word);
  }
  return [...made];
}

/** Minutes typed today and the streak of days with any practice. */
export function practiceToday(state: TouchState, now: number) {
  const today = dayOf(now);
  let streak = 0;
  for (let back = 0; back < 400; back++) {
    const day = dayOf(now - back * 86_400_000);
    if ((state.days[day] ?? 0) > 0) streak++;
    else if (back > 0) break;
  }
  return { minutes: (state.days[today] ?? 0) / 60_000, streak };
}
