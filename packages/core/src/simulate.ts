import { chooseArm, DRILL_ARMS, type DrillArm, emptyBandit, playArm, rewardArm } from "./bandit.js";
import { createRandom, WORDS } from "./corpus.js";
import { fingerFor, keyPosition } from "./layout.js";
import { describe as describeKey, FEATURES } from "./model.js";
import { replaySession, type SessionEvent, type SessionState } from "./session.js";

/**
 * Simulated typists with known, hidden habits, for the experiment in
 * research/experiment.ts and the Lab page. Every typist is different: their own speed,
 * their own effect for each habit, and their own way of using their
 * fingers. Their runs are keystroke events, replayed through the app's own
 * session code, so everything downstream sees exactly what the app sees.
 */

export type Hands = "touch" | "no-pinky" | "two-finger";

export interface Typist {
  readonly id: number;
  readonly wpm: number;
  /** True effect of each feature on the log odds of a slip. */
  readonly slipEffects: ReadonlyArray<number>;
  /** True effect of each feature on log key time. */
  readonly timeEffects: ReadonlyArray<number>;
  readonly baseSlip: number;
  readonly hands: Hands;
  /** Spread of key times, as a standard deviation of log time. */
  readonly noise: number;
}

const index = (id: string) => FEATURES.findIndex((feature) => feature.id === id);

/**
 * Habits most typists share, which each typist varies around. Typing
 * studies consistently find one finger typing two keys in a row is the
 * slowest kind of transition and alternating hands the fastest; the sizes
 * here are deliberately moderate.
 */
const SHARED_SLIP: Record<string, number> = {
  sameFinger: 0.8,
  rowJump2: 0.4,
  pinky: 0.5,
  shifted: 0.4,
  afterSlip: 0.6,
  late: 0.2,
};
const SHARED_TIME: Record<string, number> = {
  sameFinger: 0.3,
  sameHand: 0.06,
  rowJump2: 0.2,
  pinky: 0.12,
  wordStart: 0.1,
  offHome: 0.05,
  early: 0.08,
};

export function makeTypist(id: number): Typist {
  const random = createRandom(7919 * (id + 1));
  const normal = () =>
    Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
  const effects = (shared: Record<string, number>, spread: number) =>
    FEATURES.map((feature, at) =>
      at === 0 ? 0 : (shared[feature.id] ?? 0) * (0.5 + random()) + spread * normal(),
    );
  const roll = random();
  return {
    id,
    wpm: 30 + random() * 50,
    slipEffects: effects(SHARED_SLIP, 0.15),
    timeEffects: effects(SHARED_TIME, 0.04),
    baseSlip: 0.01 + random() * 0.03,
    hands: roll < 0.5 ? "touch" : roll < 0.8 ? "no-pinky" : "two-finger",
    noise: 0.2 + random() * 0.15,
  };
}

/** The finger that really types a key, for this typist. */
export function actualFinger(typist: Typist, key: string): string {
  const finger = fingerFor(key) ?? "";
  if (typist.hands === "touch") return finger;
  if (typist.hands === "no-pinky") return finger.replace("pinky", "ring finger");
  // Two fingers a hand: index, and middle for everything further out.
  return finger.includes("index") ? finger : finger.replace(/pinky|ring finger/, "middle finger");
}

/** One finger typing two keys in a row has to travel; this is how far. */
function travel(typist: Typist, prev: string | undefined, char: string): number | null {
  if (prev === undefined || prev === char || prev === " " || char === " ") return null;
  if (actualFinger(typist, prev) !== actualFinger(typist, char)) return null;
  const p = keyPosition(prev);
  const q = keyPosition(char);
  return p && q ? Math.hypot(p.column - q.column, p.row - q.row) : 1;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** One 30 second Flow run by this typist. */
export function typeRun(typist: Typist, seed: number): SessionState {
  const random = createRandom(seed * 104729 + typist.id);
  const normal = () =>
    Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
  const target = Array.from(
    { length: 120 },
    () => WORDS[Math.floor(random() * WORDS.length)] ?? "the",
  ).join(" ");
  const baseMs = 60_000 / (typist.wpm * 5);
  const durationMs = 30_000;
  const events: SessionEvent[] = [];
  let at = baseMs;
  let prev: string | undefined;
  let afterSlip = false;
  const sameFinger = index("sameFinger");
  for (const char of target) {
    const x = describeKey(prev, char, { progress: at / durationMs, afterSlip });
    const distance = travel(typist, prev, char);
    // The touch typing feature for "same finger" is replaced by the truth:
    // what costs this typist is their own fingers travelling.
    const effect = (weights: ReadonlyArray<number>) =>
      x.reduce(
        (sum, value, at) => (at === sameFinger ? sum : sum + value * (weights[at] ?? 0)),
        0,
      ) + (distance === null ? 0 : (weights[sameFinger] ?? 0) * (1 + 0.2 * distance));
    const gap =
      prev === undefined
        ? 0
        : baseMs * Math.exp(effect(typist.timeEffects) + typist.noise * normal()) +
          (random() < 0.02 ? 300 + random() * 500 : 0);
    at += gap;
    if (at > baseMs + durationMs) break;
    const slipChance = sigmoid(
      Math.log(typist.baseSlip / (1 - typist.baseSlip)) + effect(typist.slipEffects),
    );
    afterSlip = false;
    if (char !== " " && random() < slipChance) {
      afterSlip = true;
      const wrong = LETTERS[Math.floor(random() * LETTERS.length)] ?? "q";
      events.push({ type: "insert", char: wrong === char ? "q" : wrong, at });
      at += 250;
      events.push({ type: "backspace", at });
      at += baseMs;
      events.push({ type: "insert", char, at });
    } else {
      events.push({ type: "insert", char, at });
    }
    prev = char;
  }
  events.push({ type: "tick", at: baseMs + durationMs + 5 });
  return replaySession({ target, durationMs }, events);
}

/**
 * What a typist's planted habits come to, in the units the app shows: how
 * many times as likely a slip is (at the typist's own base rate) and how
 * many times as long a key takes. One finger travelling is planted through
 * the typist's real fingers, so for that habit this is the effect at one
 * key of travel on the model's own reading of fingers.
 */
export function plantedEffects(typist: Typist) {
  const sameFinger = index("sameFinger");
  return FEATURES.map((feature, at) => {
    const scale = at === sameFinger ? 1.2 : 1;
    const odds = Math.exp((typist.slipEffects[at] ?? 0) * scale);
    return {
      id: feature.id,
      slipTimes: odds / (1 - typist.baseSlip + odds * typist.baseSlip),
      timeFactor: Math.exp((typist.timeEffects[at] ?? 0) * scale),
    };
  }).slice(1);
}

/**
 * One simulated typist choosing drills: each kind of drill has a hidden
 * true effect on the next Flow run, and every reward is that plus noise.
 * The policy is Thompson sampling, as in the app, or a random pick.
 */
export function simulateDrills(policy: "thompson" | "random", seed: number, rounds = 150) {
  const random = createRandom(seed);
  const normal = () =>
    Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
  const truth = Object.fromEntries(DRILL_ARMS.map((arm) => [arm, 0.3 * normal()])) as Record<
    DrillArm,
    number
  >;
  const best = Math.max(...Object.values(truth));
  let bandit = emptyBandit();
  const picks: DrillArm[] = [];
  let lost = 0;
  for (let round = 0; round < rounds; round++) {
    const arm =
      policy === "thompson"
        ? chooseArm(bandit, DRILL_ARMS, seed * 1000 + round)
        : (DRILL_ARMS[Math.floor(random() * DRILL_ARMS.length)] as DrillArm);
    picks.push(arm);
    lost += best - truth[arm];
    bandit = rewardArm(playArm(bandit, arm), truth[arm] + normal());
  }
  return { truth, best, picks, lost, bandit };
}
