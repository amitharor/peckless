/**
 * When a habit goes away. Each simulated typist types 20 runs with their
 * habits, then fixes one, pairs like ed, un, ki and ft stop costing them
 * slips, and types 20 more. The same typist without the fix is the control.
 * Each way of learning is followed run by run: how fast the habit it learned
 * fades after the fix, how much it wobbles when nothing changed, and how
 * well it predicts five later runs either way.
 */
import {
  emptyModel,
  FEATURES,
  learnRun,
  makeTypist,
  type SessionState,
  slipChance,
  startRecent,
  type Typist,
  typeRun,
} from "../packages/core/src/index.js";
import { batchLinear, Online, type Predictor, type Row, rows } from "./learners.js";

const SIZE = FEATURES.length;
const HABIT = FEATURES.findIndex((feature) => feature.id === "sameFinger");
const BEFORE = 20;
const AFTER = 20;
const TEST = 5;
const WINDOW = 10;

interface Learner {
  learn(run: ReadonlyArray<Row>, session: SessionState): void;
  weight(): number;
  predictor(): Predictor;
  restarts(): number;
}

const online = (model: Online): Learner => ({
  learn: (run) => model.learnAll(run),
  weight: () => model.slipW[HABIT] ?? 0,
  predictor: () => model,
  restarts: () => model.restarts.length,
});

/** The app: each run's keys learned one at a time, then a refit on the recent runs. */
function app(): Learner {
  let state: ReturnType<typeof learnRun> = {
    model: emptyModel(),
    recent: startRecent(emptyModel()),
  };
  return {
    learn(_run, session) {
      state = learnRun(state.model, state.recent, session);
    },
    weight: () => state.model.slip.w[HABIT] ?? 0,
    predictor: () => ({
      slip: (x) => slipChance(state.model, x),
      logTime: (x) => state.model.time.w.reduce((sum, w, i) => sum + w * (x[i] ?? 0), 0),
    }),
    restarts: () => 0,
  };
}

/** Fitted again after every run on the last few runs only. */
function sliding(): Learner {
  let kept: ReadonlyArray<Row>[] = [];
  let model = new Online(SIZE);
  return {
    learn(run) {
      kept = [...kept, run].slice(-WINDOW);
      model = batchLinear(kept.flat(), SIZE, 10);
    },
    weight: () => model.slipW[HABIT] ?? 0,
    predictor: () => model,
    restarts: () => 0,
  };
}

export const WAYS: ReadonlyArray<readonly [string, () => Learner]> = [
  ["The app: key by key, then a refit on recent runs", app],
  ["Key by key only, as before the refit", () => online(new Online(SIZE))],
  [
    "A rate that never falls (0.1)",
    () => online(new Online(SIZE, { kind: "constant", rate: 0.1 })),
  ],
  [`Refit on the last ${WINDOW} runs`, sliding],
  [
    "Key by key, plus a change detector",
    () => online(new Online(SIZE, { kind: "restart", slack: 0.05, threshold: 6 })),
  ],
];

const fixed = (typist: Typist): Typist => ({
  ...typist,
  slipEffects: typist.slipEffects.map((value, i) => (i === HABIT ? 0 : value)),
});

const median = (values: ReadonlyArray<number>) =>
  [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] ?? 0;
const logLoss = (p: number, y: boolean) =>
  -(y ? Math.log(Math.max(1e-6, p)) : Math.log(Math.max(1e-6, 1 - p)));

export interface DriftRow {
  readonly name: string;
  /** Median slip odds the learner gives the habit, at the fix and 10 and 20 runs later. */
  readonly oddsAtFix: number;
  readonly odds10: number;
  readonly odds20: number;
  /** Runs after the fix until the median learned effect (log odds) halves; null if not within 20. */
  readonly halvedIn: number | null;
  /** Without the fix: the median odds at the end, and how much the learned effect wobbles run to run. */
  readonly controlOdds: number;
  readonly wobble: number;
  /** Log loss on five later runs, with the fix and without. */
  readonly lossFixed: number;
  readonly lossControl: number;
  readonly restartsFixed: number;
  readonly restartsControl: number;
}

export function drift(typists: number): { rows: DriftRow[]; truth: number } {
  const people = Array.from({ length: typists }, (_, id) => makeTypist(id));
  const truth = median(people.map((t) => Math.exp(t.slipEffects[HABIT] ?? 0)));
  const result = WAYS.map(([name, make]) => {
    const paths = { fixed: [] as number[][], control: [] as number[][] };
    const loss = { fixed: [] as number[], control: [] as number[] };
    const restarts = { fixed: 0, control: 0 };
    for (const typist of people) {
      for (const group of ["fixed", "control"] as const) {
        const learner = make();
        const path: number[] = [];
        for (let run = 1; run <= BEFORE + AFTER; run++) {
          const who = group === "fixed" && run > BEFORE ? fixed(typist) : typist;
          const session = typeRun(who, run);
          learner.learn(rows(session), session);
          path.push(learner.weight());
        }
        paths[group].push(path);
        const later = Array.from({ length: TEST }, (_, k) =>
          rows(typeRun(group === "fixed" ? fixed(typist) : typist, BEFORE + AFTER + 1 + k)),
        ).flat();
        const model = learner.predictor();
        loss[group].push(
          later.reduce((sum, row) => sum + logLoss(model.slip(row.x), row.slipped), 0) /
            later.length,
        );
        restarts[group] += learner.restarts();
      }
    }
    const at = (group: "fixed" | "control", run: number) =>
      median(paths[group].map((path) => path[run - 1] ?? 0));
    const start = at("fixed", BEFORE);
    let halvedIn: number | null = null;
    for (let run = BEFORE + 1; run <= BEFORE + AFTER; run++) {
      if (at("fixed", run) <= start / 2) {
        halvedIn = run - BEFORE;
        break;
      }
    }
    const wobble = median(
      paths.control.map((path) => {
        const late = path.slice(BEFORE);
        const centre = late.reduce((sum, w) => sum + w, 0) / late.length;
        return Math.sqrt(late.reduce((sum, w) => sum + (w - centre) ** 2, 0) / late.length);
      }),
    );
    const mean = (values: ReadonlyArray<number>) =>
      values.reduce((sum, v) => sum + v, 0) / values.length;
    return {
      name,
      oddsAtFix: Math.exp(start),
      odds10: Math.exp(at("fixed", BEFORE + 10)),
      odds20: Math.exp(at("fixed", BEFORE + AFTER)),
      halvedIn,
      controlOdds: Math.exp(at("control", BEFORE + AFTER)),
      wobble,
      lossFixed: mean(loss.fixed),
      lossControl: mean(loss.control),
      restartsFixed: restarts.fixed,
      restartsControl: restarts.control,
    };
  });
  return { rows: result, truth };
}

export const DRIFT = { BEFORE, AFTER, TEST, WINDOW, habit: FEATURES[HABIT]?.label ?? "" };
