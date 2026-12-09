import { describe, expect, it } from "vitest";
import type { Run } from "../account/vault.js";
import { clock, inRange, lengthOf, metricRows, rolling, usualLength } from "./filters.js";
import type { Summary, Typed } from "./types.js";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 8, 12);

function run(daysAgo: number, summary: Summary, mode = "flow"): Typed {
  const at = NOW - daysAgo * DAY;
  return {
    run: { finishedAt: new Date(at).toISOString(), mode, summary } as unknown as Run,
    at,
    s: summary,
    practiced: 0,
  };
}

describe("stats filters", () => {
  it("averages the last n values once there are n", () => {
    expect(rolling([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
  });

  it("keeps runs inside the range", () => {
    const runs = [run(40, { wpm: 50 }), run(3, { wpm: 60 }), run(0.5, { wpm: 70 })];
    expect(inRange(runs, "week", NOW).map((item) => item.s.wpm)).toEqual([60, 70]);
    expect(inRange(runs, "day", NOW)).toHaveLength(1);
    expect(inRange(runs, "all", NOW)).toHaveLength(3);
  });

  it("treats runs saved before lengths as 30 seconds and opens on the most used", () => {
    expect(lengthOf(run(0, { wpm: 50 }))).toBe(30);
    const runs = [
      run(0, { wpm: 50, durationMs: 15_000 }),
      run(0, { wpm: 50, durationMs: 15_000 }),
      run(0, { wpm: 50 }),
    ];
    expect(usualLength(runs)).toBe(15);
  });

  it("gives best, average and last 10", () => {
    const runs = Array.from({ length: 12 }, (_, index) =>
      run(12 - index, { wpm: 50 + index, firstAttemptAccuracy: 0.95 }),
    );
    const [wpm] = metricRows(runs);
    expect(wpm).toMatchObject({ best: 61, average: 55.5, recent: 56.5 });
  });

  it("writes time as hours, minutes and seconds", () => {
    expect(clock(3_725_000)).toBe("01:02:05");
  });
});
