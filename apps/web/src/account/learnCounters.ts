// A grow-only counter per independent writer. The legacy snapshot is not an
// increment. Keep one day per writer: only the latest date is displayed.
export interface Totals {
  readonly ms: number;
  readonly keys: number;
  readonly errors: number;
}
interface Amounts {
  readonly xp: number;
  readonly daily: { readonly date: string; readonly ms: number };
  readonly totals: Totals;
}
interface Counters {
  readonly base: Amounts;
  readonly floor: Amounts;
  readonly writers: Readonly<Record<string, Amounts>>;
}
export type Counted = Partial<Amounts> & { readonly learnCountersV1?: Counters };

const count = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
const amounts = (x?: Counted): Amounts => ({
  xp: count(x?.xp),
  totals: {
    ms: count(x?.totals?.ms),
    keys: count(x?.totals?.keys),
    errors: count(x?.totals?.errors),
  },
  daily: { date: x?.daily?.date ?? "", ms: count(x?.daily?.ms) },
});
const zero = amounts();

function combine(a: Amounts, b: Amounts, op: (x: number, y: number) => number): Amounts {
  return {
    xp: op(a.xp, b.xp),
    totals: {
      ms: op(a.totals.ms, b.totals.ms),
      keys: op(a.totals.keys, b.totals.keys),
      errors: op(a.totals.errors, b.totals.errors),
    },
    daily:
      a.daily.date === b.daily.date
        ? { date: a.daily.date, ms: op(a.daily.ms, b.daily.ms) }
        : a.daily.date > b.daily.date
          ? a.daily
          : b.daily,
  };
}

function project(counters: Counters): Amounts & { learnCountersV1: Counters } {
  const sum = Object.values(counters.writers).reduce(
    (out, writer) => combine(out, writer, (x, y) => x + y),
    counters.base,
  );
  return { ...combine(sum, counters.floor, Math.max), learnCountersV1: counters };
}

/** Mixed-format snapshots are lower bounds, never additive contributions. */
export function mergeLearnCounters(a: Counted, b: Counted, authoritativeLegacy = false): Counted {
  const left = a.learnCountersV1;
  const right = b.learnCountersV1;
  if (!left && !right) return combine(amounts(a), amounts(b), Math.max);
  const writers = { ...left?.writers };
  for (const [id, writer] of Object.entries(right?.writers ?? {})) {
    writers[id] = combine(
      Object.hasOwn(writers, id) ? (writers[id] ?? zero) : zero,
      writer,
      Math.max,
    );
  }
  const serverBaseline = authoritativeLegacy && !left;
  return project({
    base: combine(
      left?.base ?? (serverBaseline ? amounts(a) : zero),
      right?.base ?? zero,
      Math.max,
    ),
    floor: combine(
      left?.floor ?? (serverBaseline ? zero : amounts(a)),
      right?.floor ?? amounts(b),
      Math.max,
    ),
    writers,
  });
}

export interface LearnReward {
  readonly date: string;
  readonly xp: number;
  readonly practiceMs: number;
  readonly lesson?: Totals;
}

/** Only call for a completed action, using the latest stored document. */
export function awardLearnCounters(state: Counted, actor: string, delta: LearnReward): Counted {
  const current = state.learnCountersV1 ?? { base: amounts(state), floor: zero, writers: {} };
  const added = amounts({
    xp: delta.xp,
    daily: { date: delta.date, ms: delta.practiceMs },
    totals: delta.lesson ?? zero.totals,
  });
  return project({
    ...current,
    writers: {
      ...current.writers,
      [actor]: combine(current.writers[actor] ?? zero, added, (x, y) => x + y),
    },
  });
}
