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
  averageModels,
  baseKey,
  chooseArm,
  createRandom,
  DRILL_ARMS,
  type DrillArm,
  emptyBandit,
  emptyModel,
  expectedMs,
  FEATURES,
  keystrokes,
  playArm,
  rewardArm,
  type SessionState,
  slipChance,
  type TypistModel,
  trainModel,
} from "../packages/core/src/index.js";
import { makeTypist, type Typist, typeRun } from "./simulate.js";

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
  const base = (results["Your average"]?.[runs] ?? []).map(pick);
  const own = (results[name]?.[runs] ?? []).map(pick);
  const liftOf = (picked: ReadonlyArray<number>) =>
    1 - mean(picked.map((i) => own[i] ?? 0)) / mean(picked.map((i) => base[i] ?? 0));
  const all = own.map((_, i) => i);
  // A 90% interval from resampling typists, so the spread between typists
  // shows instead of one average hiding it.
  const { low, high } = interval(all.length, liftOf, 7);
  return { value: mean(own), lift: liftOf(all), low, high };
};

/** A seeded percentile bootstrap over `n` units, 2,000 resamples, 90%. */
function interval(n: number, statistic: (picked: ReadonlyArray<number>) => number, seed: number) {
  const random = createRandom(seed);
  const draws = Array.from({ length: 2000 }, () =>
    statistic(Array.from({ length: n }, () => Math.floor(random() * n))),
  ).sort((a, b) => a - b);
  return { low: draws[100] ?? 0, high: draws[1899] ?? 0 };
}

// 1b. How soon does a model beat your own average on runs it hasn't seen?
// The app's rule: a side counts once it predicts at least 1% better than
// your averages. Measured here on the held out runs after each run.
const MAX_RUNS = TRAIN_RUNS;
const firstUseful = (prior: boolean, side: "slipLoss" | "timeError") =>
  runsOf.map((runs, who) => {
    const test = runs.slice(TRAIN_RUNS).flatMap(rows);
    let model = prior
      ? emptyModel(averageModels(fullModels.filter((_, other) => other !== who)))
      : emptyModel();
    for (let count = 1; count <= MAX_RUNS; count++) {
      model = train(model, runs.slice(count - 1, count));
      const trainRows = runs.slice(0, count).flatMap(rows);
      const rate = (trainRows.filter((row) => row.slipped).length + 1) / (trainRows.length + 2);
      const timed = trainRows.filter((row) => row.gapMs !== null);
      const meanLog = mean(timed.map((row) => Math.log(row.gapMs ?? 1)));
      const base = score(
        test,
        () => rate,
        () => meanLog,
      );
      const current = model;
      const own = score(
        test,
        (row) => slipChance(current, row.x),
        (row) => Math.log(expectedMs(current, row.x)),
      );
      if (1 - own[side] / base[side] >= 0.01) return count;
    }
    return null;
  });
const coldSlips = firstUseful(false, "slipLoss");
const warmSlips = firstUseful(true, "slipLoss");
const coldTime = firstUseful(false, "timeError");
const warmTime = firstUseful(true, "timeError");
const medianOf = (values: ReadonlyArray<number | null>) => {
  // Typists who never get there sort last, as if at run MAX_RUNS + 1.
  const sorted = values.map((v) => v ?? MAX_RUNS + 1).sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2
    ? (sorted[Math.floor(mid)] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};
const reached = (values: ReadonlyArray<number | null>, by: number) =>
  values.filter((v) => v !== null && v <= by).length;

// 1c. What the slip model leans on: switch one habit off at prediction time
// and see how much worse the Brier score gets on the unseen runs. This is
// reliance, not cause, and not what retraining without it would give.
const brier = (model: TypistModel, test: ReadonlyArray<Row>, off: number) =>
  mean(
    test.map((row) => {
      const x = off > 0 ? row.x.map((value, i) => (i === off ? 0 : value)) : row.x;
      return (slipChance(model, x) - Number(row.slipped)) ** 2;
    }),
  );
const tests = runsOf.map((runs) => runs.slice(TRAIN_RUNS).flatMap(rows));
const fullBrier = fullModels.map((model, who) => brier(model, tests[who] ?? [], 0));
const leaning = FEATURES.slice(1).map((feature, at) => {
  const index = at + 1;
  const masked = fullModels.map((model, who) => brier(model, tests[who] ?? [], index));
  const used = tests.reduce(
    (sum, test) => sum + test.filter((row) => (row.x[index] ?? 0) !== 0).length,
    0,
  );
  const change = (picked: ReadonlyArray<number>) =>
    mean(picked.map((i) => masked[i] ?? 0)) / mean(picked.map((i) => fullBrier[i] ?? 0)) - 1;
  const all = masked.map((_, i) => i);
  return {
    label: feature.label,
    used,
    change: change(all),
    ...interval(all.length, change, 21 + index),
  };
});

// 2. Choosing drills: regret of the bandit against picking at random.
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
const spread = (values: ReadonlyArray<number>, digits: number, seed: number) => {
  const { low, high } = interval(
    values.length,
    (picked) => mean(picked.map((i) => values[i] ?? 0)),
    seed,
  );
  return `${mean(values).toFixed(digits)} (${low.toFixed(digits)} to ${high.toFixed(digits)})`;
};

// The report.
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const pct2 = (value: number) => `${(Math.abs(value) < 5e-5 ? 0 : value * 100).toFixed(2)}%`;
const range = (r: { lift: number; low: number; high: number }) =>
  name0(r) ? "baseline" : `${pct(r.lift)} (${pct(r.low)} to ${pct(r.high)})`;
const name0 = (r: { lift: number; low: number; high: number }) =>
  r.lift === 0 && r.low === 0 && r.high === 0;
const line = (name: string) =>
  [EARLY_RUNS, TRAIN_RUNS]
    .map((runs) => {
      const slip = relative(name, runs, (s) => s.slipLoss);
      const time = relative(name, runs, (s) => s.timeError);
      return `${slip.value.toFixed(4)}, ${range(slip)} | ${time.value.toFixed(4)}, ${range(time)}`;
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
Lower is better. The percentage is the improvement over your own average,
with a 90% interval from resampling the ${TYPISTS} typists.

| Predictor | Slip, after ${EARLY_RUNS} runs | Time, after ${EARLY_RUNS} runs | Slip, after ${TRAIN_RUNS} runs | Time, after ${TRAIN_RUNS} runs |
| --- | --- | --- | --- | --- |
${["Your average", "Per key counts", "Typing model", "Typing model + prior"].map((name) => `| ${name} | ${line(name)} |`).join("\n")}

## 2. How soon a model is useful

The number of runs before a model first predicts the unseen runs at least
1% better than your own average, the bar each side of the model has to
clear in the app before it shows anything. Typists who never clear it by
run ${MAX_RUNS} count as run ${MAX_RUNS + 1} in the median.

| Model | Slips: median runs | Slips: by run 3 | Time: median runs | Time: by run 3 |
| --- | --- | --- | --- | --- |
| Typing model | ${medianOf(coldSlips)} | ${reached(coldSlips, 3)} of ${TYPISTS} | ${medianOf(coldTime)} | ${reached(coldTime, 3)} of ${TYPISTS} |
| Typing model + prior | ${medianOf(warmSlips)} | ${reached(warmSlips, 3)} of ${TYPISTS} | ${medianOf(warmTime)} | ${reached(warmTime, 3)} of ${TYPISTS} |

## 3. What the slip model leans on

Each habit switched off in turn when predicting the unseen runs, with the
model left as trained. The change is in the Brier score (mean squared error
of the slip chance; the full model scores ${mean(fullBrier).toFixed(4)}), so
positive means the predictions got worse without it. In brackets, a 90%
interval from resampling the typists. This measures how much the model
relies on a habit, not whether the habit causes slips.

| Habit switched off | Keys it applies to | Brier change |
| --- | --- | --- |
${[...leaning]
  .sort((a, b) => b.change - a.change)
  .map(
    (row) =>
      `| ${row.label} | ${row.used} | ${row.used === 0 ? "never seen" : `${pct2(row.change)} (${pct2(row.low)} to ${pct2(row.high)})${row.low > 0 ? "" : ", not clear"}`} |`,
  )
  .join("\n")}

Simulated Flow runs are lowercase words, so capitals and symbols never come
up. A habit can look unused here when another one carries the same
information, since the model was trained with both.

## 4. Choosing the kind of drill

${thompson.length} simulated typists, each with a hidden best kind of drill and noisy
rewards, over ${ROUNDS} drills. In brackets, a 90% interval from resampling them.

| Policy | Mean regret | Best drill in the last 50 |
| --- | --- | --- |
| Random choice | ${spread(
  uniform.map((r) => r.lost),
  1,
  11,
)} | ${spread(
  uniform.map((r) => r.bestLate * 100),
  1,
  12,
)}% |
| Thompson sampling | ${spread(
  thompson.map((r) => r.lost),
  1,
  13,
)} | ${spread(
  thompson.map((r) => r.bestLate * 100),
  1,
  14,
)}% |

## What this does not show

These are simulated typists, and the simulator makes keystrokes with the
same kind of relationships the models assume: effects that add up on the
log odds and log time scales. So the numbers show the methods recover
habits that are really there and beat the simple alternatives when the
world works that way. They don't prove real typists do. Two things would:
the same comparison on real runs from typists who opt in, split by date so
the model is always tested on later runs, and a test of whether model
chosen drills make the next Flow run faster. Neither has been done yet.
`;

console.log(report);
const out = fileURLToPath(new URL("../docs/experiment.md", import.meta.url));
writeFileSync(out, report);
// Format it the way the repository does, so a rerun leaves no diff.
execFileSync("pnpm", ["exec", "biome", "format", "--write", out], { stdio: "ignore" });
