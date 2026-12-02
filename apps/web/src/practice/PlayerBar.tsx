import { DAILY_GOAL_MS, dayStreak, LEVELS, levelFor, XP_PER_LEVEL } from "@peckless/core";
import styles from "./Learn.module.css";
import { type LearnState, today } from "./learn.js";

const clock = (ms: number) =>
  `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")}`;

/**
 * The player: level, experience, streak, today's goal and running averages.
 * It sits on every Learn screen between runs, so progress is always in view.
 */
export function PlayerBar({ learn }: { learn: LearnState }) {
  const level = levelFor(learn.xp);
  const toGo = XP_PER_LEVEL - (learn.xp % XP_PER_LEVEL);
  const dayMs = learn.daily.date === today() ? learn.daily.ms : 0;
  const streak = dayStreak(learn.days, today());
  const { ms, keys, errors } = learn.totals;
  const speed = ms > 0 ? keys / 5 / (ms / 60_000) : null;
  const accuracy = keys > 0 ? 1 - errors / keys : null;
  return (
    <div className={styles.player}>
      <div className={styles.rank}>
        <span className={styles.rankBadge}>{level.index + 1}</span>
        <div className={styles.level}>
          <span>
            <strong>{level.name}</strong>
            {level.index < LEVELS.length - 1
              ? ` · ${toGo.toLocaleString()} XP to ${LEVELS[level.index + 1]}`
              : " · top level"}
          </span>
          <div className={styles.levelBar}>
            <span style={{ transform: `scaleX(${level.into})` }} />
          </div>
        </div>
      </div>
      <dl className={styles.vitals}>
        <div>
          <dt>speed</dt>
          <dd>{speed === null ? "n/a" : Math.round(speed)}</dd>
        </div>
        <div>
          <dt>accuracy</dt>
          <dd>{accuracy === null ? "n/a" : `${Math.round(accuracy * 100)}%`}</dd>
        </div>
        <div>
          <dt>day streak</dt>
          <dd>{streak}</dd>
        </div>
      </dl>
      <div className={styles.goal}>
        <svg viewBox="0 0 44 44" aria-hidden="true">
          <circle className={styles.ringBack} cx="22" cy="22" r="18" />
          <circle
            className={styles.ringFill}
            cx="22"
            cy="22"
            r="18"
            pathLength="1"
            strokeDasharray={`${Math.min(1, dayMs / DAILY_GOAL_MS)} 1`}
          />
        </svg>
        <span>
          <strong>{clock(dayMs)}</strong> of {clock(DAILY_GOAL_MS)} today
        </span>
      </div>
    </div>
  );
}
