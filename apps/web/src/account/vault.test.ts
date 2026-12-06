import { describe, expect, it } from "vitest";
import { merge } from "./vault.js";

const stat = (successes: number, lastAt: number) => ({
  successes,
  failures: 0,
  cleanMs: null,
  lastAt,
});

describe("merging two devices", () => {
  it("keeps the most recently practiced copy of each key", () => {
    const server = {
      version: 1,
      keys: { f: stat(10, 100), j: stat(4, 300) },
      pairs: {},
      sessions: 3,
    };
    const local = {
      version: 1,
      keys: { f: stat(12, 200), e: stat(2, 50) },
      pairs: {},
      sessions: 2,
    };
    const merged = merge("skills", server, local) as typeof server;
    expect(merged.keys.f?.successes).toBe(12);
    expect(merged.keys.j?.successes).toBe(4);
    expect(Object.keys(merged.keys).sort()).toEqual(["e", "f", "j"]);
    expect(merged.sessions).toBe(3);
  });

  it("joins history without duplicates, newest first", () => {
    const a = [{ finishedAt: "2026-12-02T10:00:00Z" }, { finishedAt: "2026-12-01T10:00:00Z" }];
    const b = [{ finishedAt: "2026-12-03T10:00:00Z" }, { finishedAt: "2026-12-02T10:00:00Z" }];
    expect((merge("history", a, b) as typeof a).map((entry) => entry.finishedAt)).toEqual([
      "2026-12-03T10:00:00Z",
      "2026-12-02T10:00:00Z",
      "2026-12-01T10:00:00Z",
    ]);
  });

  it("takes whichever side exists", () => {
    expect(merge("learn", null, { placed: ["a"], checked: true })).toEqual({
      placed: ["a"],
      checked: true,
    });
    expect(
      merge(
        "learn",
        { xp: 900, daily: { date: "2026-12-01", ms: 9 } },
        { xp: 400, daily: { date: "2026-12-02", ms: 5 } },
      ),
    ).toMatchObject({ xp: 900, daily: { date: "2026-12-02", ms: 5 } });
    expect(
      merge(
        "learn",
        { placed: ["a"], stars: { "0": 3, "1": 1 }, days: ["2026-12-01"], badges: ["x"] },
        { placed: ["b"], checked: true, stars: { "1": 2 }, days: ["2026-12-02"], badges: ["y"] },
      ),
    ).toEqual({
      placed: ["a", "b"],
      checked: true,
      stars: { "0": 3, "1": 2 },
      days: ["2026-12-01", "2026-12-02"],
      badges: ["x", "y"],
      xp: 0,
      daily: { date: "", ms: 0 },
      totals: { ms: 0, keys: 0, errors: 0 },
      results: {},
      gameBest: 0,
    });
  });
});
