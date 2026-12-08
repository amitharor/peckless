import { DAILY_GOAL_MS, dayStreak, LEVELS, levelFor, XP_PER_LEVEL } from "@peckless/core";
import type { CSSProperties, ReactNode } from "react";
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

/**
 * Learn's home, as one card: what's next and the button to start it, your
 * level as a ring, and the numbers that matter underneath. It replaces a
 * separate hero and player bar, so the page leads with one thing.
 */
export function LearnCard({
  learn,
  kicker,
  title,
  action,
  stars,
  maxStars,
  badges,
  maxBadges,
}: {
  learn: LearnState;
  kicker: string;
  title: string;
  action: ReactNode;
  stars: number;
  maxStars: number;
  badges: number;
  maxBadges: number;
}) {
  const level = levelFor(learn.xp);
  const toGo = XP_PER_LEVEL - (learn.xp % XP_PER_LEVEL);
  const dayMs = learn.daily.date === today() ? learn.daily.ms : 0;
  const streak = dayStreak(learn.days, today());
  const { ms, keys, errors } = learn.totals;
  const speed = ms > 0 ? keys / 5 / (ms / 60_000) : null;
  const accuracy = keys > 0 ? 1 - errors / keys : null;
  const top = level.index >= LEVELS.length - 1;
  return (
    <section className={styles.card} aria-label="Up next">
      <div className={styles.cardMain}>
        <div className={styles.cardNext}>
          <p className={styles.kicker}>{kicker}</p>
          <h1 className={styles.cardTitle}>{title}</h1>
          {action}
        </div>
        <div className={styles.cardLevel}>
          <svg
            viewBox="0 0 120 120"
            className={styles.levelRing}
            role="img"
            aria-label={`Level ${level.index + 1}, ${level.name}`}
          >
            <circle className={styles.levelRingBack} cx="60" cy="60" r="50" />
            <circle
              className={styles.levelRingFill}
              cx="60"
              cy="60"
              r="50"
              pathLength="1"
              strokeDasharray={`${top ? 1 : level.into} 1`}
            />
            <text x="60" y="60" textAnchor="middle" className={styles.levelNumber}>
              {level.index + 1}
            </text>
            <text x="60" y="86" textAnchor="middle" className={styles.levelName}>
              {level.name}
            </text>
          </svg>
          <div>
            <p className={styles.cardXp}>
              {top ? "Top level" : `${toGo.toLocaleString()} XP to ${LEVELS[level.index + 1]}`}
            </p>
            <p className={styles.cardTally}>
              {stars} of {maxStars} stars · {badges} of {maxBadges} badges
            </p>
          </div>
        </div>
      </div>
      <dl className={styles.cardVitals}>
        <div>
          <dt>speed</dt>
          <dd>
            {speed === null ? "n/a" : Math.round(speed)} <small>wpm</small>
          </dd>
        </div>
        <div>
          <dt>first try</dt>
          <dd>{accuracy === null ? "n/a" : `${Math.round(accuracy * 100)}%`}</dd>
        </div>
        <div>
          <dt>streak</dt>
          <dd>
            {streak} <small>{streak === 1 ? "day" : "days"}</small>
          </dd>
        </div>
        <div>
          <dt>today</dt>
          <dd>
            {clock(dayMs)} <small>of {clock(DAILY_GOAL_MS)}</small>
          </dd>
          <i
            className={styles.cardGoal}
            style={{ "--done": Math.min(1, dayMs / DAILY_GOAL_MS) } as CSSProperties}
          />
        </div>
      </dl>
    </section>
  );
}
