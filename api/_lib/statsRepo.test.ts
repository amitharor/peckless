import { describe, expect, it } from "vitest";
import {
  appendSnapshot,
  readme,
  runsCsv,
  type Snapshot,
  type Stats,
  statsConfig,
  writeStats,
} from "./statsRepo.js";

const config = { repo: "amit/stats", token: "t", userId: "u1", branch: "main" };

function snapshot(at: string, runs: number, slipLift = 4.2): Snapshot {
  return {
    at,
    runs,
    runsByMode: { flow: runs },
    minutesTyping: runs / 2,
    keysTyped: runs * 150,
    flow: { best: 80, medianOfLast10: 72, medianOfThe10Before: 70 },
    accuracyOfLast20: 96.5,
    targetWpm: 90,
    learn: { started: true, lessons: 12, keysInPlay: 10, keysLearned: 7, nextKey: "g", focus: "h" },
    model: {
      keysLearnedFrom: runs * 150,
      ready: true,
      beatsAverageAtSlipsBy: slipLift,
      beatsAverageAtTimingBy: 15.1,
      slipFactorsShown: true,
      timingFactorsShown: true,
      calibrationErrorPoints: 0.4,
      habits: [
        { habit: "pairs like ed", slipChanceTimes: 2.1, timePerKeyTimes: 1.5, keysSeen: 300 },
      ],
    },
    learningCurve: { practiceMinutesToTarget: 120 },
    stamina: null,
    drills: null,
  } as unknown as Snapshot;
}

const runs = [
  {
    finishedAt: "2026-12-30T10:02:00Z",
    mode: "flow",
    wpm: 74,
    rawWpm: 76,
    accuracyPercent: 97.1,
    seconds: 30,
    counts: true,
  },
  {
    finishedAt: "2026-12-30T10:01:00Z",
    mode: "learn",
    wpm: null,
    rawWpm: null,
    accuracyPercent: 99,
    seconds: 41,
    counts: true,
  },
  {
    finishedAt: "2026-12-30T10:00:00Z",
    mode: "flow",
    wpm: 70,
    rawWpm: 73,
    accuracyPercent: 95.5,
    seconds: 30,
    counts: true,
  },
];

/** A tiny GitHub: one branch, files by path, commits by sha. */
function fakeGitHub(options: { empty?: boolean; moveOnce?: boolean } = {}) {
  let files: Record<string, string> = {};
  const commits = new Map<string, Record<string, string>>();
  let head: string | null = null;
  let counter = 0;
  const trees = new Map<string, Record<string, string>>();
  const messages: string[] = [];
  let moveOnce = options.moveOnce ?? false;
  const commit = (next: Record<string, string>, message: string) => {
    const sha = `c${++counter}`;
    commits.set(sha, next);
    messages.push(message);
    return sha;
  };
  if (!options.empty) head = commit({ "README.md": "hello\n" }, "Initial commit");
  if (head) files = { ...(commits.get(head) ?? {}) };

  const send = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const path = url.pathname.replace("/repos/amit/stats", "");
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : null;
    const reply = (status: number, data?: unknown) =>
      new Response(
        data === undefined ? null : typeof data === "string" ? data : JSON.stringify(data),
        { status },
      );
    if (method === "GET" && path === "") return reply(200, { private: true });
    if (method === "GET" && path === "/git/ref/heads/main") {
      return head ? reply(200, { object: { sha: head } }) : reply(409, { message: "empty" });
    }
    if (method === "PUT" && path === "/contents/README.md") {
      head = commit({ "README.md": Buffer.from(body.content, "base64").toString() }, body.message);
      files = { ...(commits.get(head) ?? {}) };
      return reply(201, {});
    }
    if (method === "GET" && path.startsWith("/contents/")) {
      const file = files[path.slice("/contents/".length)];
      return file === undefined ? reply(404) : reply(200, file);
    }
    if (method === "GET" && path.startsWith("/git/commits/")) {
      return reply(200, { tree: { sha: `t-${path.slice("/git/commits/".length)}` } });
    }
    if (method === "POST" && path === "/git/trees") {
      const base = { ...(commits.get(String(body.base_tree).slice(2)) ?? {}) };
      for (const entry of body.tree) base[entry.path] = entry.content;
      const sha = `tree${trees.size + 1}`;
      trees.set(sha, base);
      return reply(201, { sha });
    }
    if (method === "POST" && path === "/git/commits") {
      return reply(201, { sha: commit(trees.get(body.tree) ?? {}, body.message) });
    }
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      if (moveOnce) {
        // Another update lands first.
        moveOnce = false;
        head = commit({ ...files }, "someone else");
        return reply(422, { message: "not a fast forward" });
      }
      head = body.sha;
      files = { ...(commits.get(body.sha) ?? {}) };
      return reply(200, {});
    }
    return reply(500, { message: `unexpected ${method} ${path}` });
  }) as typeof fetch;

  return { send, files: () => files, messages };
}

const stats = (snap: Snapshot): Stats => ({ snapshot: snap, runs });

describe("stats repository", () => {
  it("is off unless every setting is there and the repository name is plain", () => {
    expect(statsConfig({})).toBeNull();
    expect(statsConfig({ STATS_REPO: "a/b", STATS_GITHUB_TOKEN: "t" })).toBeNull();
    expect(
      statsConfig({ STATS_REPO: "a/b/c", STATS_GITHUB_TOKEN: "t", STATS_USER_ID: "u" }),
    ).toBeNull();
    expect(statsConfig({ STATS_REPO: "a/b", STATS_GITHUB_TOKEN: "t", STATS_USER_ID: "u" })).toEqual(
      {
        repo: "a/b",
        token: "t",
        userId: "u",
        branch: "main",
      },
    );
  });

  it("lists every run newest first, with blanks for what a run doesn't have", () => {
    const csv = runsCsv(runs).trim().split("\n");
    expect(csv[0]).toBe("finished_at,mode,wpm,raw_wpm,accuracy_percent,seconds,counts");
    expect(csv[1]).toBe("2026-12-30T10:02:00Z,flow,74,76,97.1,30,true");
    expect(csv[2]).toBe("2026-12-30T10:01:00Z,learn,,,99,41,true");
    expect(csv[3]).toBe("2026-12-30T10:00:00Z,flow,70,73,95.5,30,true");
    expect(csv).toHaveLength(4);
  });

  it("adds a snapshot only when something besides the time changed", () => {
    const first = appendSnapshot("", snapshot("2026-12-30T10:00:10Z", 3)) ?? "";
    expect(first.trim().split("\n")).toHaveLength(1);
    expect(appendSnapshot(first, snapshot("2026-12-30T11:00:00Z", 3))).toBeNull();
    const second = appendSnapshot(first, snapshot("2026-12-30T11:00:00Z", 4)) ?? "";
    expect(second.trim().split("\n")).toHaveLength(2);
    // A damaged line is kept, and the new one still goes after it.
    expect(
      appendSnapshot("{broken\n", snapshot("2026-12-30T11:00:00Z", 4))?.split("\n"),
    ).toHaveLength(3);
  });

  it("writes a README with where things stand and charts, never undefined or NaN", () => {
    const text = readme(
      [snapshot("2026-12-30T10:00:10Z", 3, 3.9), snapshot("2026-12-30T10:05:00Z", 4)],
      runs,
    );
    expect(text).toContain("| Flow best | 80 wpm |");
    expect(text).toContain("xychart-beta");
    expect(text).toContain("line [70, 74]");
    expect(text).toContain("| pairs like ed | 2.1× | 1.5× | 300 |");
    expect(text).toContain("7 of 10 keys in play learned; next key: g; focus: h.");
    expect(text).not.toMatch(/undefined|NaN|null/);
  });

  it("commits the README, the runs and the snapshots as one commit", async () => {
    const github = fakeGitHub();
    const sha = await writeStats(config, stats(snapshot("2026-12-30T10:00:10Z", 3)), github.send);
    expect(sha).toBeTruthy();
    expect(Object.keys(github.files()).sort()).toEqual([
      "README.md",
      "data/runs.csv",
      "data/snapshots.jsonl",
    ]);
    expect(github.messages.at(-1)).toBe("stats: flow run, 74 wpm");
    // Nothing new: no commit at all.
    const again = await writeStats(config, stats(snapshot("2026-12-30T10:09:00Z", 3)), github.send);
    expect(again).toBeNull();
    expect(github.messages).toHaveLength(2);
    // A new run: the snapshots grow, history is kept.
    await writeStats(config, stats(snapshot("2026-12-30T10:10:00Z", 4)), github.send);
    expect(github.files()["data/snapshots.jsonl"]?.trim().split("\n")).toHaveLength(2);
  });

  it("starts an empty repository", async () => {
    const github = fakeGitHub({ empty: true });
    await writeStats(config, stats(snapshot("2026-12-30T10:00:10Z", 3)), github.send);
    expect(github.messages[0]).toBe("stats: start");
    expect(github.files()["data/runs.csv"]).toContain("2026-12-30T10:02:00Z");
  });

  it("tries again once when the branch moves underneath", async () => {
    const github = fakeGitHub({ moveOnce: true });
    const sha = await writeStats(config, stats(snapshot("2026-12-30T10:00:10Z", 3)), github.send);
    expect(sha).toBeTruthy();
    expect(github.files()["data/snapshots.jsonl"]).toBeTruthy();
  });

  it("says so when the token can't see the repository", async () => {
    const send = (async () => new Response("{}", { status: 404 })) as typeof fetch;
    await expect(
      writeStats(config, stats(snapshot("2026-12-30T10:00:10Z", 3)), send),
    ).rejects.toThrow(
      "GitHub can't find amit/stats with this token: give the token access to that repository",
    );
  });

  it("says which call failed, without the token", async () => {
    const send = (async () => new Response("{}", { status: 401 })) as typeof fetch;
    await expect(
      writeStats(config, stats(snapshot("2026-12-30T10:00:10Z", 3)), send),
    ).rejects.toThrow(/GitHub GET ref: 401/);
  });
});
