import { describe, expect, it } from "vitest";
import {
  correlationIsClear,
  difference,
  histogram,
  linearFit,
  meanIsClear,
  medianInterval,
  quantile,
  streaks,
  tCritical95,
  timeOfDay,
  warmUp,
} from "../src/index.js";

const at = (day: number, hour: number) => new Date(2026, 10, day, hour).getTime();

describe("statistics", () => {
  it("interpolates quantiles", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([], 0.5)).toBeNull();
  });

  it("puts the median inside its interval, and narrows with more runs", () => {
    const few = [50, 60, 55, 70, 52];
    const many = Array.from({ length: 40 }, (_, index) => 55 + (index % 7));
    const a = medianInterval(few);
    const b = medianInterval(many);
    expect(a?.low).toBeLessThanOrEqual(a?.median ?? 0);
    expect(a?.high).toBeGreaterThanOrEqual(a?.median ?? 0);
    expect((b?.high ?? 0) - (b?.low ?? 0)).toBeLessThan((a?.high ?? 0) - (a?.low ?? 0));
    expect(medianInterval([1, 2])).toBeNull();
  });

  it("says a difference is clear only when it is", () => {
    expect(difference([70, 72, 71, 73], [60, 61, 59, 62])?.clear).toBe(true);
    expect(difference([60, 70, 65, 55], [62, 68, 58, 66])?.clear).toBe(false);
  });

  it("fits a line and its correlation", () => {
    const fit = linearFit([1, 2, 3, 4], [2, 4, 6, 8]);
    expect(fit?.slope).toBeCloseTo(2);
    expect(fit?.r).toBeCloseTo(1);
  });

  it("bins values and clamps the ends", () => {
    expect(histogram([0, 5, 15, 99, -3], 0, 20, 2)).toEqual([3, 2]);
  });

  it("counts streaks of consecutive days", () => {
    const times = [at(1, 9), at(2, 9), at(2, 20), at(3, 9), at(5, 9), at(6, 9)];
    expect(streaks(times, at(6, 22))).toEqual({ days: 5, current: 2, longest: 3 });
    expect(streaks(times, at(9, 9)).current).toBe(0);
  });

  it("reads warm up as the change from each day's first run", () => {
    const runs = [
      { at: at(1, 9), wpm: 50 },
      { at: at(1, 10), wpm: 56 },
      { at: at(2, 9), wpm: 70 },
      { at: at(2, 10), wpm: 74 },
    ];
    const curve = warmUp(runs, 3);
    expect(curve[0]?.change).toBe(0);
    expect(curve[1]?.change).toBe(5);
    expect(curve[2]?.runs).toBe(0);
  });

  it("finds the fastest part of the day and tests it against the rest", () => {
    const runs = [
      ...[9, 10, 11, 9].map((hour, index) => ({ at: at(index + 1, hour), wpm: 60 + index })),
      ...[19, 20, 21, 20].map((hour, index) => ({ at: at(index + 1, hour), wpm: 80 + index })),
    ];
    const read = timeOfDay(runs);
    expect(read.best?.id).toBe("evening");
    expect(read.verdict?.clear).toBe(true);
  });
});

describe("is it more than noise", () => {
  it("needs a strong enough correlation for the number of points", () => {
    expect(correlationIsClear(0.3, 10)).toBe(false);
    expect(correlationIsClear(0.3, 60)).toBe(true);
    expect(correlationIsClear(0.9, 5)).toBe(false);
  });

  it("calls a mean clear of zero only beyond its error", () => {
    expect(meanIsClear([4, 5, 6, 5, 4])).toBe(true);
    expect(meanIsClear([4, -5, 6, -3, 1])).toBe(false);
  });

  it("widens small sample intervals with Student's t", () => {
    expect(tCritical95(4)).toBeCloseTo(2.78, 2);
    expect(tCritical95(30)).toBeCloseTo(2.04, 2);
    expect(tCritical95(1e6)).toBeCloseTo(1.96, 2);
    // Fractional degrees of freedom, as Welch's interval gives, fall between.
    expect(tCritical95(4.5)).toBeGreaterThan(2.57);
    expect(tCritical95(4.5)).toBeLessThan(2.78);
  });

  it("does not call five noisy days a pattern on the normal curve alone", () => {
    // Mean 1, standard error 0.45: past 2 errors, but not past t at 4 df.
    const days = [0, 2, 0.2, 1.8, 1];
    expect(meanIsClear(days)).toBe(false);
    expect(meanIsClear([1, 1.1, 0.9, 1.05, 0.95])).toBe(true);
  });
});
