import { createRandom, WORDS } from "./corpus.js";
import { keyName, SHIFT_LEFT, SHIFT_RIGHT } from "./layout.js";
import { composeText, PATH } from "./mastery.js";

/**
 * The course: the same path of keys that mastery tracks, presented the way
 * a teacher would. Units group the lessons, and every lesson is a short
 * run of screens that ends with a score.
 */
export interface Unit {
  readonly title: string;
  readonly blurb: string;
  /** Indexes into PATH. */
  readonly lessons: ReadonlyArray<number>;
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const UNITS: ReadonlyArray<Unit> = [
  { title: "Home base", blurb: "Where your hands live.", lessons: range(0, 0) },
  { title: "The busy letters", blurb: "The letters most words are made of.", lessons: range(1, 6) },
  {
    title: "The whole alphabet",
    blurb: "Every remaining letter and the basic marks.",
    lessons: range(7, 14),
  },
  { title: "Capitals", blurb: "Shift, with the hand that is not typing.", lessons: range(15, 15) },
  {
    title: "Numbers",
    blurb: "The top row, from the index fingers outward.",
    lessons: range(16, 20),
  },
  { title: "Symbols", blurb: "The last keys under your right pinky.", lessons: range(21, 23) },
];

export type ScreenKind =
  | "find"
  | "meet"
  | "together"
  | "combos"
  | "words"
  | "review"
  | "checkpoint";

export interface Screen {
  readonly kind: ScreenKind;
  readonly title: string;
  readonly tip: string;
  /** The keys this screen is about. */
  readonly focus: ReadonlyArray<string>;
}

export function lessonTitle(index: number): string {
  const pair = PATH[index] ?? "";
  if (pair === SHIFT_LEFT + SHIFT_RIGHT) return "Shift and capitals";
  return [...pair].map(keyName).join(" and ");
}

const isShiftKey = (key: string) => key === SHIFT_LEFT || key === SHIFT_RIGHT;

/**
 * The screens of one lesson, in order. A lesson is many small steps: find
 * each new key once, drill it alone, then build up through pairs, short
 * groups, words and a review to a checkpoint typed from memory.
 */
export function lessonScreens(index: number): ReadonlyArray<Screen> {
  const pair = [...(PATH[index] ?? "")];
  const first: Screen[] = pair.flatMap((key) => {
    const meet: Screen = {
      kind: "meet",
      title: `Just ${keyName(key)}`,
      tip: "Slowly. Eyes on the screen, not on your hands.",
      focus: [key],
    };
    // Shift is not a character you can be asked to find on its own.
    if (isShiftKey(key)) return [meet];
    const find: Screen = { kind: "find", title: `Find ${keyName(key)}`, tip: "", focus: [key] };
    return [find, meet];
  });
  const both = (kind: ScreenKind, title: string, tip: string): Screen => ({
    kind,
    title,
    tip,
    focus: pair,
  });
  return [
    ...first,
    both("together", "Both together", "Come back to the home keys after every reach."),
    both("combos", "Short groups", "Let each group roll off your fingers as one motion."),
    both("words", "Real words", "Keep a steady pace. Even beats fast."),
    both("words", "More words", "Same pace. Do not speed up on the easy ones."),
    both("review", "Mix in the old keys", "Old keys come back here so they stay sharp."),
    both("checkpoint", "Checkpoint", "The keyboard is hidden. It comes back if you miss."),
  ];
}

/** Practice text for one screen of one lesson. Same seed, same text. */
export function buildScreen(
  index: number,
  screen: number,
  seed: number,
  words: ReadonlyArray<string> = WORDS,
): string {
  const pair = PATH[index] ?? "";
  const info = lessonScreens(index)[screen];
  if (!info) throw new Error(`no screen ${screen} in lesson ${index}`);
  const random = createRandom(seed + screen * 7919);
  const known = PATH.slice(0, index + 1).join("");
  const key = info.focus[0] ?? "";

  if (info.kind === "find") return key;
  if (info.kind === "meet" && !isShiftKey(key)) {
    // The key on its own, with the space bar between presses.
    return Array.from({ length: 10 }, () => key).join(" ");
  }
  if (info.kind === "together" && !pair.split("").some(isShiftKey)) {
    const [a = "", b = a] = [...pair];
    return [a, b, a, b, a + b, b + a, a + a, b + b, a + b + a, b + a + b].join(" ");
  }
  const everything = info.kind === "review";
  const count = info.kind === "checkpoint" ? 12 : info.kind === "combos" ? 8 : 9;
  const fresh = info.kind === "combos" ? info.focus.filter((item) => !isShiftKey(item)) : [];
  return composeText({
    known,
    pair,
    focus: everything ? [...known].filter((item) => !isShiftKey(item)).slice(-6) : info.focus,
    fresh,
    count,
    random,
    words,
  });
}

/** Experience for one finished screen: showing up counts, accuracy counts more. */
export function xpFor(stars: number): number {
  return 100 + stars * 200;
}

export const LEVELS: ReadonlyArray<string> = ["Egg", "Hatchling", "Fledgling", "Flier", "Peckless"];
export const XP_PER_LEVEL = 4000;

/** The level a total of experience reaches, and how far into it. */
export function levelFor(xp: number): { index: number; name: string; into: number } {
  const index = Math.min(LEVELS.length - 1, Math.floor(xp / XP_PER_LEVEL));
  return {
    index,
    name: LEVELS[index] ?? "",
    into: index === LEVELS.length - 1 ? 1 : (xp % XP_PER_LEVEL) / XP_PER_LEVEL,
  };
}

/** Minutes of lesson typing that fill the daily goal ring. */
export const DAILY_GOAL_MS = 10 * 60_000;

/** Stars for a finished lesson, from first try accuracy over all its screens. */
export function starsFor(accuracy: number): 0 | 1 | 2 | 3 {
  if (accuracy >= 0.98) return 3;
  if (accuracy >= 0.94) return 2;
  if (accuracy >= 0.88) return 1;
  return 0;
}

export const MAX_STARS = PATH.length * 3;

export interface Badge {
  readonly id: string;
  readonly title: string;
  readonly how: string;
}

export const BADGES: ReadonlyArray<Badge> = [
  { id: "first_lesson", title: "First peck", how: "Finish your first lesson" },
  { id: "home_base", title: "Home base", how: "Finish the home keys with three stars" },
  { id: "clean_40", title: "Clean streak", how: "40 keys in a row with no miss" },
  { id: "steady", title: "Steady hands", how: "A screen at 85% evenness or better" },
  { id: "alphabet", title: "A to Z", how: "Finish every letter lesson" },
  { id: "three_days", title: "Three in a row", how: "Practice three days running" },
  { id: "week", title: "Full week", how: "Practice seven days running" },
  { id: "graduate", title: "Peckless", how: "Finish the whole course" },
];

export interface Progress {
  /** Best stars per lesson index; a missing entry means not finished. */
  readonly stars: Readonly<Record<string, number>>;
  /** Local dates (YYYY-MM-DD) with at least one finished lesson. */
  readonly days: ReadonlyArray<string>;
}

/** Days in a row with practice, ending today or yesterday. */
export function dayStreak(days: ReadonlyArray<string>, today: string): number {
  const set = new Set(days);
  const step = (date: string, by: number) => {
    const next = new Date(`${date}T12:00:00`);
    next.setDate(next.getDate() + by);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
  };
  let cursor = set.has(today) ? today : step(today, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak++;
    cursor = step(cursor, -1);
  }
  return streak;
}

export interface BadgeEvidence {
  readonly bestStreak: number;
  readonly bestEvenness: number | null;
  readonly today: string;
}

/** Every badge the progress and this lesson's evidence have earned. */
export function earnedBadges(progress: Progress, evidence: BadgeEvidence): string[] {
  const done = (index: number) => progress.stars[String(index)] !== undefined;
  const all = (indexes: ReadonlyArray<number>) => indexes.every(done);
  const streak = dayStreak(progress.days, evidence.today);
  const earned: [string, boolean][] = [
    ["first_lesson", Object.keys(progress.stars).length > 0],
    ["home_base", progress.stars["0"] === 3],
    ["clean_40", evidence.bestStreak >= 40],
    ["steady", (evidence.bestEvenness ?? 0) >= 0.85],
    ["alphabet", all(range(0, 14))],
    ["three_days", streak >= 3],
    ["week", streak >= 7],
    ["graduate", all(range(0, PATH.length - 1))],
  ];
  return earned.filter(([, yes]) => yes).map(([id]) => id);
}
