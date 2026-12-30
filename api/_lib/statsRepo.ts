import { waitUntil } from "@vercel/functions";
import { habits, overview, recentRuns } from "./insights.js";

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
 */
export interface StatsConfig {
  readonly repo: string;
  readonly token: string;
  readonly userId: string;
  readonly branch: string;
}

export function statsConfig(
  env: Record<string, string | undefined> = process.env,
): StatsConfig | null {
  const repo = env.STATS_REPO?.trim();
  const token = env.STATS_GITHUB_TOKEN?.trim();
  const userId = env.STATS_USER_ID?.trim();
  if (!repo || !token || !userId || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return null;
  return { repo, token, userId, branch: env.STATS_BRANCH?.trim() || "main" };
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

/** At most this many points per chart, evenly spaced, so charts stay readable. */
const CHART_POINTS = 60;
const spaced = <T>(values: T[]): T[] =>
  values.length <= CHART_POINTS
    ? values
    : Array.from(
        { length: CHART_POINTS },
        (_, i) => values[Math.round((i * (values.length - 1)) / (CHART_POINTS - 1))] as T,
      );

const chart = (title: string, yLabel: string, lines: ReadonlyArray<number[]>) => {
  const all = lines.flat();
  const top = Math.ceil(Math.max(...all, 1) * 1.1);
  const bottom = Math.min(0, Math.floor(Math.min(...all, 0)));
  return [
    "```mermaid",
    "xychart-beta",
    `  title "${title}"`,
    `  y-axis "${yLabel}" ${bottom} --> ${top}`,
    ...lines.map((line) => `  line [${line.join(", ")}]`),
    "```",
  ].join("\n");
};

const show = (value: unknown, unit = "") =>
  value === null || value === undefined ? "not yet" : `${value}${unit}`;

/** The repository's README: where things stand, and how they got here. */
export function readme(snapshots: ReadonlyArray<Snapshot>, runs: Runs): string {
  const now = snapshots[snapshots.length - 1];
  if (!now) return "# Peckless stats\n\nNo runs yet.\n";
  const flow = [...runs]
    .reverse()
    .filter((run) => run.mode === "flow" && run.counts && run.wpm !== null)
    .map((run) => run.wpm as number);
  const lifts = snapshots.filter((s) => s.model.keysLearnedFrom > 0);
  const modes = Object.entries(now.runsByMode)
    .map(([mode, count]) => `${count} ${mode}`)
    .join(", ");
  const parts = [
    "# Peckless stats",
    "",
    `Updated ${now.at.slice(0, 16).replace("T", " ")} UTC by [Peckless](https://peckless.vercel.app) after each finished run. Every run is in [data/runs.csv](data/runs.csv), and where things stood after each one in [data/snapshots.jsonl](data/snapshots.jsonl).`,
    "",
    "## Now",
    "",
    "| | |",
    "| --- | --- |",
    `| Flow best | ${show(now.flow.best, " wpm")} |`,
    `| Flow median, last 10 | ${show(now.flow.medianOfLast10, " wpm")} |`,
    `| Flow median, the 10 before | ${show(now.flow.medianOfThe10Before, " wpm")} |`,
    `| Accuracy, last 20 runs | ${show(now.accuracyOfLast20, "%")} |`,
    `| Target | ${now.targetWpm} wpm |`,
    `| Runs | ${now.runs} (${modes || "none"}) |`,
    `| Time typing | ${now.minutesTyping} minutes |`,
    `| Keys typed | ${now.keysTyped} |`,
  ];
  if (flow.length > 1) parts.push("", chart("Flow speed, run by run", "wpm", [spaced(flow)]));
  parts.push(
    "",
    "## The typing model",
    "",
    now.model.ready
      ? `Learned from ${now.model.keysLearnedFrom} keys. On keys it hadn't seen yet, it predicts slips ${now.model.beatsAverageAtSlipsBy}% and key times ${now.model.beatsAverageAtTimingBy}% better than your own averages. Calibration is off by ${show(now.model.calibrationErrorPoints)} points.`
      : `Learned from ${now.model.keysLearnedFrom} keys; not yet better than your own averages, so it shows no habits.`,
  );
  if (lifts.length > 1) {
    parts.push(
      "",
      chart("How much better than your averages (%): slips, then key times", "%", [
        spaced(lifts.map((s) => s.model.beatsAverageAtSlipsBy)),
        spaced(lifts.map((s) => s.model.beatsAverageAtTimingBy)),
      ]),
    );
  }
  if (now.model.habits.length > 0) {
    parts.push(
      "",
      "| Habit | Slip chance | Time per key | Keys seen |",
      "| --- | --- | --- | --- |",
      ...now.model.habits.map(
        (h) => `| ${h.habit} | ${h.slipChanceTimes}× | ${h.timePerKeyTimes}× | ${h.keysSeen} |`,
      ),
    );
  }
  const curve = now.learningCurve as { practiceMinutesToTarget?: number | null; why?: string };
  parts.push(
    "",
    "## Learn",
    "",
    now.learn.started
      ? `${now.learn.lessons} lessons. ${now.learn.keysLearned} of ${now.learn.keysInPlay} keys in play learned${now.learn.nextKey ? `; next key: ${now.learn.nextKey}` : ""}${now.learn.focus ? `; focus: ${now.learn.focus}` : ""}.`
      : "Not started.",
    "",
    "## Forecast",
    "",
    typeof curve.practiceMinutesToTarget === "number"
      ? `About ${curve.practiceMinutesToTarget} more minutes of practice to reach ${now.targetWpm} wpm, from the learning curve.`
      : (curve.why ?? "No forecast yet."),
    "",
  );
  return parts.join("\n");
}

/** Every file the repository holds, from the current stats and the snapshots so far. */
export function statsFiles(previousSnapshots: string, snapshot: Snapshot, runs: Runs) {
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
    "README.md": readme(parsed, runs),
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
    const files = statsFiles(await repo.read("data/snapshots.jsonl"), stats.snapshot, stats.runs);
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
