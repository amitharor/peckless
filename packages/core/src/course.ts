import { createRandom, WORDS } from "./corpus.js";
import { homeKeyFor, keyName, SHIFT_LEFT, SHIFT_RIGHT } from "./layout.js";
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

export type ScreenKind = "meet" | "together" | "words" | "checkpoint";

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

/** The screens of one lesson, in order. */
export function lessonScreens(index: number): ReadonlyArray<Screen> {
  const pair = [...(PATH[index] ?? "")];
  const meets: Screen[] = pair.map((key) => ({
    kind: "meet",
    title: `Meet ${keyName(key)}`,
    tip: "Slowly. Look at the screen, not your hands.",
    focus: [key],
  }));
  return [
    ...meets,
    {
      kind: "together",
      title: "Put them together",
      tip: "Come back to the home keys after every reach.",
      focus: pair,
    },
    {
      kind: "words",
      title: "Use them",
      tip: "Keep a steady pace. Even beats fast.",
      focus: pair,
    },
    {
      kind: "checkpoint",
      title: "Checkpoint",
      tip: "The keyboard is hidden now. It comes back if you miss.",
      focus: pair,
    },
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
  const random = createRandom(seed);
  const known = PATH.slice(0, index + 1).join("");
  const key = info.focus[0] ?? "";
  const isShift = key === SHIFT_LEFT || key === SHIFT_RIGHT;

  if (info.kind === "meet" && !isShift) {
    // The key on its own, then the reach to it from its home key.
    const home = homeKeyFor(key) ?? key;
    const reach = home !== key && known.includes(home);
    const groups = reach
      ? [
          key,
          key + key,
          home + key,
          key + home,
          home + key + home,
          key + key + key,
          key + home + key,
        ]
      : [key, key + key, key + key + key, key, key + key, key + key + key, key + key];
    return [...groups, key + key].join(" ");
  }
  const count = info.kind === "checkpoint" ? 14 : info.kind === "words" ? 10 : 8;
  const fresh = info.kind === "together" ? info.focus.filter((item) => !isShiftKey(item)) : [];
  return composeText({ known, pair, focus: info.focus, fresh, count, random, words });
}

const isShiftKey = (key: string) => key === SHIFT_LEFT || key === SHIFT_RIGHT;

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
