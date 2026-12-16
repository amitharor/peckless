/**
 * Learners for the research only, all fitted on the same rows: the app's
 * online regressions written out so they can be varied (a feature taken
 * away, a different learning rate, a reset on change), and the heavier
 * models the app's choice is compared with. Everything is seeded, so the
 * report is the same on every run.
 */
import {
  baseKey,
  createRandom,
  keystrokes,
  type SessionState,
} from "../packages/core/src/index.js";

export interface Row {
  readonly char: string;
  readonly x: ReadonlyArray<number>;
  readonly slipped: boolean;
  readonly gapMs: number | null;
}

/** Each first try of a run, with the key it was for. */
export function rows(session: SessionState): Row[] {
  return keystrokes(session).map((stroke, at) => ({
    ...stroke,
    char: baseKey(session.attempts[at]?.expected ?? " "),
  }));
}

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const dot = (w: ReadonlyArray<number>, x: ReadonlyArray<number>) =>
  w.reduce((sum, weight, i) => sum + weight * (x[i] ?? 0), 0);

/** The app's constants, from packages/core/src/model.ts. */
export const APP = {
  rate: 0.05,
  l2: 1e-4,
  half: 2000,
  startSlip: Math.log(0.05 / 0.95),
  startTime: Math.log(220),
} as const;

/** A model that predicts both sides for a row. */
export interface Predictor {
  slip(x: ReadonlyArray<number>): number;
  logTime(x: ReadonlyArray<number>): number;
}

export type Schedule =
  /** The app: a rate that falls as it learns, 0.05 / sqrt(1 + n / 2000). */
  | { kind: "app" }
  /** A rate that never falls, so old keys fade exponentially. */
  | { kind: "constant"; rate: number }
  /**
   * The app's rate, restarted from the top when a habit's slips drift away
   * from what the model predicts for it (a two sided CUSUM per habit).
   */
  | { kind: "restart"; slack: number; threshold: number };

/**
 * The app's online logistic and linear regressions, key by key. With the
 * app schedule and no mask it gives the same weights as trainModel (the
 * experiment checks this to 1e-12 before using it).
 */
export class Online implements Predictor {
  slipW: number[];
  timeW: number[];
  slipN = 0;
  timeN = 0;
  /** Keys since the rate was last restarted. */
  private sinceReset = 0;
  private up: number[] = [];
  private down: number[] = [];
  restarts: number[] = [];
  keys = 0;

  constructor(
    readonly size: number,
    readonly schedule: Schedule = { kind: "app" },
    readonly mask: ReadonlySet<number> = new Set(),
  ) {
    this.slipW = [APP.startSlip, ...new Array<number>(size - 1).fill(0)];
    this.timeW = [APP.startTime, ...new Array<number>(size - 1).fill(0)];
  }

  private see(x: ReadonlyArray<number>) {
    return this.mask.size ? x.map((v, i) => (this.mask.has(i) ? 0 : v)) : x;
  }

  private rate(n: number) {
    if (this.schedule.kind === "constant") return this.schedule.rate;
    const since = this.schedule.kind === "restart" ? this.sinceReset : n;
    return APP.rate / Math.sqrt(1 + since / APP.half);
  }

  private step(w: number[], x: ReadonlyArray<number>, error: number, n: number) {
    const rate = this.rate(n);
    for (let i = 0; i < w.length; i++) {
      const decay = i === 0 ? 0 : APP.l2 * (w[i] ?? 0);
      w[i] = (w[i] ?? 0) - rate * (error * (x[i] ?? 0) + decay);
    }
  }

  slip(x: ReadonlyArray<number>) {
    return sigmoid(dot(this.slipW, this.see(x)));
  }

  logTime(x: ReadonlyArray<number>) {
    return dot(this.timeW, this.see(x));
  }

  learn(row: Row) {
    const x = this.see(row.x);
    const p = sigmoid(dot(this.slipW, x));
    const y = row.slipped ? 1 : 0;
    if (this.schedule.kind === "restart") this.watch(x, p - y);
    this.step(this.slipW, x, p - y, this.slipN);
    this.slipN += 1;
    if (row.gapMs !== null) {
      this.step(this.timeW, x, dot(this.timeW, x) - Math.log(row.gapMs), this.timeN);
      this.timeN += 1;
    }
    this.sinceReset += 1;
    this.keys += 1;
  }

  /** A run of over or under predicted slips on one habit restarts the rate. */
  private watch(x: ReadonlyArray<number>, residual: number) {
    if (this.schedule.kind !== "restart") return;
    const { slack, threshold } = this.schedule;
    for (let i = 1; i < x.length; i++) {
      if (!((x[i] ?? 0) > 0)) continue;
      this.up[i] = Math.max(0, (this.up[i] ?? 0) + residual - slack);
      this.down[i] = Math.max(0, (this.down[i] ?? 0) - residual - slack);
      if ((this.up[i] ?? 0) > threshold || (this.down[i] ?? 0) > threshold) {
        // Forget what this habit was thought to do, and learn it again quickly.
        this.slipW[i] = 0;
        this.sinceReset = 0;
        this.restarts.push(this.keys);
        this.up = [];
        this.down = [];
        return;
      }
    }
  }

  learnAll(all: ReadonlyArray<Row>) {
    for (const row of all) this.learn(row);
    return this;
  }
}

/** The same regressions fitted offline: many passes over every key seen. */
export function batchLinear(train: ReadonlyArray<Row>, size: number, passes = 30): Online {
  const model = new Online(size, { kind: "constant", rate: 0.02 });
  const order = createRandom(17);
  const shuffled = [...train];
  for (let pass = 0; pass < passes; pass++) {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(order() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j] as Row, shuffled[i] as Row];
    }
    model.learnAll(shuffled);
  }
  return model;
}

/**
 * Naive Bayes on the binary habits: each habit's chance given a slip and
 * given none, with one pretend key each way. For time, each habit present
 * shifts log time by its own average difference, added up independently.
 */
export function naiveBayes(train: ReadonlyArray<Row>, size: number): Predictor {
  const slips = train.filter((r) => r.slipped);
  const clean = train.filter((r) => !r.slipped);
  const rate = (slips.length + 1) / (train.length + 2);
  const on = (group: ReadonlyArray<Row>, i: number) =>
    (group.filter((r) => (r.x[i] ?? 0) > 0).length + 1) / (group.length + 2);
  const pSlip = Array.from({ length: size }, (_, i) => on(slips, i));
  const pClean = Array.from({ length: size }, (_, i) => on(clean, i));
  const timed = train.filter((r) => r.gapMs !== null);
  const all = mean(timed.map((r) => Math.log(r.gapMs ?? 1)));
  const shift = Array.from({ length: size }, (_, i) => {
    if (i === 0) return 0;
    const yes = timed.filter((r) => (r.x[i] ?? 0) > 0);
    const no = timed.filter((r) => !((r.x[i] ?? 0) > 0));
    if (yes.length < 5 || no.length < 5) return 0;
    return (
      mean(yes.map((r) => Math.log(r.gapMs ?? 1))) - mean(no.map((r) => Math.log(r.gapMs ?? 1)))
    );
  });
  return {
    slip(x) {
      let z = Math.log(rate / (1 - rate));
      for (let i = 1; i < size; i++) {
        const a = pSlip[i] ?? 0.5;
        const b = pClean[i] ?? 0.5;
        z += (x[i] ?? 0) > 0 ? Math.log(a / b) : Math.log((1 - a) / (1 - b));
      }
      return sigmoid(z);
    },
    logTime(x) {
      let t = all;
      for (let i = 1; i < size; i++) if ((x[i] ?? 0) > 0) t += shift[i] ?? 0;
      return t;
    },
  };
}

const mean = (values: ReadonlyArray<number>) =>
  values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

type Node = { leaf: number } | { feature: number; yes: Node; no: Node };

/**
 * A regression tree on binary habits, grown greedily on gradients and
 * hessians, so one routine serves a single tree and gradient boosting.
 * A leaf's value is the Newton step -G / (H + lambda).
 */
function grow(
  xs: ReadonlyArray<ReadonlyArray<number>>,
  g: ReadonlyArray<number>,
  h: ReadonlyArray<number>,
  picked: ReadonlyArray<number>,
  depth: number,
  opts: { maxDepth: number; minLeaf: number; lambda: number },
): Node {
  let G = 0;
  let H = 0;
  for (const i of picked) {
    G += g[i] ?? 0;
    H += h[i] ?? 0;
  }
  const leaf = { leaf: -G / (H + opts.lambda) };
  if (depth >= opts.maxDepth || picked.length < 2 * opts.minLeaf) return leaf;
  const gain = (gs: number, hs: number) => (gs * gs) / (hs + opts.lambda);
  let best = { feature: -1, score: 1e-9, yes: [] as number[], no: [] as number[] };
  const size = xs[0]?.length ?? 0;
  for (let f = 1; f < size; f++) {
    let gy = 0;
    let hy = 0;
    let count = 0;
    for (const i of picked) {
      if ((xs[i]?.[f] ?? 0) > 0) {
        gy += g[i] ?? 0;
        hy += h[i] ?? 0;
        count += 1;
      }
    }
    if (count < opts.minLeaf || picked.length - count < opts.minLeaf) continue;
    const score = gain(gy, hy) + gain(G - gy, H - hy) - gain(G, H);
    if (score > best.score) best = { feature: f, score, yes: [], no: [] };
  }
  if (best.feature < 0) return leaf;
  const yes: number[] = [];
  const no: number[] = [];
  for (const i of picked) ((xs[i]?.[best.feature] ?? 0) > 0 ? yes : no).push(i);
  return {
    feature: best.feature,
    yes: grow(xs, g, h, yes, depth + 1, opts),
    no: grow(xs, g, h, no, depth + 1, opts),
  };
}

function walk(node: Node, x: ReadonlyArray<number>): number {
  let at = node;
  while (!("leaf" in at)) at = (x[at.feature] ?? 0) > 0 ? at.yes : at.no;
  return at.leaf;
}

function countNodes(node: Node): number {
  return "leaf" in node ? 1 : 1 + countNodes(node.yes) + countNodes(node.no);
}

/**
 * Gradient boosted trees: log loss for slips, squared error for log time.
 * One round of depth 4 with a full step is a single decision tree.
 */
export function boosted(
  train: ReadonlyArray<Row>,
  opts: { rounds: number; depth: number; shrink: number; minLeaf: number },
): Predictor & { nodes: number } {
  const xs = train.map((r) => r.x);
  const all = train.map((_, i) => i);
  const rate = (train.filter((r) => r.slipped).length + 1) / (train.length + 2);
  const timed = train.flatMap((r, i) => (r.gapMs === null ? [] : [i]));
  const target = train.map((r) => Math.log(r.gapMs ?? 1));
  const slipBase = Math.log(rate / (1 - rate));
  const timeBase = mean(timed.map((i) => target[i] ?? 0));
  const slipZ = train.map(() => slipBase);
  const timeZ = train.map(() => timeBase);
  const slipTrees: Node[] = [];
  const timeTrees: Node[] = [];
  const tree = { maxDepth: opts.depth, minLeaf: opts.minLeaf, lambda: 1 };
  for (let round = 0; round < opts.rounds; round++) {
    const p = slipZ.map(sigmoid);
    const g = p.map((pi, i) => pi - (train[i]?.slipped ? 1 : 0));
    const h = p.map((pi) => Math.max(1e-6, pi * (1 - pi)));
    const s = grow(xs, g, h, all, 0, tree);
    slipTrees.push(s);
    for (const i of all) slipZ[i] = (slipZ[i] ?? 0) + opts.shrink * walk(s, xs[i] ?? []);
    const tg = train.map((_, i) => (timeZ[i] ?? 0) - (target[i] ?? 0));
    const th = train.map(() => 1);
    const t = grow(xs, tg, th, timed, 0, tree);
    timeTrees.push(t);
    for (const i of timed) timeZ[i] = (timeZ[i] ?? 0) + opts.shrink * walk(t, xs[i] ?? []);
  }
  return {
    slip: (x) => sigmoid(slipTrees.reduce((z, node) => z + opts.shrink * walk(node, x), slipBase)),
    logTime: (x) => timeTrees.reduce((z, node) => z + opts.shrink * walk(node, x), timeBase),
    nodes: [...slipTrees, ...timeTrees].reduce((sum, node) => sum + countNodes(node), 0),
  };
}

/**
 * A small neural network: one hidden layer of tanh units for each side,
 * trained by plain stochastic gradient descent for a fixed number of passes.
 */
export function mlp(
  train: ReadonlyArray<Row>,
  size: number,
  opts: { hidden: number; passes: number; rate: number; seed: number },
): Predictor & { weights: number } {
  const random = createRandom(opts.seed);
  const init = (n: number) => Array.from({ length: n }, () => (random() * 2 - 1) / Math.sqrt(size));
  const make = (bias: number) => ({
    a: Array.from({ length: opts.hidden }, () => init(size)),
    b: Array.from({ length: opts.hidden }, () => (random() * 2 - 1) * 0.5),
    v: init(opts.hidden),
    c: bias,
  });
  const rate = (train.filter((r) => r.slipped).length + 1) / (train.length + 2);
  const timed = train.filter((r) => r.gapMs !== null);
  const slipNet = make(Math.log(rate / (1 - rate)));
  const timeNet = make(mean(timed.map((r) => Math.log(r.gapMs ?? 1))));
  const forward = (net: typeof slipNet, x: ReadonlyArray<number>) => {
    const hidden = net.a.map((row, j) => Math.tanh(dot(row, x) + (net.b[j] ?? 0)));
    return { hidden, out: dot(net.v, hidden) + net.c };
  };
  const update = (net: typeof slipNet, x: ReadonlyArray<number>, error: number) => {
    const { hidden } = forward(net, x);
    for (let j = 0; j < opts.hidden; j++) {
      const back = error * (net.v[j] ?? 0) * (1 - (hidden[j] ?? 0) ** 2);
      net.v[j] = (net.v[j] ?? 0) - opts.rate * error * (hidden[j] ?? 0);
      const row = net.a[j] ?? [];
      for (let i = 0; i < size; i++) row[i] = (row[i] ?? 0) - opts.rate * back * (x[i] ?? 0);
      net.b[j] = (net.b[j] ?? 0) - opts.rate * back;
    }
    net.c -= opts.rate * error;
  };
  const order = [...train];
  for (let pass = 0; pass < opts.passes; pass++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j] as Row, order[i] as Row];
    }
    for (const row of order) {
      update(slipNet, row.x, sigmoid(forward(slipNet, row.x).out) - (row.slipped ? 1 : 0));
      if (row.gapMs !== null) {
        update(timeNet, row.x, forward(timeNet, row.x).out - Math.log(row.gapMs));
      }
    }
  }
  return {
    slip: (x) => sigmoid(forward(slipNet, x).out),
    logTime: (x) => forward(timeNet, x).out,
    weights: 2 * (opts.hidden * size + opts.hidden + opts.hidden + 1),
  };
}
