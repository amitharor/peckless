import { createRandom, WORDS } from "./corpus.js";

/**
 * The Learn curriculum: touch typing from the home row outward.
 *
 * Each lesson introduces two keys (one per hand where possible) and has
 * three steps: meet the keys, mix them with keys already learned, then type
 * real words. A step is passed on first try accuracy, never on speed.
 */

export interface Lesson {
  readonly id: string;
  readonly title: string;
  /** Keys introduced by this lesson; empty for a review lesson. */
  readonly keys: string;
  /** What to do with your hands, in plain words. */
  readonly teach: string;
}

export const STEPS_PER_LESSON = 3;
export const STEP_NAMES: ReadonlyArray<string> = ["Meet the keys", "Mix them in", "Real words"];
/** First try accuracy needed to pass a step. */
export const PASS_ACCURACY = 0.9;

export const LESSONS: ReadonlyArray<Lesson> = [
  {
    id: "home_fj",
    title: "Find home: f and j",
    keys: "fj",
    teach:
      "Rest your left index finger on F and your right index finger on J. Each key has a small bump, so you can find it by feel. Keep your eyes on the screen, not your hands.",
  },
  {
    id: "home_dk",
    title: "Middle fingers: d and k",
    keys: "dk",
    teach:
      "Your middle fingers rest right beside the index fingers: left on D, right on K. Press with the middle finger only, and let the index fingers stay on F and J.",
  },
  {
    id: "home_sl",
    title: "Ring fingers: s and l",
    keys: "sl",
    teach:
      "Ring fingers come next: left on S, right on L. They are weaker than the others, so go slowly and keep every other finger resting on its home key.",
  },
  {
    id: "home_a_semicolon",
    title: "Pinkies: a and ;",
    keys: "a;",
    teach:
      "Your pinkies finish the home row: left on A, right on the semicolon. All eight fingers now have a home. After every key, come back to it.",
  },
  {
    id: "home_gh",
    title: "Index reach: g and h",
    keys: "gh",
    teach:
      "G and H sit between your hands. Reach inward with an index finger: left for G, right for H. Then return to F or J and feel for the bump.",
  },
  {
    id: "home_review",
    title: "Home row words",
    keys: "",
    teach:
      "You know the whole home row. Type these without looking down. If you get lost, feel for the bumps on F and J and start again from home.",
  },
  {
    id: "top_ei",
    title: "Reach up: e and i",
    keys: "ei",
    teach:
      "Reach up with your middle fingers: left from D to E, right from K to I. Only that one finger moves, and it comes straight back down.",
  },
  {
    id: "top_ru",
    title: "Reach up: r and u",
    keys: "ru",
    teach:
      "Index fingers reach up: left from F to R, right from J to U. Keep your wrists still and let the finger do the reaching.",
  },
  {
    id: "top_ty",
    title: "Reach up and in: t and y",
    keys: "ty",
    teach:
      "T and Y are the longest index reaches: up and toward the middle. Left index for T, right index for Y. Return home after each one.",
  },
  {
    id: "top_wo",
    title: "Reach up: w and o",
    keys: "wo",
    teach:
      "Ring fingers reach up: left from S to W, right from L to O. It is fine if the middle finger lifts a little to help.",
  },
  {
    id: "top_qp",
    title: "Reach up: q and p",
    keys: "qp",
    teach:
      "Pinkies reach up: left from A to Q, right from the semicolon to P. These are the hardest reaches on the top row, so accuracy matters more than speed.",
  },
  {
    id: "top_review",
    title: "Home and top row words",
    keys: "",
    teach:
      "Two rows down, one to go. Most common words live on these two rows. Keep returning to home between words.",
  },
  {
    id: "bottom_vm",
    title: "Reach down: v and m",
    keys: "vm",
    teach:
      "Index fingers reach down: left from F to V, right from J to M. Curl the finger under instead of moving your whole hand.",
  },
  {
    id: "bottom_c_comma",
    title: "Reach down: c and ,",
    keys: "c,",
    teach:
      "Middle fingers reach down: left from D to C, right from K to the comma. Many people use the index finger for C. Using the middle finger keeps your hand on home.",
  },
  {
    id: "bottom_x_period",
    title: "Reach down: x and .",
    keys: "x.",
    teach:
      "Ring fingers reach down: left from S to X, right from L to the period. Go slowly here; these two take the longest to feel natural.",
  },
  {
    id: "bottom_bn",
    title: "Reach down and in: b and n",
    keys: "bn",
    teach:
      "B and N sit between your hands on the bottom row. Left index reaches down and in for B, right index for N.",
  },
  {
    id: "bottom_z_slash",
    title: "Reach down: z and /",
    keys: "z/",
    teach:
      "Pinkies reach down: left from A to Z, right from the semicolon to the slash. These are rare keys, so a little practice goes a long way.",
  },
  {
    id: "all_review",
    title: "Every key, real words",
    keys: "",
    teach:
      "You now know where every letter lives. From here, Drill finds the keys you miss most and Flow measures your speed. Keep your eyes up.",
  },
];

/** Every key taught up to and including the given lesson. */
export function knownKeys(lessonIndex: number): string {
  return LESSONS.slice(0, lessonIndex + 1)
    .map((lesson) => lesson.keys)
    .join("");
}

function pick<T>(items: ReadonlyArray<T>, random: () => number): T | undefined {
  return items[Math.floor(random() * items.length)];
}

/** Step 0: each new key alone, then the new keys alternating. */
function meetKeys(keys: string, random: () => number, count: number): string[] {
  const groups = [...keys].map((key) => key.repeat(3));
  const [first = "", second = first] = [...keys];
  groups.push(first + second, second + first, first + second + first, second + first + second);
  const out = [...groups];
  while (out.length < count) out.push(pick(groups, random) ?? first);
  return out.slice(0, count);
}

/** Step 1: short groups of known keys, each with at least one focus key. */
function mixKeys(focus: string, known: string, random: () => number, count: number): string[] {
  const letters = [...known];
  const focusKeys = [...focus];
  const out: string[] = [];
  while (out.length < count) {
    const length = 3 + Math.floor(random() * 2);
    const group: string[] = [];
    for (let index = 0; index < length; index++) group.push(pick(letters, random) ?? "");
    const slot = Math.floor(random() * length);
    group[slot] = pick(focusKeys, random) ?? group[slot] ?? "";
    out.push(group.join(""));
  }
  return out;
}

/** Step 2: real words that use only known keys, favoring the new ones. */
function realWords(
  focus: string,
  known: string,
  words: ReadonlyArray<string>,
  random: () => number,
  count: number,
): string[] | null {
  const allowed = new Set(known);
  const usable = words.filter((word) => [...word].every((char) => allowed.has(char)));
  if (usable.length < 6) return null;
  const focused = usable.filter((word) => [...focus].some((key) => word.includes(key)));
  const out: string[] = [];
  while (out.length < count) {
    const pool = focused.length >= 3 && random() < 0.7 ? focused : usable;
    const word = pick(pool, random) ?? "";
    if (word !== out[out.length - 1]) out.push(word);
  }
  return out;
}

/** The practice text for one step of one lesson. Same seed, same text. */
export function buildLessonStep(
  lessonIndex: number,
  step: number,
  seed: number,
  words: ReadonlyArray<string> = WORDS,
): string {
  const lesson = LESSONS[lessonIndex];
  if (!lesson) throw new Error(`no lesson at index ${lessonIndex}`);
  const random = createRandom(seed);
  const known = knownKeys(lessonIndex);
  // A review lesson has no new keys, so every known key is in focus.
  const focus = lesson.keys || known;

  if (step === 0 && lesson.keys) return meetKeys(lesson.keys, random, 14).join(" ");
  if (step >= 2 || (step === 0 && !lesson.keys)) {
    const chosen = realWords(focus, known, words, random, 14);
    if (chosen) return chosen.join(" ");
  }
  return mixKeys(focus, known, random, 14).join(" ");
}
