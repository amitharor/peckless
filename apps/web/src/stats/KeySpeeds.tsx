import {
  estimate,
  forecast,
  KEYBOARD_ROWS,
  msFromWpm,
  type SkillProfile,
  wpmFromMs,
} from "@peckless/core";
import type { CSSProperties } from "react";
import styles from "./Stats.module.css";

const LETTER_ROWS = KEYBOARD_ROWS.map((row) => [...row].filter((key) => /[a-z]/.test(key)));
/** Attempts a key needs before its speed is worth showing. */
const MIN_ATTEMPTS = 8;

interface KeySpeed {
  readonly key: string;
  readonly wpm: number;
  readonly sessions: number | null;
}

export function keySpeeds(
  profile: SkillProfile,
  targetWpm: number,
  now: number,
): Map<string, KeySpeed> {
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
  const known = keySpeeds(profile, targetWpm, Date.now());
  return (
    <div
      className={styles.keyRows}
      role="img"
      aria-label="Speed of each letter key, on the keyboard"
    >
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
                className={!item ? styles.keyUnknown : share >= 1 ? styles.keyFull : styles.keyCap}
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
  );
}
