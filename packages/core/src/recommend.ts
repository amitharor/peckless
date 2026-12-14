import { createRandom, WORDS } from "./corpus.js";
import {
  estimate,
  PRIOR_FAILURES,
  PRIOR_SUCCESSES,
  reviewsDue,
  type SkillProfile,
} from "./skills.js";

/**
 * Chooses what to practice next and builds the drill text.
 * Every choice carries the evidence behind it, so the app can explain it.
 */

export interface Target {
  readonly kind: "key" | "pair";
  readonly id: string;
  /**
   * Why it is in the drill: it is missed too often, it is too slow, or it
   * was learned and is due for review before it fades.
   */
  readonly reason: "errors" | "speed" | "review";
  readonly attempts: number;
  readonly errors: number;
  readonly errorRate: number;
  /** Usual clean time in milliseconds, when there is one. */
  readonly cleanMs: number | null;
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
/** A key or pair is slow when it takes this much longer than the target. */
export const SLOW_MARGIN = 1.15;

/**
 * Weak spots, worst first. Thin evidence never qualifies.
 *
 * Accuracy comes before speed: anything missed too often ranks above
 * anything that is merely slow, because speed built on errors does not last.
 * With `targetMs`, keys and pairs slower than the target follow, slowest first.
 */
export function rankTargets(
  profile: SkillProfile,
  nowMs: number,
  limit = 5,
  targetMs?: number,
): Target[] {
  const missed: Target[] = [];
  const slow: Target[] = [];
  const collect = (kind: Target["kind"], table: SkillProfile["keys"]) => {
    for (const [id, stat] of Object.entries(table)) {
      // Drill builds word lists; Shift, digits and symbols are Learn's job.
      if (!/^[a-z]+$/.test(id)) continue;
      const { attempts, errors, errorRate, cleanMs } = estimate(stat, nowMs);
      if (attempts < MIN_ATTEMPTS) continue;
      const found = { kind, id, attempts, errors, errorRate, cleanMs };
      if (errors >= MIN_ERRORS && errorRate > BASELINE) missed.push({ ...found, reason: "errors" });
      else if (targetMs && cleanMs !== null && cleanMs > targetMs * SLOW_MARGIN) {
        slow.push({ ...found, reason: "speed" });
      }
    }
  };
  collect("pair", profile.pairs);
  collect("key", profile.keys);
  // Pairs were collected first, so a stable sort lets them win ties.
  missed.sort((a, b) => b.errorRate - a.errorRate);
  slow.sort((a, b) => (b.cleanMs ?? 0) - (a.cleanMs ?? 0));
  return [...missed, ...slow].slice(0, limit);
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
  targetMs?: number,
): DrillPlan {
  const usable = rankTargets(profile, nowMs, 12, targetMs).filter(
    (target) => wordsWith(target.id, words).length >= MIN_WORDS,
  );
  const focus = usable[0] ?? null;
  // Skills due for review go first, so a fixed weakness comes back before
  // it fades; then the next weak spots.
  const due: Target[] = reviewsDue(profile, nowMs, 4)
    .filter((item) => item.id !== focus?.id && wordsWith(item.id, words).length >= MIN_WORDS)
    .map((item) => {
      const stat = (item.kind === "key" ? profile.keys : profile.pairs)[item.id];
      const read = stat ? estimate(stat, nowMs) : null;
      return {
        kind: item.kind,
        id: item.id,
        reason: "review" as const,
        attempts: read?.attempts ?? 0,
        errors: read?.errors ?? 0,
        errorRate: read?.errorRate ?? 0,
        cleanMs: read?.cleanMs ?? null,
      };
    });
  const review = [...due, ...usable.slice(1)].slice(0, 3);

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

/**
 * A drill made only of the given words, such as the ones just missed. Each
 * word comes up about equally often and never twice in a row.
 */
export function buildWordDrill(
  words: ReadonlyArray<string>,
  wordCount: number,
  seed: number,
): string {
  const pool = [...new Set(words)];
  if (pool.length === 0) return "";
  const random = createRandom(seed);
  const chosen: string[] = [];
  let bag: string[] = [];
  while (chosen.length < wordCount) {
    if (bag.length === 0) {
      bag = [...pool];
      for (let index = bag.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        const held = bag[index] as string;
        bag[index] = bag[other] as string;
        bag[other] = held;
      }
    }
    const last = chosen[chosen.length - 1];
    const at = bag.findIndex((word) => word !== last);
    chosen.push(...bag.splice(Math.max(0, at), 1));
  }
  return chosen.join(" ");
}
