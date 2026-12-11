import { describe, expect, it } from "vitest";
import type { Run } from "../account/vault.js";
import {
  arrivals,
  brokenRecords,
  clock,
  inRange,
  lengthOf,
  metricRows,
  milestones,
  problemWords,
  records,
  rolling,
  usualLength,
  weekRecap,
} from "./filters.js";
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

  it("plants a flag the first time the average reaches each new ten", () => {
    const flags = milestones([null, 34, 38, 41, 39, 52, 61, 58, 60]);
    // Starts in the 30s, so the first flag is 40; 52 passes 50 only; 61 passes 60.
    expect(flags).toEqual([
      { index: 3, wpm: 40 },
      { index: 5, wpm: 50 },
      { index: 6, wpm: 60 },
    ]);
    // Dropping back and climbing again plants nothing new.
    expect(milestones([45, 44, 46, 49])).toEqual([]);
  });

  it("finds each record and when it was set", () => {
    const at = (daysAgo: number, wpm: number, accuracy: number, consistency: number) =>
      run(daysAgo, { wpm, firstAttemptAccuracy: accuracy, consistency, elapsedMs: 30_000 });
    // Days 10 to 7 in a row, then a gap, then days 3 and 2.
    const flow = [
      at(10, 40, 0.95, 70),
      at(9, 44, 1, 72),
      at(8, 50, 0.97, 81),
      at(8, 52, 0.96, 75),
      at(8, 54, 0.94, 74),
      at(7, 49, 1, 69),
      at(3, 61, 0.92, 66),
      at(2, 55, 0.98, 78),
    ];
    const found = Object.fromEntries(records(flow, flow).map((record) => [record.id, record]));
    expect(found.fastest?.value).toBe(61);
    // Two perfect runs: the faster one, 49 wpm, holds it.
    expect(found.cleanest?.with).toBe(49);
    expect(found.steadiest?.value).toBe(81);
    // Only day 8 has three runs.
    expect(found.bestDay?.value).toBe(52);
    expect(found.streak?.value).toBe(4);
    expect(found.streak?.until).toBeGreaterThan(found.streak?.at ?? 0);
    expect(records([], [])).toEqual([]);
  });

  it("dates each key to the first Learn lesson that asked for it", () => {
    const lesson = (keys: string) =>
      run(
        1,
        {
          keys: Object.fromEntries([...keys].map((key) => [key, [3, 0, 200] as const])),
        },
        "learn",
      );
    const found = arrivals([lesson("asdf"), lesson("asdfe"), lesson("asdfei"), lesson("ei")]);
    expect(found.get("a")).toBe(0);
    expect(found.get("e")).toBe(1);
    expect(found.get("i")).toBe(2);
    // Spaces and anything outside the letters are ignored.
    expect(arrivals([lesson(" ;")]).size).toBe(0);
  });

  it("names the records a new run broke, and nothing for a first run or a tie", () => {
    const flow = (daysAgo: number, wpm: number) =>
      run(daysAgo, { wpm, firstAttemptAccuracy: 0.9, consistency: 70, elapsedMs: 30_000 });
    const history = [flow(3, 50), flow(2, 55)];
    const broken = brokenRecords(history, flow(0, 60));
    expect(broken.map((item) => item.record.id)).toContain("fastest");
    expect(broken.find((item) => item.record.id === "fastest")?.was).toBe(55);
    // A tie keeps the old record; a first run has nothing to beat.
    expect(brokenRecords(history, flow(0, 55)).map((item) => item.record.id)).not.toContain(
      "fastest",
    );
    expect(brokenRecords([], flow(0, 60))).toEqual([]);
  });

  it("finds the words you slip on or slow down on", () => {
    const withWords = (words: NonNullable<Summary["words"]>) => run(1, { wpm: 50, words });
    const typed = [
      // "the" is fast and clean, "their" slips, "rhythm" is slow.
      withWords({ the: [10, 0, 6000, 10], their: [3, 2, 1200, 1], rhythm: [2, 0, 4000, 2] }),
      withWords({ the: [10, 0, 6000, 10], rhythm: [2, 0, 4000, 2], once: [2, 1, 0, 0] }),
    ];
    const found = problemWords(typed);
    // Missed two times in three costs more than being 40% slower than the rest.
    expect(found.words.map((item) => item.word)).toEqual(["their", "rhythm"]);
    expect(found.words.find((item) => item.word === "rhythm")?.slower).toBeCloseTo(0.4, 1);
    expect(found.words.find((item) => item.word === "their")?.missed).toBe(2);
    // Seen only twice: not enough to judge.
    expect(found.words.some((item) => item.word === "once")).toBe(false);
    expect(found.runs).toBe(2);
    expect(problemWords([run(1, { wpm: 50 })]).runs).toBe(0);
    // Learn lessons are left out.
    expect(problemWords([run(1, { wpm: 20, words: { feel: [9, 5, 0, 0] } }, "learn")]).runs).toBe(
      0,
    );
  });

  it("sums up the last seven days against the seven before", () => {
    const flow = (daysAgo: number, wpm: number) =>
      run(daysAgo, { wpm, elapsedMs: 30_000, durationMs: 30_000 });
    const typed = [
      flow(12, 40),
      flow(11, 42),
      flow(10, 44),
      flow(3, 50),
      flow(2, 52),
      flow(1, 54),
      flow(1, 56),
      run(1, { wpm: 20, elapsedMs: 60_000 }, "learn"),
    ];
    const recap = weekRecap(typed, NOW, 30);
    expect(recap.runs).toBe(5);
    expect(recap.lastRuns).toBe(3);
    expect(recap.minutes).toBeCloseTo(3, 5);
    expect(recap.lastMinutes).toBeCloseTo(1.5, 5);
    expect(recap.wpm).toBe(53);
    expect(recap.lastWpm).toBe(42);
    expect(recap.practised).toBe(3);
    expect(recap.lessons).toBe(1);
    expect(recap.days).toHaveLength(7);
    expect(recap.records.map((record) => record.id)).toContain("fastest");
  });
});
