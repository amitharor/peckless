import { createRandom, WORDS } from "./corpus.js";
import { fingerFor, homeKeyFor, SHIFT_LEFT, SHIFT_RIGHT, shifted, shiftFor } from "./layout.js";
import type { SessionState } from "./session.js";
import { estimate, type SkillProfile } from "./skills.js";

/**
 * Learn: mastery per key instead of fixed lessons.
 *
 * Keys are introduced along a path. The learner works on the first key that
 * is not solid yet, so a quick learner moves fast, a hard key gets as many
 * rounds as it needs, and a key whose evidence has faded comes back for
 * review on its own. See docs/learning.md.
 */

/** Anchors first, then pairs of letters in rough order of usefulness. */
const LETTER_PATH: ReadonlyArray<string> = [
  "fj",
  "ei",
  "ao",
  "tn",
  "sl",
  "rh",
  "du",
  "cm",
  "gy",
  "wp",
  "bk",
  "v,",
  "x.",
  "q;",
  "z/",
];
/** The letter keys and their punctuation: what the placement check covers. */
export const ALL_KEYS = LETTER_PATH.join("");

/**
 * After the letters: capitals, then numbers from the index fingers outward,
 * then the remaining symbol keys. Shifted symbols such as ! and ? are
 * practiced through their key plus the right Shift.
 */
export const PATH: ReadonlyArray<string> = [
  ...LETTER_PATH,
  SHIFT_LEFT + SHIFT_RIGHT,
  "47",
  "38",
  "29",
  "10",
  "56",
  "'-",
  "=[",
  "]\\",
];
export const PATH_KEYS = PATH.join("");

/** Recent first tries needed before a key can be called solid. */
export const SOLID_ATTEMPTS = 24;
/** Smoothed first try error rate a solid key must stay under. */
export const SOLID_ERROR_RATE = 0.08;
/** Average clean time into the key; above this the key is still hunted for. */
export const SOLID_MS = 700;
/** A key skipped by the placement check needs only this much fresh evidence. */
export const PLACED_ATTEMPTS = 3;
const PLACED_MS = 450;
const PLACED_ERROR_SHARE = 0.1;
/** Below this many tries a key is on first contact and gets reach groups. */
const FIRST_CONTACT = 6;
/** The guide stays fully visible until a key has this many tries. */
const GUIDE_ATTEMPTS = 12;
const GROUPS = 16;

export type KeyStatus = "new" | "learning" | "solid" | "proven";

export interface KeyProgress {
  readonly key: string;
  readonly status: KeyStatus;
  readonly attempts: number;
  readonly errors: number;
  /** What is still missing, in plain words; null once solid. */
  readonly needs: string | null;
}

export function keyProgress(
  profile: SkillProfile,
  key: string,
  nowMs: number,
  placed: ReadonlySet<string> = new Set(),
): KeyProgress {
  const stat = profile.keys[key];
  if (!stat) return { key, status: "new", attempts: 0, errors: 0, needs: "not started" };
  const { attempts, errors, errorRate, cleanMs } = estimate(stat, nowMs);
  const needed = placed.has(key) ? PLACED_ATTEMPTS : SOLID_ATTEMPTS;
  let needs: string | null = null;
  if (attempts < needed) {
    const more = Math.ceil(needed - attempts);
    needs = `${more} more first ${more === 1 ? "try" : "tries"}`;
  } else if (errorRate > SOLID_ERROR_RATE) {
    needs = `fewer misses: ${Math.max(1, Math.round(errors))} in your last ${Math.round(attempts)}`;
  } else if (cleanMs !== null && cleanMs > SOLID_MS) {
    needs = "less hesitation before it";
  }
  const status: KeyStatus =
    needs !== null ? "learning" : (stat.days ?? 1) >= 2 ? "proven" : "solid";
  return { key, status, attempts, errors, needs };
}

const isSolid = (progress: KeyProgress) =>
  progress.status === "solid" || progress.status === "proven";

export interface LearnPlan {
  readonly text: string;
  /** Index into PATH of the pair being worked on; PATH.length when done. */
  readonly unit: number;
  /** Keys in that pair that are not solid yet. */
  readonly focus: ReadonlyArray<string>;
  /** Every key the text is allowed to use. */
  readonly known: string;
  /** True when a focus key has had fewer than a handful of tries. */
  readonly firstContact: boolean;
  /** "full" shows the keyboard guide; "onMiss" shows it only after a miss. */
  readonly guide: "full" | "onMiss";
  readonly done: boolean;
}

function pick<T>(items: ReadonlyArray<T>, random: () => number): T | undefined {
  return items[Math.floor(random() * items.length)];
}

/** Home key to new key and back: the reach itself, not a nonsense string. */
function reachGroups(key: string, partner: string, known: string): string[] {
  const home = homeKeyFor(key) ?? key;
  // The finger rests on its home key either way; it is only typed once taught.
  if (home === key || !known.includes(home)) return [key.repeat(3), key + partner + key, key + key];
  return [home + key + home, key + home + key, home + key + key];
}

export interface ComposeOptions {
  /** Every key the text may use. */
  readonly known: string;
  /** The pair the lesson is about; used to build reach groups. */
  readonly pair: string;
  /** Keys the text should lean on. */
  readonly focus: ReadonlyArray<string>;
  /** Focus keys that are brand new and start with reach groups. */
  readonly fresh: ReadonlyArray<string>;
  /** How many space separated groups to produce. */
  readonly count: number;
  readonly random: () => number;
  readonly words?: ReadonlyArray<string>;
}

/** Builds practice text from known keys, leaning on the focus keys. */
export function composeText(options: ComposeOptions): string {
  const { known, pair, focus, fresh, count, random } = options;
  const words = options.words ?? WORDS;
  const isLetter = (key: string) => /^[a-z]$/.test(key);
  const isDigit = (key: string) => /^[0-9]$/.test(key);
  const isShift = (key: string) => key === SHIFT_LEFT || key === SHIFT_RIGHT;
  const isMark = (key: string) => !isLetter(key) && !isDigit(key) && !isShift(key);

  const allowed = new Set(known);
  const usable = words.filter((word) => [...word].every((char) => allowed.has(char)));
  const focusLetters = focus.filter(isLetter);
  const focusMarks = focus.filter(isMark);
  const focusDigits = focus.filter(isDigit);
  const focusShifts = focus.filter(isShift);
  const focused = usable.filter((word) => focusLetters.some((key) => word.includes(key)));
  const knownDigits = [...known].filter(isDigit);
  const knownShifts = [...known].filter(isShift);
  const letters = [...known].filter(isLetter);

  /** Whether the Shift that `char` would need has been taught. */
  const canShift = (char: string) => {
    const side = shiftFor(shifted(char));
    return side !== null && knownShifts.includes(side === "left" ? SHIFT_LEFT : SHIFT_RIGHT);
  };
  /** Words whose capital needs a Shift that is in focus. */
  const capitalWords = usable.filter((word) => {
    const side = fingerFor(word[0] ?? "")?.startsWith("left") ? SHIFT_RIGHT : SHIFT_LEFT;
    return focusShifts.includes(side);
  });
  const capitalize = (word: string) => shifted(word[0] ?? "") + word.slice(1);

  const makeWord = (): string => {
    if (focusShifts.length > 0 && capitalWords.length >= 4 && random() < 0.75) {
      return capitalize(pick(capitalWords, random) ?? "");
    }
    const pool = focused.length >= 4 && random() < 0.7 ? focused : usable;
    if (pool.length >= 4 && (focusLetters.length === 0 || focused.length >= 4)) {
      const word = pick(pool, random) ?? "";
      // Capitals already learned keep coming back in small amounts.
      return focusShifts.length === 0 && canShift(word[0] ?? "") && random() < 0.12
        ? capitalize(word)
        : word;
    }
    // Too few real words yet: short groups of known keys around a focus key.
    const length = 3 + Math.floor(random() * 2);
    const chars = Array.from({ length }, () => pick(letters, random) ?? "");
    const center = pick(focusLetters, random);
    if (center) chars[Math.floor(random() * length)] = center;
    return chars.join("");
  };

  const makeNumber = (): string => {
    const length = 2 + Math.floor(random() * 3);
    const chars = Array.from({ length }, () => pick(knownDigits, random) ?? "");
    const center = pick(focusDigits, random);
    if (center) chars[Math.floor(random() * length)] = center;
    // Once Shift is known, the symbol on a number key is practiced too.
    const last = chars[length - 1] ?? "";
    if (canShift(last) && random() < 0.25) chars[length - 1] = shifted(last);
    return chars.join("");
  };

  const groups: string[] = fresh
    .filter((key) => !isShift(key))
    .flatMap((key) => reachGroups(key, [...pair].find((other) => other !== key) ?? key, known));
  const numberShare = focusDigits.length > 0 ? 0.55 : knownDigits.length > 0 ? 0.1 : 0;
  while (groups.length < count) {
    let group = random() < numberShare ? makeNumber() : makeWord();
    // Punctuation is practiced where it really appears: at the end of a word.
    if (focusMarks.length > 0 && random() < 0.6) {
      const mark = pick(focusMarks, random) ?? "";
      group += canShift(mark) && random() < 0.3 ? shifted(mark) : mark;
    }
    if (group && group !== groups[groups.length - 1]) groups.push(group);
  }

  return groups.slice(0, count).join(" ");
}

export function planLesson(
  profile: SkillProfile,
  nowMs: number,
  placed: ReadonlySet<string>,
  seed: number,
  words: ReadonlyArray<string> = WORDS,
): LearnPlan {
  const random = createRandom(seed);
  const progress = (key: string) => keyProgress(profile, key, nowMs, placed);
  const found = PATH.findIndex((pair) => [...pair].some((key) => !isSolid(progress(key))));
  const done = found < 0;
  const unit = done ? PATH.length : found;

  // Text may use every key up to the furthest pair the learner has touched.
  let furthest = Math.min(unit, PATH.length - 1);
  PATH.forEach((pair, index) => {
    if ([...pair].some((key) => profile.keys[key])) furthest = Math.max(furthest, index);
  });
  const known = PATH.slice(0, furthest + 1).join("");
  const pair = PATH[unit] ?? "";
  const focus = [...pair].filter((key) => !isSolid(progress(key)));
  const fresh = focus.filter((key) => progress(key).attempts < FIRST_CONTACT);
  const leastSeen = Math.min(
    ...focus.map((key) => progress(key).attempts),
    Number.POSITIVE_INFINITY,
  );

  const text = composeText({ known, pair, focus, fresh, count: GROUPS, random, words });

  return {
    text,
    unit,
    focus,
    known,
    firstContact: fresh.length > 0,
    guide: !done && leastSeen < GUIDE_ATTEMPTS ? "full" : "onMiss",
    done,
  };
}

/** A text that asks for every key at least four times, to place a typist. */
export function buildPlacement(words: ReadonlyArray<string> = WORDS): string {
  const need = new Map<string, number>([...ALL_KEYS].map((key) => [key, 4]));
  const chosen: string[] = [];
  const used = new Set<string>();
  const gain = (word: string) => {
    const counts = new Map<string, number>();
    for (const char of word) counts.set(char, (counts.get(char) ?? 0) + 1);
    let total = 0;
    for (const [char, count] of counts) total += Math.min(count, need.get(char) ?? 0);
    return total / (word.length + 1);
  };
  for (;;) {
    let best = "";
    let bestGain = 0;
    for (const word of words) {
      if (used.has(word)) continue;
      const value = gain(word);
      if (value > bestGain) {
        best = word;
        bestGain = value;
      }
    }
    if (!best) break;
    used.add(best);
    chosen.push(best);
    for (const char of best) need.set(char, Math.max(0, (need.get(char) ?? 0) - 1));
  }
  const marks = [...ALL_KEYS].filter((key) => !/[a-z]/.test(key));
  const step = Math.max(1, Math.floor(chosen.length / (marks.length * 4)));
  let mark = 0;
  for (let index = 0; index < chosen.length && mark < marks.length * 4; index += step) {
    chosen[index] += marks[mark % marks.length] ?? "";
    mark++;
  }
  return chosen.join(" ");
}

/**
 * Keys a placement run shows the typist already owns: several tries, almost
 * no first try misses and no hunting. It measures accuracy and fluency
 * only; no keyboard can report which finger was used.
 */
export function placeKeys(session: SessionState): string[] {
  const seen = new Map<string, { tries: number; misses: number; gaps: number[] }>();
  let previous: (typeof session.attempts)[number] | undefined;
  for (const attempt of session.attempts) {
    const key = attempt.expected.toLowerCase();
    const entry = seen.get(key) ?? { tries: 0, misses: 0, gaps: [] };
    const correct = attempt.actual === attempt.expected;
    entry.tries++;
    if (!correct) entry.misses++;
    if (correct && previous && previous.position === attempt.position - 1) {
      entry.gaps.push(attempt.atMs - previous.atMs);
    }
    seen.set(key, entry);
    previous = attempt;
  }
  return [...ALL_KEYS].filter((key) => {
    const entry = seen.get(key);
    if (!entry || entry.tries < PLACED_ATTEMPTS) return false;
    const sorted = [...entry.gaps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    return entry.misses / entry.tries <= PLACED_ERROR_SHARE && median <= PLACED_MS;
  });
}
