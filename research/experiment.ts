/**
 * A reproducible experiment: does each piece of Peckless's machine learning
 * beat the simple thing it replaces, on typists whose habits are known?
 *
 *   pnpm experiment          # prints the results and rewrites docs/experiment.md
 *
 * Every number comes from seeded simulations (research/simulate.ts) run
 * through the app's own code, so the same commit always gives the same
 * table. See docs/experiment.md for the method and what it does not show.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applySession,
  averageModels,
  baseKey,
  chooseArm,
  createRandom,
  DRILL_ARMS,
  type DrillArm,
  emptyBandit,
  emptyModel,
  emptyProfile,
  expectedMs,
  fingerMap,
  keystrokes,
  playArm,
  rewardArm,
  type SessionState,
  slipChance,
  type TypistModel,
  trainModel,
} from "../packages/core/src/index.js";
import { fingerFor } from "../packages/core/src/layout.js";
import { actualFinger, makeTypist, type Typist, typeRun } from "./simulate.js";

const TYPISTS = 40;
const TRAIN_RUNS = 20;
const TEST_RUNS = 5;
const EARLY_RUNS = 3;

const clamp = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
const logLoss = (p: number, y: boolean) => -(y ? Math.log(clamp(p)) : Math.log(1 - clamp(p)));
const mean = (values: ReadonlyArray<number>) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

interface Row {
  readonly char: string;
  readonly x: ReadonlyArray<number>;
  readonly slipped: boolean;
  readonly gapMs: number | null;
}

/** Each first try of a run, with the key it was for. */
function rows(session: SessionState): Row[] {
  const strokes = keystrokes(session);
  return strokes.map((stroke, at) => ({
    ...stroke,
    char: baseKey(session.attempts[at]?.expected ?? " "),
  }));
}

const train = (model: TypistModel, runs: ReadonlyArray<SessionState>) =>
  runs.reduce((current, run) => trainModel(current, run), model);

/** The simple thing: per key counts, with the app's prior of 9 right and 1 wrong. */
function tally(runs: ReadonlyArray<SessionState>) {
  const keys = new Map<string, { tries: number; slips: number; logSum: number; timed: number }>();
  let allLog = 0;
  let allTimed = 0;
  for (const row of runs.flatMap(rows)) {
    const entry = keys.get(row.char) ?? { tries: 0, slips: 0, logSum: 0, timed: 0 };
    entry.tries += 1;
    entry.slips += row.slipped ? 1 : 0;
    if (row.gapMs !== null) {
      entry.logSum += Math.log(row.gapMs);
      entry.timed += 1;
      allLog += Math.log(row.gapMs);
      allTimed += 1;
    }
    keys.set(row.char, entry);
  }
  const global = allTimed ? allLog / allTimed : Math.log(200);
  return {
    slip: (char: string) => {
      const entry = keys.get(char);
      return ((entry?.slips ?? 0) + 1) / ((entry?.tries ?? 0) + 10);
    },
    logTime: (char: string) => {
      const entry = keys.get(char);
      return entry && entry.timed >= 3 ? entry.logSum / entry.timed : global;
    },
  };
}

interface Score {
  readonly slipLoss: number;
  readonly timeError: number;
}

function score(
  test: ReadonlyArray<Row>,
  slip: (row: Row) => number,
  logTime: (row: Row) => number,
): Score {
  const timed = test.filter((row) => row.gapMs !== null);
  return {
    slipLoss: mean(test.map((row) => logLoss(slip(row), row.slipped))),
    timeError: mean(timed.map((row) => (logTime(row) - Math.log(row.gapMs ?? 1)) ** 2)),
  };
}

// 1. Predicting slips and key times on runs the predictors never saw.
const typists: Typist[] = Array.from({ length: TYPISTS }, (_, id) => makeTypist(id));
const runsOf = typists.map((typist) =>
  Array.from({ length: TRAIN_RUNS + TEST_RUNS }, (_, run) => typeRun(typist, run + 1)),
);
const fullModels = runsOf.map((runs) => train(emptyModel(), runs.slice(0, TRAIN_RUNS)));

const results: Record<string, Record<number, Score[]>> = {};
const add = (name: string, runs: number, value: Score) => {
  const byRuns = results[name] ?? {};
  byRuns[runs] = [...(byRuns[runs] ?? []), value];
  results[name] = byRuns;
};

for (const [who, runs] of runsOf.entries()) {
  const test = runs.slice(TRAIN_RUNS).flatMap(rows);
  // The prior leaves this typist out, as it would for a new typist.
  const prior = averageModels(fullModels.filter((_, other) => other !== who));
  for (const count of [EARLY_RUNS, TRAIN_RUNS]) {
    const seen = runs.slice(0, count);
    const trainRows = seen.flatMap(rows);
    const rate = (trainRows.filter((row) => row.slipped).length + 1) / (trainRows.length + 2);
    const timed = trainRows.filter((row) => row.gapMs !== null);
    const meanLog = mean(timed.map((row) => Math.log(row.gapMs ?? 1)));
    add(
      "Your average",
      count,
      score(
        test,
        () => rate,
        () => meanLog,
      ),
    );
    const counts = tally(seen);
    add(
      "Per key counts",
      count,
      score(
        test,
        (row) => counts.slip(row.char),
        (row) => counts.logTime(row.char),
      ),
    );
    const cold = train(emptyModel(), seen);
    add(
      "Typing model",
      count,
      score(
        test,
        (row) => slipChance(cold, row.x),
        (row) => Math.log(expectedMs(cold, row.x)),
      ),
    );
    const warm = train(emptyModel(prior), seen);
    add(
      "Typing model + prior",
      count,
      score(
        test,
        (row) => slipChance(warm, row.x),
        (row) => Math.log(expectedMs(warm, row.x)),
      ),
    );
  }
}

const relative = (name: string, runs: number, pick: (score: Score) => number) => {
  const base = mean((results["Your average"]?.[runs] ?? []).map(pick));
  const value = mean((results[name]?.[runs] ?? []).map(pick));
  return { value, lift: 1 - value / base };
};

// 2. Which fingers: does the finger map find keys on the wrong finger?
let truePositives = 0;
let falsePositives = 0;
let falseNegatives = 0;
let verdictsRight = 0;
let read = 0;
const byHands: Record<Typist["hands"], { right: number; read: number }> = {
  touch: { right: 0, read: 0 },
  "no-pinky": { right: 0, read: 0 },
  "two-finger": { right: 0, read: 0 },
};
for (const [who, runs] of runsOf.entries()) {
  const typist = typists[who] as Typist;
  const profile = runs.reduce(
    (current, run, at) => applySession(current, run, at * 3_600_000),
    emptyProfile(),
  );
  const map = fingerMap(profile, runs.length * 3_600_000);
  if (!map) continue;
  read += 1;
  const found = new Set(map.moved.map((move) => move.key));
  for (const key of Object.keys(map.groups)) {
    const moved = actualFinger(typist, key) !== fingerFor(key);
    if (moved && found.has(key)) truePositives += 1;
    else if (!moved && found.has(key)) falsePositives += 1;
    else if (moved && !found.has(key)) falseNegatives += 1;
  }
  const right = (typist.hands === "touch") === (map.verdict === "touch");
  if (right) verdictsRight += 1;
  byHands[typist.hands].read += 1;
  byHands[typist.hands].right += right ? 1 : 0;
}
const precision = truePositives / Math.max(1, truePositives + falsePositives);
const recall = truePositives / Math.max(1, truePositives + falseNegatives);

// 3. Choosing drills: regret of the bandit against picking at random.
const ROUNDS = 150;
function regret(policy: "thompson" | "random", seed: number) {
  const random = createRandom(seed);
  const normal = () =>
    Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
  const truth = Object.fromEntries(DRILL_ARMS.map((arm) => [arm, 0.3 * normal()])) as Record<
    DrillArm,
    number
  >;
  const best = Math.max(...Object.values(truth));
  let bandit = emptyBandit();
  let lost = 0;
  let bestLate = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const arm =
      policy === "thompson"
        ? chooseArm(bandit, DRILL_ARMS, seed * 1000 + round)
        : (DRILL_ARMS[Math.floor(random() * DRILL_ARMS.length)] as DrillArm);
    lost += best - truth[arm];
    if (round >= ROUNDS - 50 && truth[arm] === best) bestLate += 1;
    bandit = rewardArm(playArm(bandit, arm), truth[arm] + normal());
  }
  return { lost, bestLate: bestLate / 50 };
}
const thompson = Array.from({ length: 200 }, (_, seed) => regret("thompson", seed + 1));
const uniform = Array.from({ length: 200 }, (_, seed) => regret("random", seed + 1));

// The report.
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const line = (name: string) =>
  [EARLY_RUNS, TRAIN_RUNS]
    .map((runs) => {
      const slip = relative(name, runs, (s) => s.slipLoss);
      const time = relative(name, runs, (s) => s.timeError);
      return `${slip.value.toFixed(4)} (${pct(slip.lift)}) | ${time.value.toFixed(4)} (${pct(time.lift)})`;
    })
    .join(" | ");
const handsCount = (hands: Typist["hands"]) => typists.filter((t) => t.hands === hands).length;

const report = `# Experiment: does the ML earn its place?

Generated by \`pnpm experiment\` (research/experiment.ts). Every number comes
from seeded simulations run through the app's own code, so the same commit
always gives the same table. Rerun it after changing the model.

## Setup

- **${TYPISTS} simulated typists** (research/simulate.ts), each with their own
  speed, their own effect for every habit (varied around habits most
  typists share), their own noise, and their own hands: ${handsCount("touch")} touch type,
  ${handsCount("no-pinky")} use their ring fingers for pinky keys, ${handsCount("two-finger")} use two fingers a hand.
- Each typist types **${TRAIN_RUNS + TEST_RUNS} runs of 30 seconds**. Predictors learn from
  the first ${EARLY_RUNS} (early) or ${TRAIN_RUNS} (later) and are scored on the last ${TEST_RUNS},
  which none of them saw.
- The prior for each typist is averaged from the other ${TYPISTS - 1}, as it would be
  for someone new.

## 1. Predicting slips and key times on unseen runs

Slip: mean log loss per keystroke. Time: mean squared error of log key time.
Lower is better; the percentage is the improvement over your own average.

| Predictor | Slip, after ${EARLY_RUNS} runs | Time, after ${EARLY_RUNS} runs | Slip, after ${TRAIN_RUNS} runs | Time, after ${TRAIN_RUNS} runs |
| --- | --- | --- | --- | --- |
${["Your average", "Per key counts", "Typing model", "Typing model + prior"].map((name) => `| ${name} | ${line(name)} |`).join("\n")}

## 2. Finding keys typed with the wrong finger

From timing alone, over ${read} typists with enough pairs to read:

| Measure | Result |
| --- | --- |
| Precision: keys it said were on the wrong finger, that were | ${pct(precision)} |
| Recall: keys on the wrong finger that it found | ${pct(recall)} |
| Touch typist or not, called right | ${pct(verdictsRight / Math.max(1, read))} |
${(["touch", "no-pinky", "two-finger"] as const).map((hands) => `| ... for typists who ${hands === "touch" ? "touch type" : hands === "no-pinky" ? "skip their pinkies" : "use two fingers a hand"} | ${pct(byHands[hands].right / Math.max(1, byHands[hands].read))} of ${byHands[hands].read} |`).join("\n")}

## 3. Choosing the kind of drill

${thompson.length} simulated typists, each with a hidden best kind of drill and noisy
rewards, over ${ROUNDS} drills.

| Policy | Mean regret | Best drill in the last 50 |
| --- | --- | --- |
| Random choice | ${mean(uniform.map((r) => r.lost)).toFixed(1)} | ${pct(mean(uniform.map((r) => r.bestLate)))} |
| Thompson sampling | ${mean(thompson.map((r) => r.lost)).toFixed(1)} | ${pct(mean(thompson.map((r) => r.bestLate)))} |

## What this does not show

These are simulated typists. They show the methods recover habits that are
really there and beat the simple alternatives when the world works the way
the simulator assumes; they don't prove real typists work that way. Real
data from typists who opt in is the next step.
`;

console.log(report);
const out = fileURLToPath(new URL("../docs/experiment.md", import.meta.url));
writeFileSync(out, report);
// Format it the way the repository does, so a rerun leaves no diff.
execFileSync("pnpm", ["exec", "biome", "format", "--write", out], { stdio: "ignore" });
