import {
  estimate,
  forecast,
  KEYBOARD_ROWS,
  msFromWpm,
  type SkillProfile,
  wpmFromMs,
} from "@peckless/core";
import type { CSSProperties } from "react";
import styles from "./Menu.module.css";

const LETTER_ROWS = KEYBOARD_ROWS.map((row) => [...row].filter((key) => /[a-z]/.test(key)));
/** Attempts a key needs before its speed is worth showing. */
const MIN_ATTEMPTS = 8;

interface KeySpeed {
  readonly key: string;
  readonly wpm: number;
  readonly sessions: number | null;
}

function speeds(profile: SkillProfile, targetWpm: number, now: number): Map<string, KeySpeed> {
  const known = new Map<string, KeySpeed>();
  for (const key of LETTER_ROWS.flat()) {
    const stat = profile.keys[key];
    if (!stat) continue;
    const { attempts, cleanMs } = estimate(stat, now);
    if (cleanMs === null || attempts < MIN_ATTEMPTS) continue;
    const outlook = stat.trend ? forecast(stat.trend, msFromWpm(targetWpm)) : null;
    known.set(key, { key, wpm: wpmFromMs(cleanMs), sessions: outlook?.sessions ?? null });
  }
  return known;
}

/**
 * Every letter as a key that fills toward the target speed. A full key has
 * reached it. The shape is the keyboard's, so a slow region is a slow hand.
 */
export function KeySpeeds({ profile, targetWpm }: { profile: SkillProfile; targetWpm: number }) {
  const known = speeds(profile, targetWpm, Date.now());
  if (known.size === 0) return null;
  const behind = [...known.values()]
    .filter((item) => item.wpm < targetWpm)
    .sort((a, b) => a.wpm - b.wpm);
  const slowest = behind[0];
  return (
    <figure className={styles.keys}>
      <figcaption className={styles.trendCaption}>
        <span>Speed of each key</span>
        <strong className={styles.trendNow}>target {targetWpm} wpm</strong>
      </figcaption>
      <div className={styles.keyRows}>
        {LETTER_ROWS.map((row, index) => (
          <div
            key={row.join("")}
            className={styles.keyRow}
            style={{ "--indent": index } as CSSProperties}
          >
            {row.map((key) => {
              const item = known.get(key);
              const share = item ? Math.min(1, item.wpm / targetWpm) : 0;
              return (
                <span
                  key={key}
                  className={
                    !item ? styles.keyUnknown : share >= 1 ? styles.keyFull : styles.keyCap
                  }
                  style={{ "--fill": share } as CSSProperties}
                  title={
                    item
                      ? `${key.toUpperCase()}: ${Math.round(item.wpm)} wpm`
                      : `${key.toUpperCase()}: not enough typing yet`
                  }
                >
                  <b>{key}</b>
                  <small>{item ? Math.round(item.wpm) : ""}</small>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className={styles.insight}>
        {slowest
          ? `${behind.length} of ${known.size} keys are under your target. Slowest: ${slowest.key.toUpperCase()} at ${Math.round(slowest.wpm)} wpm${
              slowest.sessions
                ? `, about ${slowest.sessions} more ${slowest.sessions === 1 ? "session" : "sessions"} at your current rate.`
                : ". Drill picks the slow ones once your accuracy holds."
            }`
          : `Every key you have typed enough is at ${targetWpm} wpm or faster.`}
      </p>
    </figure>
  );
}
