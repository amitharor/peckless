import { waitUntil } from "@vercel/functions";
import { habits, overview, recentRuns } from "./insights.js";
import { poster } from "./statsPoster.js";

/**
 * Keeps one typist's long term stats in a GitHub repository: after each
 * finished run, a snapshot of their numbers and of the typing model is
 * committed there. Off unless all three variables are set, and only ever
 * for the one account named. See docs/stats_repo.md.
 *
 * - STATS_REPO: owner/name of the repository to write to
 * - STATS_GITHUB_TOKEN: a fine grained token with Contents read and write
 *   on that repository only
 * - STATS_USER_ID: the Peckless account whose stats go there
 * - STATS_BRANCH: optional, main by default
 * - STATS_TIME_ZONE: optional, the IANA time zone for dates and the
 *   practice calendar (America/Toronto, say); UTC by default
 */
export interface StatsConfig {
  readonly repo: string;
  readonly token: string;
  readonly userId: string;
  readonly branch: string;
  readonly timeZone: string;
}

export function statsConfig(
  env: Record<string, string | undefined> = process.env,
): StatsConfig | null {
  const repo = env.STATS_REPO?.trim();
  const token = env.STATS_GITHUB_TOKEN?.trim();
  const userId = env.STATS_USER_ID?.trim();
  if (!repo || !token || !userId || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  const zone = env.STATS_TIME_ZONE?.trim() || "UTC";
  let timeZone = "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    timeZone = zone;
  } catch {
    // An unknown time zone falls back to UTC rather than stopping updates.
  }
  return { repo, token, userId, branch: env.STATS_BRANCH?.trim() || "main", timeZone };
}

type Overview = Awaited<ReturnType<typeof overview>>;
type Habits = Awaited<ReturnType<typeof habits>>;
type Runs = Awaited<ReturnType<typeof recentRuns>>["runs"];

/** One line of snapshots.jsonl: where things stood after a run. */
export function snapshotFrom(at: string, now: Overview, found: Habits) {
  const learn = now.learn as {
    started: boolean;
    lessons?: number;
    keysInPlay: string[];
    keysLearned: string[];
    nextKey?: string | null;
    focus?: string | null;
  };
  return {
    at,
    runs: now.runs,
    runsByMode: now.runsByMode,
    minutesTyping: now.minutesTyping,
    keysTyped: now.keysTyped,
    flow: now.flow,
    accuracyOfLast20: now.accuracyOfLast20,
    targetWpm: now.targetWpm,
    learn: {
      started: learn.started,
      lessons: learn.lessons ?? 0,
      keysInPlay: learn.keysInPlay.length,
      keysLearned: learn.keysLearned.length,
      nextKey: learn.nextKey ?? null,
      focus: learn.focus ?? null,
    },
    model: {
      keysLearnedFrom: found.model.keysLearnedFrom,
      ready: found.model.ready,
      beatsAverageAtSlipsBy: found.model.beatsAverageAtSlipsBy,
      beatsAverageAtTimingBy: found.model.beatsAverageAtTimingBy,
      slipFactorsShown: found.model.slipFactorsShown,
      timingFactorsShown: found.model.timingFactorsShown,
      calibrationErrorPoints: found.model.calibrationErrorPoints,
      habits: found.model.factors.map((factor) => ({
        habit: factor.habit,
        slipChanceTimes: factor.slipChanceTimes,
        timePerKeyTimes: factor.timePerKeyTimes,
        keysSeen: factor.keysSeen,
      })),
    },
    learningCurve: found.learningCurve,
    stamina: found.stamina,
    drills: found.drillsThatHelp,
  };
}

export type Snapshot = ReturnType<typeof snapshotFrom>;

const withoutTime = ({ at: _, ...rest }: Snapshot) => JSON.stringify(rest);

/** Appends the snapshot, unless nothing but the time changed. Null when nothing did. */
export function appendSnapshot(previous: string, snapshot: Snapshot): string | null {
  const lines = previous.split("\n").filter((line) => line.trim() !== "");
  const last = lines[lines.length - 1];
  if (last) {
    try {
      if (withoutTime(JSON.parse(last) as Snapshot) === withoutTime(snapshot)) return null;
    } catch {
      // A damaged last line is kept as it is; the new line still goes after it.
    }
  }
  return `${[...lines, JSON.stringify(snapshot)].join("\n")}\n`;
}

const cell = (value: unknown) => (value === null || value === undefined ? "" : String(value));

/** Every run, newest first, as CSV. Rebuilt from the database each time. */
export function runsCsv(runs: Runs): string {
  const header = "finished_at,mode,wpm,raw_wpm,accuracy_percent,seconds,counts";
  // The database hands runs over newest first already.
  const rows = runs.map((run) =>
    [run.finishedAt, run.mode, run.wpm, run.rawWpm, run.accuracyPercent, run.seconds, run.counts]
      .map(cell)
      .join(","),
  );
  return `${[header, ...rows].join("\n")}\n`;
}

const MODE_NAMES: Record<string, string> = {
  flow: "Flow",
  drill: "Drill",
  code: "Code",
  learn: "Learn",
};

/**
 * The repository's README: the latest run in words, then the poster
 * (progress.svg), which draws everything else.
 */
export function readme(snapshots: ReadonlyArray<Snapshot>, runs: Runs, timeZone: string): string {
  const now = snapshots[snapshots.length - 1];
  if (!now) return "# Peckless progress\n\nNo runs yet.\n";
  const latest = runs[0];
  const when = (iso: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(new Date(iso));
  const line = latest
    ? [
        `**Latest run:** ${MODE_NAMES[latest.mode] ?? latest.mode}`,
        latest.wpm === null ? null : `${latest.wpm} wpm`,
        latest.accuracyPercent === null ? null : `${latest.accuracyPercent}% first try`,
        when(latest.finishedAt),
      ]
        .filter(Boolean)
        .join(", ")
    : "No runs yet.";
  return [
    "# Peckless progress",
    "",
    `${line}.`,
    "",
    `<img src="progress.svg" width="1000" alt="Peckless progress: Flow speed over time, practice calendar, the typing model and totals">`,
    "",
    `Redrawn by [Peckless](https://peckless.vercel.app) after each finished run. Every run, newest first: [data/runs.csv](data/runs.csv). Where things stood after each run, including the typing model: [data/snapshots.jsonl](data/snapshots.jsonl).`,
    "",
  ].join("\n");
}

/** Every file the repository holds, from the current stats and the snapshots so far. */
export function statsFiles(
  previousSnapshots: string,
  snapshot: Snapshot,
  runs: Runs,
  timeZone = "UTC",
) {
  const snapshots = appendSnapshot(previousSnapshots, snapshot);
  if (snapshots === null) return null;
  const parsed = snapshots
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Snapshot];
      } catch {
        return [];
      }
    });
  return {
    "README.md": readme(parsed, runs, timeZone),
    "progress.svg": poster(parsed, runs, timeZone),
    "data/runs.csv": runsCsv(runs),
    "data/snapshots.jsonl": snapshots,
  };
}

type Fetch = typeof fetch;

class Conflict extends Error {}

/** The GitHub calls, all through one fetch so tests can stand in for GitHub. */
function github(config: StatsConfig, send: Fetch) {
  const call = async (
    path: string,
    init: RequestInit = {},
    accept = "application/vnd.github+json",
  ) => {
    const response = await send(`https://api.github.com/repos/${config.repo}${path}`, {
      ...init,
      headers: {
        accept,
        authorization: `Bearer ${config.token}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "peckless-stats",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
    });
    return response;
  };
  const json = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const response = await call(path, init);
    if (response.status === 422 && init?.method === "PATCH") throw new Conflict("branch moved");
    if (!response.ok)
      throw new Error(`GitHub ${init?.method ?? "GET"} ${path}: ${response.status}`);
    return (await response.json()) as T;
  };

  return {
    /** A file's text on the branch, or "" if it isn't there yet. */
    async read(path: string): Promise<string> {
      const response = await call(
        `/contents/${path}?ref=${encodeURIComponent(config.branch)}`,
        {},
        "application/vnd.github.raw+json",
      );
      if (response.status === 404) return "";
      if (!response.ok) throw new Error(`GitHub GET ${path}: ${response.status}`);
      return response.text();
    },

    /** The branch's head, starting the repository with a README if it's empty. */
    async head(): Promise<string> {
      const ref = await call(`/git/ref/heads/${config.branch}`);
      if (ref.ok) return ((await ref.json()) as { object: { sha: string } }).object.sha;
      if (ref.status !== 404 && ref.status !== 409) {
        throw new Error(`GitHub GET ref: ${ref.status}`);
      }
      // GitHub says "not found" for a repository the token can't see, as well
      // as for a branch that doesn't exist yet. Only the second is ours to fix.
      const repository = await call("");
      if (repository.status === 404) {
        throw new Error(
          `GitHub can't find ${config.repo} with this token: give the token access to that repository`,
        );
      }
      // An empty repository has no branch, and the Git API can't write to
      // one: the contents API can make its first commit.
      await json("/contents/README.md", {
        method: "PUT",
        body: JSON.stringify({
          message: "stats: start",
          content: Buffer.from("# Peckless stats\n").toString("base64"),
          branch: config.branch,
        }),
      });
      const started = await json<{ object: { sha: string } }>(`/git/ref/heads/${config.branch}`);
      return started.object.sha;
    },

    /** Commits the files on top of the head, as one commit. */
    async commit(head: string, files: Record<string, string>, message: string) {
      const parent = await json<{ tree: { sha: string } }>(`/git/commits/${head}`);
      const tree = await json<{ sha: string }>("/git/trees", {
        method: "POST",
        body: JSON.stringify({
          base_tree: parent.tree.sha,
          tree: Object.entries(files).map(([path, content]) => ({
            path,
            mode: "100644",
            type: "blob",
            content,
          })),
        }),
      });
      const commit = await json<{ sha: string }>("/git/commits", {
        method: "POST",
        body: JSON.stringify({ message, tree: tree.sha, parents: [head] }),
      });
      await json(`/git/refs/heads/${config.branch}`, {
        method: "PATCH",
        body: JSON.stringify({ sha: commit.sha, force: false }),
      });
      return commit.sha;
    },
  };
}

export interface Stats {
  readonly snapshot: Snapshot;
  readonly runs: Runs;
}

/**
 * Writes the stats to the repository as one commit. Returns the commit, or
 * null when nothing changed. If the branch moves underneath (two runs at
 * once), it reads again and tries once more.
 */
export async function writeStats(
  config: StatsConfig,
  stats: Stats,
  send: Fetch = fetch,
): Promise<string | null> {
  const repo = github(config, send);
  for (let attempt = 1; ; attempt++) {
    const head = await repo.head();
    const files = statsFiles(
      await repo.read("data/snapshots.jsonl"),
      stats.snapshot,
      stats.runs,
      config.timeZone,
    );
    if (!files) return null;
    const latest = stats.runs[0];
    const message = latest
      ? `stats: ${latest.mode} run${latest.wpm === null ? "" : `, ${latest.wpm} wpm`}`
      : "stats: update";
    try {
      return await repo.commit(head, files, message);
    } catch (error) {
      if (!(error instanceof Conflict) || attempt >= 2) throw error;
    }
  }
}

/** Long enough for the model and Learn progress from the same sync to arrive first. */
const SETTLE_MS = 10_000;

/**
 * After new runs are saved: if this is the account whose stats are kept,
 * update the repository once the response has gone. Never delays or fails
 * the request it follows.
 */
export function queueStatsUpdate(userId: string, settleMs = SETTLE_MS): void {
  const config = statsConfig();
  if (!config || config.userId !== userId) return;
  const work = (async () => {
    await new Promise((resolve) => setTimeout(resolve, settleMs));
    const [now, found, list] = await Promise.all([
      overview(userId),
      habits(userId),
      recentRuns(userId, 100_000),
    ]);
    const snapshot = snapshotFrom(new Date().toISOString(), now, found);
    await writeStats(config, { snapshot, runs: list.runs });
  })().catch((error: unknown) => {
    console.error(
      `stats repository update failed: ${error instanceof Error ? error.message : "unknown"}`,
    );
  });
  waitUntil(work);
}
