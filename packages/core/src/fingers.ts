import { FINGER_ORDER } from "./analysis.js";
import { fingerFor, keyPosition } from "./layout.js";
import { estimate, type SkillProfile } from "./skills.js";

/**
 * Which fingers you really use, read from timing alone.
 *
 * A finger can't press two keys at once, so when one finger types both keys
 * of a pair it has to travel, and the pair is slow; when two fingers share
 * the work, the second can get ready during the first. So the pairs that
 * are slow, and how slow they are for the distance, give away which keys
 * share a finger, without seeing your hands.
 *
 * The method: start from the touch typing finger map, fit a small model of
 * log pair time (same finger, same finger times distance, same hand,
 * distance), then move one key at a time to whichever finger group explains
 * the timings best (iterated conditional modes, a hard form of EM), paying
 * a BIC style penalty for every key moved away from the touch typing map.
 * Keys only move when the evidence clearly says so.
 *
 * The groups are found from timing, so they say which keys share a finger,
 * not which finger it is. They start from the touch typing fingers, so a
 * group keeps its name unless keys leave it.
 */

const KEYS = "abcdefghijklmnopqrstuvwxyz";
/** A pair needs this many clean tries before its time is used. */
const MIN_PAIR = 5;
/** Below this many usable pairs, there is not enough to say anything. */
export const MIN_PAIRS_FOR_FINGERS = 60;
const MAX_ROUNDS = 12;

const standardGroup = (key: string) =>
  FINGER_ORDER.indexOf(fingerFor(key) as (typeof FINGER_ORDER)[number]);
const handOf = (group: number) => (group < 4 ? 0 : 1);

interface Pair {
  readonly a: string;
  readonly b: string;
  readonly logMs: number;
  readonly weight: number;
  readonly distance: number;
}

function distance(a: string, b: string): number {
  const p = keyPosition(a);
  const q = keyPosition(b);
  if (!p || !q) return 0;
  return Math.hypot(p.column - q.column, p.row - q.row);
}

function features(pair: Pair, map: ReadonlyMap<string, number>): number[] {
  const ga = map.get(pair.a) ?? 0;
  const gb = map.get(pair.b) ?? 0;
  const same = ga === gb ? 1 : 0;
  const hand = !same && handOf(ga) === handOf(gb) ? 1 : 0;
  return [1, same, same * pair.distance, hand, pair.distance];
}

/** Weighted least squares by the normal equations, with a touch of ridge. */
function fitTimes(pairs: ReadonlyArray<Pair>, map: ReadonlyMap<string, number>) {
  const size = 5;
  const xtx = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const xty = new Array<number>(size).fill(0);
  for (const pair of pairs) {
    const x = features(pair, map);
    for (let i = 0; i < size; i++) {
      xty[i] = (xty[i] ?? 0) + pair.weight * (x[i] ?? 0) * pair.logMs;
      const row = xtx[i] ?? [];
      for (let j = 0; j < size; j++)
        row[j] = (row[j] ?? 0) + pair.weight * (x[i] ?? 0) * (x[j] ?? 0);
    }
  }
  for (let i = 1; i < size; i++) {
    const row = xtx[i] ?? [];
    row[i] = (row[i] ?? 0) + 1e-3;
  }
  return solve(xtx, xty);
}

/** Gaussian elimination with partial pivoting; small and dense. */
function solve(matrix: number[][], vector: number[]): number[] {
  const n = vector.length;
  const a = matrix.map((row, index) => [...row, vector[index] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row]?.[col] ?? 0) > Math.abs(a[pivot]?.[col] ?? 0)) pivot = row;
    }
    [a[col], a[pivot]] = [a[pivot] ?? [], a[col] ?? []];
    const lead = a[col]?.[col] ?? 0;
    if (Math.abs(lead) < 1e-12) continue;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = (a[row]?.[col] ?? 0) / lead;
      for (let k = col; k <= n; k++) {
        const target = a[row] ?? [];
        target[k] = (target[k] ?? 0) - factor * (a[col]?.[k] ?? 0);
      }
    }
  }
  return a.map((row, index) => {
    const lead = row[index] ?? 0;
    return Math.abs(lead) < 1e-12 ? 0 : (row[n] ?? 0) / lead;
  });
}

function sse(pairs: ReadonlyArray<Pair>, map: ReadonlyMap<string, number>, w: number[]) {
  let total = 0;
  for (const pair of pairs) {
    const x = features(pair, map);
    const guess = x.reduce((sum, value, index) => sum + value * (w[index] ?? 0), 0);
    total += pair.weight * (pair.logMs - guess) ** 2;
  }
  return total;
}

export interface FingerMap {
  /** Usable letter pairs the reading is based on. */
  readonly pairs: number;
  /** Each letter's finger group, 0 to 7, left pinky to right pinky. */
  readonly groups: Readonly<Record<string, number>>;
  /** Letters that moved away from their touch typing finger. */
  readonly moved: ReadonlyArray<{ key: string; from: number; to: number }>;
  /** How many of the eight finger groups type anything. */
  readonly fingersUsed: number;
  /** How much a same finger pair costs under the touch typing map. */
  readonly sameFingerCost: number;
  /** How much better the found map explains your timings, as a log likelihood ratio. */
  readonly evidence: number;
  /**
   * Whether each pinky seems to type its own keys: false when its keys move
   * to another finger, null when none of them have been typed enough.
   */
  readonly pinkies: { readonly left: boolean | null; readonly right: boolean | null };
  readonly verdict: "touch" | "mixed" | "not-yet";
}

const STABILITY_ROUNDS = 10;

const sameAs = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((item) => b.has(item));

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Order of preference, index first (0), then middle, ring and pinky. */
const STRENGTH = [3, 2, 1, 0, 0, 1, 2, 3];

/**
 * Names each found group after a real finger: the strongest finger among
 * the keys it holds, because nobody reaches for the pinky to cover the
 * index finger's keys. Two groups can end up with the same name when the
 * timing splits one finger's keys; that is still one finger.
 */
function relabel(
  map: ReadonlyMap<string, number>,
  standard: ReadonlyMap<string, number>,
): Map<string, number> {
  const members = new Map<number, string[]>();
  for (const [key, group] of map) members.set(group, [...(members.get(group) ?? []), key]);
  const names = new Map<number, number>();
  for (const [group, keys] of members) {
    const strongest = [...new Set(keys.map((key) => standard.get(key) ?? 0))].sort(
      (a, b) => (STRENGTH[a] ?? 0) - (STRENGTH[b] ?? 0),
    )[0];
    names.set(group, strongest ?? group);
  }
  return new Map([...map].map(([key, group]) => [key, names.get(group) ?? group]));
}

/** Moves keys between finger groups while that explains the timings better. */
function search(
  pairs: ReadonlyArray<Pair>,
  standard: ReadonlyMap<string, number>,
  seen: ReadonlySet<string>,
) {
  const map = new Map(standard);
  let weights = fitTimes(pairs, map);
  const standardWeights = weights;
  const totalWeight = pairs.reduce((sum, pair) => sum + pair.weight, 0);
  // The noise level under the touch typing map sets the scale for everything.
  const variance = Math.max(1e-4, sse(pairs, standard, weights) / Math.max(1, totalWeight));
  const penalty = 2 * Math.log(Math.max(2, pairs.length));
  const cost = (candidate: ReadonlyMap<string, number>, w: number[]) =>
    sse(pairs, candidate, w) / variance +
    penalty * [...candidate].filter(([key, group]) => standard.get(key) !== group).length;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let changed = false;
    for (const key of [...seen].sort()) {
      const current = map.get(key) ?? 0;
      let best = current;
      let bestCost = cost(map, weights);
      for (let group = 0; group < 8; group++) {
        if (group === current) continue;
        map.set(key, group);
        const value = cost(map, weights);
        if (value < bestCost - 1e-9) {
          best = group;
          bestCost = value;
        }
      }
      map.set(key, best);
      if (best !== current) changed = true;
    }
    // Single moves can't merge two whole fingers at once, which is exactly
    // what happens when one finger does another's job. So try every merge
    // of two fingers on the same hand, and keep the best one that helps.
    let bestMerge: Map<string, number> | null = null;
    let bestMergeCost = cost(map, weights);
    for (let from = 0; from < 8; from++) {
      for (let to = 0; to < 8; to++) {
        if (from === to || handOf(from) !== handOf(to)) continue;
        const keys = [...map].filter(([, group]) => group === from);
        if (keys.length === 0) continue;
        const merged = new Map(map);
        for (const [key] of keys) merged.set(key, to);
        const w = fitTimes(pairs, merged);
        const value = cost(merged, w);
        if (value < bestMergeCost - 1e-9) {
          bestMerge = merged;
          bestMergeCost = value;
        }
      }
    }
    if (bestMerge) {
      for (const [key, group] of bestMerge) map.set(key, group);
      changed = true;
    }
    weights = fitTimes(pairs, map);
    if (!changed) break;
  }
  return { map, standardWeights, variance };
}

/** Reads which keys share a finger from the pair timings in a skill profile. */
export function fingerMap(profile: SkillProfile, nowMs: number): FingerMap | null {
  const pairs: Pair[] = [];
  for (const [id, stat] of Object.entries(profile.pairs)) {
    const [a, b] = [id[0] ?? "", id[1] ?? ""];
    if (id.length !== 2 || a === b || !KEYS.includes(a) || !KEYS.includes(b)) continue;
    // Prefer the mean of log times over every clean try; older profiles
    // only have the running average.
    const timed = stat.timed ?? 0;
    const { attempts, cleanMs } = estimate(stat, nowMs);
    const logMs =
      timed >= MIN_PAIR && stat.logSum !== undefined
        ? stat.logSum / timed
        : cleanMs !== null && cleanMs > 0
          ? Math.log(cleanMs)
          : null;
    const count = timed >= MIN_PAIR ? timed : attempts;
    if (logMs === null || count < MIN_PAIR) continue;
    pairs.push({ a, b, logMs, weight: Math.min(count, 30), distance: distance(a, b) });
  }
  if (pairs.length < MIN_PAIRS_FOR_FINGERS) return null;

  const standard = new Map([...KEYS].map((key) => [key, standardGroup(key)]));
  const seen = new Set(pairs.flatMap((pair) => [pair.a, pair.b]));
  const full = search(pairs, standard, seen);
  // Stability: a key only counts as moved if it moves the same way in most
  // bootstrap resamples of the pairs. Moves that come from noise don't repeat.
  const random = seededRandom(pairs.length);
  // Group names are arbitrary (merging A into B or B into A is the same
  // finding), so resamples are compared by who shares a finger with whom.
  const partners = (assignment: ReadonlyMap<string, number>, key: string) =>
    new Set(
      [...seen].filter((other) => other !== key && assignment.get(other) === assignment.get(key)),
    );
  const votes = new Map<string, number>();
  for (let round = 0; round < STABILITY_ROUNDS; round++) {
    const resample = pairs.map(() => pairs[Math.floor(random() * pairs.length)] as Pair);
    const sample = search(resample, standard, seen);
    for (const key of seen) {
      if (
        full.map.get(key) === standard.get(key) &&
        sameAs(partners(full.map, key), partners(standard, key))
      )
        continue;
      const mine = partners(full.map, key);
      const theirs = partners(sample.map, key);
      const both = [...mine].filter((other) => theirs.has(other)).length;
      const either = new Set([...mine, ...theirs]).size;
      if (either === 0 || both / either >= 0.5) votes.set(key, (votes.get(key) ?? 0) + 1);
    }
  }
  const kept = new Map(standard);
  for (const [key, group] of full.map) {
    if ((votes.get(key) ?? 0) >= STABILITY_ROUNDS * 0.6) kept.set(key, group);
  }
  const map = relabel(kept, standard);
  const weights = fitTimes(pairs, map);
  const standardWeights = full.standardWeights;
  const variance = full.variance;

  const moved = [...map]
    .filter(([key, group]) => seen.has(key) && standard.get(key) !== group)
    .map(([key, to]) => ({ key, from: standard.get(key) ?? 0, to }));
  const used = new Set([...map].filter(([key]) => seen.has(key)).map(([, group]) => group));
  // How much evidence each key has: the weight of the pairs it is in.
  const keyWeight = new Map<string, number>();
  for (const pair of pairs) {
    keyWeight.set(pair.a, (keyWeight.get(pair.a) ?? 0) + pair.weight);
    keyWeight.set(pair.b, (keyWeight.get(pair.b) ?? 0) + pair.weight);
  }
  // A pinky is in use when most of the evidence on its keys still says so.
  const pinkyInUse = (group: number) => {
    const keys = [...seen].filter((key) => standard.get(key) === group);
    const total = keys.reduce((sum, key) => sum + (keyWeight.get(key) ?? 0), 0);
    if (total === 0) return null;
    const kept = keys
      .filter((key) => map.get(key) === group)
      .reduce((sum, key) => sum + (keyWeight.get(key) ?? 0), 0);
    return kept / total >= 0.5;
  };
  const pinkies = { left: pinkyInUse(0), right: pinkyInUse(7) };
  const evidence =
    (sse(pairs, standard, standardWeights) - sse(pairs, map, weights)) / (2 * variance);
  return {
    pairs: pairs.length,
    groups: Object.fromEntries([...map].filter(([key]) => seen.has(key))),
    moved,
    fingersUsed: used.size,
    sameFingerCost: Math.exp(standardWeights[1] ?? 0),
    evidence,
    pinkies,
    verdict:
      moved.length <= 1 && pinkies.left !== false && pinkies.right !== false
        ? "touch"
        : moved.length <= 6
          ? "mixed"
          : "not-yet",
  };
}

/**
 * Words that use the keys typed with the wrong finger, most of those keys
 * first, for a drill that retrains them.
 */
export function fingerDrillWords(
  read: FingerMap,
  words: ReadonlyArray<string>,
  count: number,
): string[] {
  const keys = new Set(read.moved.map((move) => move.key));
  if (keys.size === 0) return [];
  return [...new Set(words)]
    .map((word) => ({ word, hits: [...word].filter((char) => keys.has(char)).length }))
    .filter((item) => item.hits > 0 && item.word.length >= 3)
    .sort((a, b) => b.hits / b.word.length - a.hits / a.word.length)
    .slice(0, Math.max(count, 12))
    .map((item) => item.word);
}
