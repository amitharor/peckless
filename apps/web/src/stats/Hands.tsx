import { fingerFor, median } from "@peckless/core";
import type { CSSProperties } from "react";
import styles from "./Extras.module.css";
import { motion, nth, Stage } from "./motion.js";

const FINGERS = ["pinky", "ring finger", "middle finger", "index finger"] as const;
const SHORT: Record<(typeof FINGERS)[number], string> = {
  pinky: "pinky",
  "ring finger": "ring",
  "middle finger": "middle",
  "index finger": "index",
};

export interface Zone {
  readonly side: "left" | "right";
  readonly finger: (typeof FINGERS)[number];
  readonly keys: ReadonlyArray<{ key: string; wpm: number }>;
  readonly wpm: number | null;
}

/**
 * Letter speeds grouped by the finger that types each key in touch typing.
 * The app can't see which finger you used, only which key; this shows the
 * keys each finger is meant to own.
 */
export function zones(speeds: ReadonlyMap<string, { wpm: number }>): Zone[] {
  return (["left", "right"] as const).flatMap((side) =>
    FINGERS.map((finger) => {
      const keys = [...speeds]
        .filter(([key]) => fingerFor(key) === `${side} ${finger}`)
        .map(([key, item]) => ({ key, wpm: item.wpm }));
      return { side, finger, keys, wpm: median(keys.map((item) => item.wpm)) };
    }),
  );
}

export function handSpeed(all: ReadonlyArray<Zone>, side: "left" | "right") {
  return median(
    all.filter((zone) => zone.side === side).flatMap((zone) => zone.keys.map((key) => key.wpm)),
  );
}

/** Both hands, finger by finger, pinkies outside: a bar for each finger's keys. */
export function Hands({ zones: all, target }: { zones: ReadonlyArray<Zone>; target: number }) {
  const values = all.flatMap((zone) => (zone.wpm === null ? [] : [zone.wpm]));
  // The scale starts near your slowest finger, not at zero, so a gap of a
  // few wpm between fingers is visible. The caption says where it starts.
  const low = Math.max(0, Math.floor((Math.min(...values, target) - 6) / 5) * 5);
  const high = Math.ceil((Math.max(...values, target) + 4) / 5) * 5;
  const share = (wpm: number) => (wpm - low) / (high - low || 1);
  const row = (finger: (typeof FINGERS)[number], index: number) => {
    const left = all.find((zone) => zone.side === "left" && zone.finger === finger);
    const right = all.find((zone) => zone.side === "right" && zone.finger === finger);
    const bar = (zone: Zone | undefined, side: "left" | "right") => (
      <div className={styles.handBar} data-side={side}>
        <span className={styles.handKeys}>
          {zone?.keys.map((item) => item.key.toUpperCase()).join(" ")}
        </span>
        <span className={styles.handTrack}>
          {zone?.wpm != null && (
            <i
              className={`${styles.handFill} ${motion.grow}`}
              data-under={zone.wpm < target || undefined}
              style={nth(index, { "--share": share(zone.wpm), "--step": "120ms" })}
            />
          )}
          <i className={styles.handTarget} style={{ "--share": share(target) } as CSSProperties} />
        </span>
        <b className={styles.handValue}>{zone?.wpm != null ? Math.round(zone.wpm) : "–"}</b>
      </div>
    );
    return (
      <li key={finger} className={styles.handRow}>
        {bar(left, "left")}
        <span className={styles.handName}>{SHORT[finger]}</span>
        {bar(right, "right")}
      </li>
    );
  };
  return (
    <figure className={styles.hands}>
      <figcaption className={styles.handHead}>
        <span>left hand</span>
        <span>median wpm of each finger's keys</span>
        <span>right hand</span>
      </figcaption>
      <Stage as="ol" className={styles.handRows}>
        {FINGERS.map(row)}
      </Stage>
      <p className={styles.clockNote}>
        Keys grouped by the finger that types them in touch typing. Each bar runs from {low} wpm in
        the middle out to {high}; the line is your {target} wpm target.
      </p>
    </figure>
  );
}
