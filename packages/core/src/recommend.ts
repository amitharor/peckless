import { createRandom, WORDS } from "./corpus.js";
import { estimate, PRIOR_FAILURES, PRIOR_SUCCESSES, type SkillProfile } from "./skills.js";

/**
 * Chooses what to practice next and builds the drill text.
 * Every choice carries the evidence behind it, so the app can explain it.
 */

export interface Target {
  readonly kind: "key" | "pair";
  readonly id: string;
  readonly attempts: number;
  readonly errors: number;
  readonly errorRate: number;
}

export interface DrillPlan {
  readonly text: string;
  /** The weak spot this drill is built around, or null for a warm up. */
  readonly focus: Target | null;
  readonly review: ReadonlyArray<Target>;
}

/** Evidence needed before something can be called a weak spot. */
export const MIN_ATTEMPTS = 8;
export const MIN_ERRORS = 1.5;
/** Words in the corpus a target needs before a drill can be built on it. */
const MIN_WORDS = 4;
const BASELINE = PRIOR_FAILURES / (PRIOR_SUCCESSES + PRIOR_FAILURES);

/** Weak spots, worst first. Thin evidence never qualifies. */
export function rankTargets(profile: SkillProfile, nowMs: number, limit = 5): Target[] {
  const targets: Target[] = [];
  const collect = (kind: Target["kind"], table: SkillProfile["keys"]) => {
    for (const [id, stat] of Object.entries(table)) {
      // Drill builds word lists; Shift, digits and symbols are Learn's job.
      if (!/^[a-z]+$/.test(id)) continue;
      const { attempts, errors, errorRate } = estimate(stat, nowMs);
      if (attempts >= MIN_ATTEMPTS && errors >= MIN_ERRORS && errorRate > BASELINE) {
        targets.push({ kind, id, attempts, errors, errorRate });
      }
    }
  };
  collect("pair", profile.pairs);
  collect("key", profile.keys);
  // Pairs were collected first, so a stable sort lets them win ties.
  return targets.sort((a, b) => b.errorRate - a.errorRate).slice(0, limit);
}

function wordsWith(id: string, words: ReadonlyArray<string>): string[] {
  return words.filter((word) => word.includes(id));
}

/**
 * Builds a drill of about 60% weak spot, 20% review and 20% broad coverage.
 * With no usable weak spot yet it returns a broad warm up instead.
 */
export function buildDrill(
  profile: SkillProfile,
  nowMs: number,
  wordCount: number,
  seed: number,
  words: ReadonlyArray<string> = WORDS,
): DrillPlan {
  const usable = rankTargets(profile, nowMs, 12).filter(
    (target) => wordsWith(target.id, words).length >= MIN_WORDS,
  );
  const focus = usable[0] ?? null;
  const review = usable.slice(1, 3);

  const focusPool = focus ? wordsWith(focus.id, words) : [];
  const reviewPool = review.flatMap((target) => wordsWith(target.id, words));
  const focusCount = focus ? Math.round(wordCount * 0.6) : 0;
  const reviewCount = reviewPool.length > 0 ? Math.round(wordCount * 0.2) : 0;

  const random = createRandom(seed);
  const slots: ReadonlyArray<string>[] = [];
  for (let slot = 0; slot < wordCount; slot++) {
    slots.push(
      slot < focusCount ? focusPool : slot < focusCount + reviewCount ? reviewPool : words,
    );
  }
  // Shuffle so the weak spot is spread through the drill, not bunched up.
  for (let index = slots.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    const held = slots[index];
    const swapped = slots[other];
    if (held && swapped) {
      slots[index] = swapped;
      slots[other] = held;
    }
  }

  const chosen: string[] = [];
  for (const pool of slots) {
    let word = pool[Math.floor(random() * pool.length)] ?? "";
    for (let tries = 0; tries < 8 && word === chosen[chosen.length - 1]; tries++) {
      word = pool[Math.floor(random() * pool.length)] ?? "";
    }
    chosen.push(word);
  }
  return { text: chosen.join(" "), focus, review };
}
