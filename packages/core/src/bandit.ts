import { createRandom } from "./corpus.js";
import { median } from "./stats.js";

/**
 * Which kind of drill helps you most, learned from your own results.
 *
 * Each kind of drill is an arm of a multi armed bandit. After a drill, the
 * next Flow run is the test: how far its speed lands above or below your
 * recent typical speed, in units of your usual spread. That is the arm's
 * reward. Thompson sampling picks the next drill: draw a plausible value
 * for each arm from what is known about it, and play the highest. Arms
 * with little evidence have wide draws, so they still get tried; arms that
 * keep helping win more and more often.
 *
 * Thompson sampling over epsilon greedy or UCB: it has no exploration rate
 * to tune, it explores in proportion to how unsure it is, and its random
 * draws keep it from locking onto an arm after a few lucky runs, which
 * matters when a typist gives only a few rewards a day. The reward is a
 * robust z score (median and median absolute deviation), so typists at any
 * speed share one scale and one interrupted run can't swamp it.
 */

export const DRILL_ARMS = ["weak", "model", "broad"] as const;
export type DrillArm = (typeof DRILL_ARMS)[number];

export const ARM_LABELS: Record<DrillArm, string> = {
  weak: "your weakest key or pair",
  model: "words the typing model picked",
  broad: "a mix of everything",
};

interface ArmStats {
  /** Rewards seen. */
  readonly n: number;
  /** Sum of rewards. */
  readonly sum: number;
}

export interface Bandit {
  readonly arms: Readonly<Record<DrillArm, ArmStats>>;
  /** The drill played since the last Flow run, waiting for its reward. */
  readonly pending: DrillArm | null;
}

export function emptyBandit(): Bandit {
  const zero = { n: 0, sum: 0 };
  return { arms: { weak: zero, model: zero, broad: zero }, pending: null };
}

/**
 * Posterior of an arm's mean reward, with a standard normal prior and unit
 * noise: the mean shrinks toward zero until there is evidence.
 */
export function armEstimate(stats: ArmStats) {
  const mean = stats.sum / (stats.n + 1);
  const sd = 1 / Math.sqrt(stats.n + 1);
  return { mean, sd };
}

/** Thompson sampling over the arms that can be played now. */
export function chooseArm(
  bandit: Bandit,
  available: ReadonlyArray<DrillArm>,
  seed: number,
): DrillArm {
  const random = createRandom(seed);
  const normal = () =>
    Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * Math.cos(2 * Math.PI * random());
  let best: DrillArm = available[0] ?? "broad";
  let bestDraw = Number.NEGATIVE_INFINITY;
  for (const arm of available) {
    const { mean, sd } = armEstimate(bandit.arms[arm]);
    const draw = mean + sd * normal();
    if (draw > bestDraw) {
      best = arm;
      bestDraw = draw;
    }
  }
  return best;
}

/**
 * How good a Flow run was against your recent ones: its distance from the
 * median of your last ten, over their spread. Clipped, so one wild run
 * can't dominate.
 */
export function flowReward(recent: ReadonlyArray<number>, wpm: number): number | null {
  const last = recent.slice(-10);
  if (last.length < 5) return null;
  const middle = median(last) ?? 0;
  const spread = median(last.map((value) => Math.abs(value - middle))) ?? 0;
  const scale = Math.max(1.5, spread * 1.4826);
  return Math.max(-3, Math.min(3, (wpm - middle) / scale));
}

/** Credits the pending drill with a Flow run's reward. */
export function rewardArm(bandit: Bandit, reward: number): Bandit {
  const arm = bandit.pending;
  if (!arm) return bandit;
  const stats = bandit.arms[arm];
  return {
    arms: { ...bandit.arms, [arm]: { n: stats.n + 1, sum: stats.sum + reward } },
    pending: null,
  };
}

export function playArm(bandit: Bandit, arm: DrillArm): Bandit {
  return { ...bandit, pending: arm };
}
