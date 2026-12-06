import { describe, expect, it } from "vitest";
import { awardLearnCounters, type Counted } from "./learnCounters.js";
import { merge } from "./vault.js";

const day = "2026-12-05";
const base = {
  xp: 1000,
  daily: { date: day, ms: 2400 },
  totals: { ms: 8000, keys: 70, errors: 8 },
  stars: { "0": 1 },
};
const award = (previous: Counted, writer: string, xp: number, date = day) =>
  awardLearnCounters(previous, writer, {
    date,
    xp,
    practiceMs: xp * 2,
    lesson: { ms: xp * 2, keys: xp / 10, errors: xp / 100 },
  });
const join = (left: Counted, right: Counted) => merge("learn", left, right) as Counted;

describe("additive Learn progress", () => {
  it("preserves two offline learners and keeps the shared legacy baseline once", () => {
    const a = { ...base, ...award(base, "A", 100), stars: { "0": 3 } };
    const b = { ...base, ...award(base, "B", 200), stars: { "1": 2 } };
    expect(join(a, b)).toMatchObject({
      xp: 1300,
      totals: { ms: 8600, keys: 100, errors: 11 },
      daily: { date: day, ms: 3000 },
      stars: { "0": 3, "1": 2 },
    });
    expect(join(a, b)).toEqual(join(b, a));
  });

  it("does not pay again when a write succeeds but its response is lost", () => {
    const first = award(base, "A", 100);
    const later = award(first, "A", 200);
    expect(join(later, first)).toMatchObject({ xp: 1300, daily: { date: day, ms: 3000 } });
    expect(join(join(later, first), later)).toEqual(join(later, first));
  });

  it("joins independent writers in any order, including a day rollover", () => {
    const a = award(base, "A", 100);
    const b = award(base, "B", 200, "2026-12-06");
    const c = award(base, "C", 300, "2026-12-06");
    const all = join(a, join(b, c));
    expect(all).toEqual(join(join(a, b), c));
    expect(all).toMatchObject({
      xp: 1600,
      daily: { date: "2026-12-06", ms: 1000 },
      totals: { ms: 9200, keys: 130, errors: 14 },
    });
  });

  it("takes at least the current server baseline at the first format upgrade", () => {
    const local = award({ ...base, xp: 900 }, "A", 100);
    expect(merge("learn", base, local, true)).toMatchObject({ xp: 1100 });
  });

  it("does not add an unattributed legacy snapshot on top of migrated progress", () => {
    const modern = award(base, "A", 200);
    const legacy = { ...base, xp: 1250 };
    const mixed = join(modern, legacy);
    expect(mixed.xp).toBe(1250);
    expect(join(legacy, mixed).xp).toBe(1250);
    expect(award(mixed, "A", 100).xp).toBe(1300);
  });

  it("keeps size bounded across repeated visits reusing a writer and across dates", () => {
    let progress: Counted = base;
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 5000; i++) {
      const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
      progress = award(progress, "stable", 100, date);
    }
    expect(progress.xp).toBe(501000);
    expect(JSON.stringify(progress).length).toBeLessThan(1000);
    expect(Object.keys(progress.learnCountersV1?.writers ?? {})).toEqual(["stable"]);
  });
});
