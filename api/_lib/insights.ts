import {
  autoTargetWpm,
  estimate,
  forecast,
  KEYBOARD_ROWS,
  msFromWpm,
  rankTargets,
  type SkillProfile,
  wpmFromMs,
} from "../../packages/core/src/index.js";
import { pool } from "./db.js";

/**
 * Read only answers about one typist's practice, for AI assistants that
 * connect over MCP. Every number comes from data the app already keeps;
 * nothing here writes.
 */

interface Summary {
  wpm?: number;
  rawWpm?: number;
  firstAttemptAccuracy?: number | null;
  positionsAttempted?: number;
  elapsedMs?: number;
  comparable?: boolean;
}

interface Run {
  finishedAt: string;
  mode: string;
  summary: Summary;
}

interface Documents {
  skills: SkillProfile | null;
  learn: { xp?: number; stars?: Record<string, number>; badges?: string[] } | null;
  settings: { targetWpm?: number | null } | null;
}

const LETTERS = KEYBOARD_ROWS.join("").replace(/[^a-z]/g, "");
const round = (value: number, places = 0) => Number(value.toFixed(places));
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length === 0
    ? null
    : sorted.length % 2
      ? (sorted[middle] ?? null)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

async function documents(userId: string): Promise<Documents> {
  const result = await pool.query<{ kind: string; data: unknown }>(
    "select kind, data from user_data where user_id = $1 and kind in ('skills', 'learn', 'settings')",
    [userId],
  );
  const byKind = new Map(result.rows.map((row) => [row.kind, row.data]));
  return {
    skills: (byKind.get("skills") as SkillProfile | undefined) ?? null,
    learn: (byKind.get("learn") as Documents["learn"] | undefined) ?? null,
    settings: (byKind.get("settings") as Documents["settings"] | undefined) ?? null,
  };
}

async function runs(userId: string, mode?: string, limit = 10_000): Promise<Run[]> {
  const result = await pool.query<Run>(
    `select finished_at as "finishedAt", mode, summary from run
     where user_id = $1 and ($2::text is null or mode = $2)
     order by finished_at desc limit $3`,
    [userId, mode ?? null, limit],
  );
  return result.rows;
}

/** Comparable Flow speeds, oldest first. */
const flowSpeeds = (all: Run[]) =>
  all
    .filter((run) => run.mode === "flow" && run.summary.comparable !== false)
    .map((run) => run.summary.wpm ?? 0)
    .reverse();

function targetFor(docs: Documents, all: Run[]): number {
  const chosen = docs.settings?.targetWpm;
  return typeof chosen === "number" && chosen > 0 ? chosen : autoTargetWpm(flowSpeeds(all));
}

export async function overview(userId: string) {
  const [docs, all] = await Promise.all([documents(userId), runs(userId)]);
  const speeds = flowSpeeds(all);
  const recent = speeds.slice(-10);
  const earlier = speeds.slice(-20, -10);
  const accuracies = all
    .slice(0, 20)
    .map((run) => run.summary.firstAttemptAccuracy)
    .filter((value): value is number => typeof value === "number");
  const byMode: Record<string, number> = {};
  for (const run of all) byMode[run.mode] = (byMode[run.mode] ?? 0) + 1;
  const recentMedian = median(recent);
  const earlierMedian = median(earlier);
  return {
    runs: all.length,
    runsByMode: byMode,
    minutesTyping: round(all.reduce((sum, run) => sum + (run.summary.elapsedMs ?? 0), 0) / 60_000),
    keysTyped: all.reduce((sum, run) => sum + (run.summary.positionsAttempted ?? 0), 0),
    flow: {
      best: speeds.length ? round(Math.max(...speeds)) : null,
      medianOfLast10: recentMedian === null ? null : round(recentMedian),
      medianOfThe10Before: earlierMedian === null ? null : round(earlierMedian),
    },
    accuracyOfLast20: accuracies.length
      ? round((accuracies.reduce((a, b) => a + b, 0) / accuracies.length) * 100, 1)
      : null,
    targetWpm: targetFor(docs, all),
    targetFollowsTypist: !(typeof docs.settings?.targetWpm === "number"),
    learn: {
      xp: docs.learn?.xp ?? 0,
      lessonsWithStars: Object.keys(docs.learn?.stars ?? {}).length,
      stars: Object.values(docs.learn?.stars ?? {}).reduce((a, b) => a + b, 0),
      badges: docs.learn?.badges?.length ?? 0,
    },
    lastPracticed: all[0]?.finishedAt ?? null,
  };
}

export async function keySpeeds(userId: string) {
  const [docs, all] = await Promise.all([documents(userId), runs(userId)]);
  const target = targetFor(docs, all);
  const now = Date.now();
  const keys = [];
  for (const key of LETTERS) {
    const stat = docs.skills?.keys[key];
    if (!stat) continue;
    const { attempts, errorRate, cleanMs } = estimate(stat, now);
    const outlook = stat.trend ? forecast(stat.trend, msFromWpm(target)) : null;
    keys.push({
      key,
      wpm: cleanMs === null ? null : round(wpmFromMs(cleanMs)),
      errorRatePercent: round(errorRate * 100, 1),
      attempts: round(attempts),
      sessionsToTarget: outlook?.sessions ?? null,
    });
  }
  return {
    targetWpm: target,
    note: "Attempts fade with a 14 day half life. sessionsToTarget is a straight line extrapolation and is null when there is too little history or no improvement.",
    keys,
  };
}

export async function weakSpots(userId: string) {
  const [docs, all] = await Promise.all([documents(userId), runs(userId)]);
  const target = targetFor(docs, all);
  if (!docs.skills) return { targetWpm: target, weakSpots: [] };
  const ranked = rankTargets(docs.skills, Date.now(), 8, msFromWpm(target));
  return {
    targetWpm: target,
    rule: "Keys and pairs missed too often come first, then those slower than the target speed.",
    weakSpots: ranked.map((item) => ({
      kind: item.kind,
      id: item.id,
      reason: item.reason,
      errorRatePercent: round(item.errorRate * 100, 1),
      attempts: round(item.attempts),
      wpm: item.cleanMs === null ? null : round(wpmFromMs(item.cleanMs)),
    })),
  };
}

export async function recentRuns(userId: string, limit: number, mode?: string) {
  const list = await runs(userId, mode, limit);
  return {
    runs: list.map((run) => ({
      finishedAt: run.finishedAt,
      mode: run.mode,
      wpm: run.summary.wpm === undefined ? null : round(run.summary.wpm),
      rawWpm: run.summary.rawWpm === undefined ? null : round(run.summary.rawWpm),
      accuracyPercent:
        typeof run.summary.firstAttemptAccuracy === "number"
          ? round(run.summary.firstAttemptAccuracy * 100, 1)
          : null,
      seconds: run.summary.elapsedMs === undefined ? null : round(run.summary.elapsedMs / 1000),
      counts: run.summary.comparable !== false,
    })),
  };
}
