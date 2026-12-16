/**
 * Switching devices. The refit learns from keys kept on the device, and a
 * device drops its keys when the model has learned elsewhere since
 * (packages/core/src/refit.ts). So a typist who switches devices often gets
 * the refit less, or never. This measures what that costs.
 *
 *   pnpm research:devices    # rewrites docs/devices.md
 *
 * Each simulated typist practises on two devices, switching every k runs,
 * and the model syncs between runs. Seeded, so the same commit gives the
 * same report.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createRandom,
  emptyModel,
  expectedMs,
  FEATURES,
  learnRun,
  makeTypist,
  modelQuality,
  type Recent,
  type SessionState,
  slipChance,
  startRecent,
  type Typist,
  type TypistModel,
  trainModel,
  typeRun,
} from "../packages/core/src/index.js";
import { type Row, rows } from "./learners.js";

const TYPISTS = 40;
const TRAIN = 60;
const TEST = 5;
const BEFORE = 30;
const AFTER = 30;
const HABIT = FEATURES.findIndex((feature) => feature.id === "sameFinger");

/** How often the typist switches device; null is never. */
const SCENARIOS: ReadonlyArray<readonly [string, number | null]> = [
  ["One device", null],
  ["Switching every 30 runs", 30],
  ["Switching every 10 runs", 10],
  ["Switching every 5 runs", 5],
  ["Switching every run", 1],
];

const mean = (values: ReadonlyArray<number>) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
const median = (values: ReadonlyArray<number>) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};
const clamp = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
const logLoss = (p: number, y: boolean) => -(y ? Math.log(clamp(p)) : Math.log(1 - clamp(p)));

/** A seeded percentile bootstrap of a mean over typists, 2,000 resamples, 90%. */
function interval(values: ReadonlyArray<number>, seed: number) {
  const random = createRandom(seed);
  const n = values.length;
  const draws = Array.from({ length: 2000 }, () =>
    mean(Array.from({ length: n }, () => values[Math.floor(random() * n)] ?? 0)),
  ).sort((a, b) => a - b);
  return { low: draws[100] ?? 0, high: draws[1899] ?? 0 };
}

/**
 * Two devices sharing one synced model, each keeping its own keys.
 * Returns what happened after every run.
 */
function practise(sessions: ReadonlyArray<SessionState>, every: number | null) {
  let model: TypistModel = emptyModel();
  const kept: Recent[] = [startRecent(model), startRecent(model)];
  const after: { model: TypistModel; refit: boolean }[] = [];
  sessions.forEach((session, at) => {
    const device = every === null ? 0 : Math.floor(at / every) % 2;
    const keyByKey = trainModel(model, session);
    const next = learnRun(model, kept[device] as Recent, session);
    kept[device] = next.recent;
    model = next.model;
    const refit = next.model.slip.w.some((w, i) => w !== keyByKey.slip.w[i]);
    after.push({ model, refit });
  });
  return after;
}

function improvement(model: TypistModel, seen: ReadonlyArray<Row>, test: ReadonlyArray<Row>) {
  const rate = (seen.filter((row) => row.slipped).length + 1) / (seen.length + 2);
  const timedSeen = seen.filter((row) => row.gapMs !== null);
  const average = mean(timedSeen.map((row) => Math.log(row.gapMs ?? 1)));
  const timed = test.filter((row) => row.gapMs !== null);
  const slipModel = mean(test.map((row) => logLoss(slipChance(model, row.x), row.slipped)));
  const slipBase = mean(test.map((row) => logLoss(rate, row.slipped)));
  const timeModel = mean(
    timed.map((row) => (Math.log(expectedMs(model, row.x)) - Math.log(row.gapMs ?? 1)) ** 2),
  );
  const timeBase = mean(timed.map((row) => (average - Math.log(row.gapMs ?? 1)) ** 2));
  return { slip: 1 - slipModel / slipBase, time: 1 - timeModel / timeBase };
}

const typists: Typist[] = Array.from({ length: TYPISTS }, (_, id) => makeTypist(id));
const fixed = (typist: Typist): Typist => ({
  ...typist,
  slipEffects: typist.slipEffects.map((w, i) => (i === HABIT ? 0 : w)),
});

const results = SCENARIOS.map(([name, every], index) => {
  const slip: number[] = [];
  const time: number[] = [];
  const refits: number[] = [];
  const shown: (number | null)[] = [];
  const habitAtFix: number[] = [];
  const habitAfter: number[][] = Array.from({ length: AFTER }, () => []);
  for (const typist of typists) {
    const sessions = Array.from({ length: TRAIN }, (_, run) => typeRun(typist, run + 1));
    const test = Array.from({ length: TEST }, (_, run) => typeRun(typist, 1000 + run)).flatMap(
      rows,
    );
    const history = practise(sessions, every);
    const last = history[history.length - 1]?.model ?? emptyModel();
    const score = improvement(last, sessions.flatMap(rows), test);
    slip.push(score.slip);
    time.push(score.time);
    refits.push(history.filter((step) => step.refit).length / history.length);
    const first = history.findIndex((step) => modelQuality(step.model).slipsTrusted);
    shown.push(first < 0 ? null : first + 1);

    // A habit fixed after BEFORE runs: how fast does the learned effect fade?
    const drift = [
      ...Array.from({ length: BEFORE }, (_, run) => typeRun(typist, 500 + run)),
      ...Array.from({ length: AFTER }, (_, run) => typeRun(fixed(typist), 600 + run)),
    ];
    const learned = practise(drift, every).map((step) => step.model.slip.w[HABIT] ?? 0);
    habitAtFix.push(learned[BEFORE - 1] ?? 0);
    for (let run = 0; run < AFTER; run++) habitAfter[run]?.push(learned[BEFORE + run] ?? 0);
  }
  const atFix = median(habitAtFix);
  const halved = habitAfter.findIndex((values) => median(values) <= atFix / 2);
  const shownRuns = shown.filter((value): value is number => value !== null);
  return {
    name,
    slip: { value: mean(slip), ...interval(slip, 11 + index) },
    time: { value: mean(time), ...interval(time, 31 + index) },
    refits: mean(refits),
    shownMedian: shownRuns.length > TYPISTS / 2 ? median(shown.map((v) => v ?? Infinity)) : null,
    never: shown.length - shownRuns.length,
    oddsAtFix: Math.exp(atFix),
    halved: halved < 0 ? null : halved + 1,
  };
});

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const range = (r: { value: number; low: number; high: number }) =>
  `${pct(r.value)} (${pct(r.low)} to ${pct(r.high)})`;

const report = `# Switching devices

Generated by \`pnpm research:devices\` (research/devices.ts) from seeded
simulations through the app's own code. Not part of CI; rerun it after a
change to the refit.

The refit learns from keys kept on the device, and they never sync. When
the model has learned on the other device since this one last practised,
this device's keys no longer describe the model, so it drops them and
learns key by key until it has a window of its own (30 runs). This
measures what that costs a typist who switches.

Each of ${TYPISTS} simulated typists practises ${TRAIN} runs on two devices, switching
every k runs, with the model synced between runs. That is the best case
for syncing: practice offline on both devices at once, then a sync, is
not simulated.

- **Better than your average:** how much better the model predicts ${TEST}
  unseen runs than the typist's own averages, after all ${TRAIN} runs, as in
  [experiment.md](experiment.md) section 1. Mean over typists, 90% interval.
- **Runs refit:** the share of runs after which the refit ran.
- **Slips shown after:** the median run at which the app first shows slip
  habits; "never" counts typists who don't reach it within ${TRAIN} runs.
- **A fixed habit:** a separate ${BEFORE + AFTER} runs per typist, fixing one habit
  (${FEATURES[HABIT]?.label ?? ""}) after ${BEFORE}. "Odds" is the median learned odds at the
  fix, and "halved in" how many runs after the fix the median learned
  effect takes to fall to half.

| Practice | Slips, better than your average | Key times, better than your average | Runs refit | Slips shown after | Never shown | Odds at the fix | Halved in |
| --- | --- | --- | --- | --- | --- | --- | --- |
${results
  .map(
    (row) =>
      `| ${row.name} | ${range(row.slip)} | ${range(row.time)} | ${pct(row.refits)} | ${row.shownMedian === null ? `not by run ${TRAIN}` : `run ${row.shownMedian}`} | ${row.never} of ${TYPISTS} | ${row.oddsAtFix.toFixed(2)} | ${row.halved === null ? `not in ${AFTER} runs` : `${row.halved} runs`} |`,
  )
  .join("\n")}
`;

console.log(report);
const out = fileURLToPath(new URL("../docs/devices.md", import.meta.url));
writeFileSync(out, report);
execFileSync("pnpm", ["exec", "biome", "format", "--write", out], { stdio: "ignore" });
