import {
  ARM_LABELS,
  armEstimate,
  autoTargetWpm,
  type Bandit,
  calibrationError,
  DRILL_ARMS,
  emptyModel,
  estimate,
  factors,
  forecast,
  isMeasurable,
  KEYBOARD_ROWS,
  LEARN_WPM,
  learningCurve,
  modelQuality,
  msFromWpm,
  rankTargets,
  readBandit,
  readModel,
  type SkillProfile,
  START_KEYS,
  stamina,
  standing,
  TOUCH_ORDER,
  type TouchState,
  type TypistModel,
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
  /** The length the run was set to; older runs were all 30 s. */
  durationMs?: number | null;
  comparable?: boolean;
  errorKinds?: Record<string, number>;
  thirds?: [number, number, number] | null;
}

interface Run {
  finishedAt: string;
  mode: string;
  summary: Summary;
}

interface Documents {
  skills: SkillProfile | null;
  learn: { touch?: TouchState; settingsLearnWpm?: number } | null;
  settings: { targetWpm?: number | null } | null;
  model: TypistModel | null;
  /** The drill choices stored with the model, if there are any. */
  bandit: Bandit | null;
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
    "select kind, data from user_data where user_id = $1 and kind in ('skills', 'learn', 'settings', 'model')",
    [userId],
  );
  const byKind = new Map(result.rows.map((row) => [row.kind, row.data]));
  return {
    skills: (byKind.get("skills") as SkillProfile | undefined) ?? null,
    learn: (byKind.get("learn") as Documents["learn"] | undefined) ?? null,
    settings: (byKind.get("settings") as Documents["settings"] | undefined) ?? null,
    // Stored JSON is checked field by field before it is trusted.
    model: readModel(byKind.get("model"))?.model ?? null,
    bandit: (() => {
      const stored = (byKind.get("model") as { bandit?: unknown } | undefined)?.bandit;
      return stored === undefined ? null : readBandit(stored);
    })(),
  };
}

async function runs(userId: string, mode?: string, limit = 10_000): Promise<Run[]> {
  const result = await pool.query<Run>(
    `select finished_at as "finishedAt", mode, summary from run
     where user_id = $1 and ($2::text is null or mode = $2)
     order by finished_at desc limit $3`,
    [userId, mode ?? null, limit],
  );
  // Screens too short to measure, like finding one key in Learn, are left out.
  return result.rows.filter((run) => isMeasurable(run.summary));
}

/**
 * The touch typing course in Learn: keys in play, learned, the focus and
 * every key's numbers against the typist's Learn target. See docs/learn.md.
 */
function touchProgress(docs: Documents) {
  const touch = docs.learn?.touch;
  const chosen = (docs.settings as { typing?: { learnWpm?: unknown } } | null)?.typing?.learnWpm;
  const target = typeof chosen === "number" ? chosen : LEARN_WPM;
  if (touch?.version !== 1) {
    return { started: false, targetWpm: target, keysInPlay: [...START_KEYS], keysLearned: [] };
  }
  const keys = touch.keys.map((key) => standing(key, touch.stats[key], target));
  return {
    started: touch.lessons > 0,
    lessons: touch.lessons,
    targetWpm: target,
    keysInPlay: touch.keys,
    keysLearned: keys.filter((key) => key.learned).map((key) => key.key),
    nextKey: [...TOUCH_ORDER].find((key) => !touch.keys.includes(key)) ?? null,
    focus: touch.focus?.key ?? null,
    behind: touch.behind,
    keys: keys.map((key) => ({
      key: key.key,
      msIntoKey: key.ms === null ? null : round(key.ms),
      firstTryPercent: key.accuracy === null ? null : round(key.accuracy * 100, 1),
      tries: key.tries,
      percentToLearned: round(key.progress * 100),
    })),
  };
}

/** Comparable Flow speeds, oldest first. */
const flowSpeeds = (all: Run[]) =>
  all
    .filter(
      (run) =>
        run.mode === "flow" &&
        run.summary.comparable !== false &&
        (run.summary.durationMs ?? 30_000) === 30_000,
    )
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
    learn: touchProgress(docs),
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

/**
 * What the typing model has learned, and the slower reads from History:
 * the learning curve, stamina and slips by kind. Model findings are only
 * given once it predicts better than the typist's own averages.
 */
export async function habits(userId: string) {
  const [docs, all] = await Promise.all([documents(userId), runs(userId)]);
  const model = docs.model ?? emptyModel();
  const quality = modelQuality(model);
  const target = targetFor(docs, all);

  let minutes = 0;
  const points: { minutes: number; wpm: number }[] = [];
  for (const run of [...all].reverse()) {
    minutes += (run.summary.elapsedMs ?? 0) / 60_000;
    if (
      run.mode === "flow" &&
      run.summary.comparable !== false &&
      run.summary.wpm &&
      (run.summary.durationMs ?? 30_000) === 30_000
    ) {
      points.push({ minutes, wpm: run.summary.wpm });
    }
  }
  const fitted = learningCurve(points, target);
  const days = new Set(
    all
      .filter((run) => run.mode === "flow")
      .map((run) => new Date(run.finishedAt).toISOString().slice(0, 10)),
  ).size;
  // Same bar as the Stats page: no forecast from a curve that explains less
  // than half the spread, or from fewer than three days.
  const curve = fitted && fitted.fit >= 0.5 && days >= 3 ? fitted : null;
  const thirds = all
    .filter((run) => run.mode === "flow" && Array.isArray(run.summary.thirds))
    .map((run) => run.summary.thirds as [number, number, number]);
  const pace = stamina(thirds);
  const slips: Record<string, number> = {};
  for (const run of all) {
    for (const [kind, count] of Object.entries(run.summary.errorKinds ?? {})) {
      slips[kind] = (slips[kind] ?? 0) + count;
    }
  }

  return {
    model: {
      keysLearnedFrom: quality.keystrokes,
      ready: quality.ready,
      note: quality.ready
        ? "Each factor is the effect of one habit with every other held equal, learned in the typist's browser and tested on keys before it learned from them. slipChanceTimes is the change in slip chance at the typist's own slip rate; slipOddsRatio is the raw odds ratio; timePerKeyTimes scales the typical key time. These are associations, not proof of cause."
        : "The model has not seen enough keys, or does not yet predict better than the typist's averages, so it reports nothing.",
      beatsAverageAtSlipsBy: round(quality.slipLift * 100, 1),
      beatsAverageAtTimingBy: round(quality.timeLift * 100, 1),
      slipFactorsShown: quality.slipsTrusted,
      timingFactorsShown: quality.timingTrusted,
      calibrationErrorPoints: quality.ready ? round((calibrationError(model) ?? 0) * 100, 2) : null,
      factors: quality.ready
        ? factors(model)
            .map((factor) => ({
              habit: factor.label,
              slipChanceTimes: round(factor.slipTimes, 2),
              slipOddsRatio: round(factor.slipOdds, 2),
              timePerKeyTimes: round(factor.timeFactor, 2),
              keysSeen: factor.seen,
            }))
            .sort(
              (a, b) =>
                Math.max(b.slipChanceTimes, b.timePerKeyTimes) -
                Math.max(a.slipChanceTimes, a.timePerKeyTimes),
            )
        : [],
    },
    learningCurve: !curve
      ? {
          forecast: null,
          why: fitted
            ? `The curve explains ${round(fitted.fit * 100)}% of the spread over ${days} days; a forecast needs 50% and three days.`
            : "Not enough Flow runs yet.",
        }
      : {
          flowRuns: curve.runs,
          speedGrowsAsPracticeTimeToThePower: round(curve.exponent, 3),
          fit: round(curve.fit, 2),
          targetWpm: target,
          practiceMinutesToTarget: curve.minutesTo === null ? null : round(curve.minutesTo),
        },
    stamina: pace && {
      flowRuns: pace.runs,
      medianPaceChangeFromMiddleToEnd: round(pace.change * 100, 1),
      interval90: [round(pace.low * 100, 1), round(pace.high * 100, 1)],
      clearChange: pace.clear,
    },
    slipsByKind: slips,
    drillsThatHelp: (() => {
      const bandit = docs.bandit;
      if (!bandit) return null;
      return Object.fromEntries(
        DRILL_ARMS.map((arm) => [
          ARM_LABELS[arm],
          {
            tries: bandit.arms[arm].n,
            nextFlowRunVsUsual: round(armEstimate(bandit.arms[arm]).mean, 2),
          },
        ]),
      );
    })(),
  };
}

/**
 * Every letter pair with its timing, for looking into how someone types:
 * mean log time is over clean tries,
 * faded like the counts; older profiles only have the running average.
 */
export async function pairTimings(userId: string) {
  const docs = await documents(userId);
  const now = Date.now();
  const pairs = Object.entries(docs.skills?.pairs ?? {})
    .filter(([pair]) => /^[a-z]{2}$/.test(pair))
    .map(([pair, stat]) => {
      const { attempts, errorRate, cleanMs } = estimate(stat, now);
      const meanMs =
        stat.timed && stat.timed > 0 && stat.logSum !== undefined
          ? Math.exp(stat.logSum / stat.timed)
          : null;
      return {
        pair,
        attempts: round(attempts, 1),
        timed: stat.timed === undefined ? null : round(stat.timed, 1),
        meanMs: meanMs === null ? null : round(meanMs),
        recentMs: cleanMs === null ? null : round(cleanMs),
        errorRatePercent: round(errorRate * 100, 1),
      };
    })
    .sort((a, b) => b.attempts - a.attempts);
  return {
    note: "meanMs is the faded geometric mean of clean times (null for evidence recorded before it was kept); recentMs follows the last few tries.",
    sessions: docs.skills?.sessions ?? 0,
    pairs,
  };
}
