import { median } from "@peckless/core";
import { useState } from "react";
import styles from "./Extras.module.css";
import { motion, nth, Stage } from "./motion.js";
import type { Typed } from "./types.js";

const SIZE = 360;
const C = SIZE / 2;
const INNER = 64;
const OUTER = 148;
/** An hour shows a speed once it has this many runs; fewer is noise. */
const MIN_RUNS = 3;

const hourName = (hour: number) => {
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${hour < 12 ? "AM" : "PM"}`;
};

const point = (radius: number, turn: number) => {
  const angle = turn * 2 * Math.PI;
  return `${(C + radius * Math.sin(angle)).toFixed(2)},${(C - radius * Math.cos(angle)).toFixed(2)}`;
};

/** A slice of the ring from one fraction of the day to another. */
function wedge(from: number, to: number, inner: number, outer: number) {
  return [
    `M${point(inner, from)}`,
    `L${point(outer, from)}`,
    `A${outer},${outer} 0 0 1 ${point(outer, to)}`,
    `L${point(inner, to)}`,
    `A${inner},${inner} 0 0 0 ${point(inner, from)}`,
    "Z",
  ].join("");
}

/**
 * Your day as a clock, midnight at the top. Each hour is a slice: longer
 * for more runs, brighter for a faster median. Hours with fewer than three
 * runs stay grey and claim no speed.
 */
export function Clock({ runs }: { runs: ReadonlyArray<Typed> }) {
  const [focus, setFocus] = useState<number | null>(null);
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const speeds = runs
      .filter((item) => new Date(item.at).getHours() === hour)
      .map((item) => item.s.wpm ?? 0);
    return {
      hour,
      runs: speeds.length,
      wpm: speeds.length >= MIN_RUNS ? median(speeds) : null,
    };
  });
  const most = Math.max(1, ...hours.map((each) => each.runs));
  const known = hours.filter((each) => each.wpm !== null);
  const low = Math.min(...known.map((each) => each.wpm ?? 0));
  const high = Math.max(...known.map((each) => each.wpm ?? 0));
  const fastest = [...known].sort((a, b) => (b.wpm ?? 0) - (a.wpm ?? 0))[0];
  const shown = focus === null ? fastest : hours[focus];
  const busiest = [...hours].sort((a, b) => b.runs - a.runs)[0];
  const label = `Runs by hour of the day. Most runs at ${hourName(busiest?.hour ?? 0)}.${fastest ? ` Fastest median, among hours with ${MIN_RUNS} or more runs: ${hourName(fastest.hour)}, ${Math.round(fastest.wpm ?? 0)} wpm.` : ""}`;

  return (
    <div className={styles.clockWrap}>
      <Stage
        as="svg"
        className={styles.clock}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={label}
        onPointerLeave={() => setFocus(null)}
      >
        <circle className={styles.clockFace} cx={C} cy={C} r={OUTER} />
        <circle className={styles.clockFace} cx={C} cy={C} r={INNER} />
        {[0, 6, 12, 18].map((hour) => (
          <text
            key={hour}
            className={styles.clockHour}
            x={point(OUTER + 18, hour / 24).split(",")[0]}
            y={point(OUTER + 18, hour / 24).split(",")[1]}
            dy="0.35em"
            textAnchor="middle"
          >
            {hourName(hour)}
          </text>
        ))}
        {hours.map((each) =>
          each.runs === 0 ? null : (
            <path
              key={each.hour}
              className={`${styles.slice} ${motion.pop}`}
              data-on={focus === each.hour || undefined}
              data-quiet={each.wpm === null || undefined}
              d={wedge(
                (each.hour + 0.06) / 24,
                (each.hour + 0.94) / 24,
                INNER + 4,
                INNER + 4 + (OUTER - INNER - 4) * Math.sqrt(each.runs / most),
              )}
              style={{
                ...nth(each.hour, { "--step": "55ms" }),
                // The slice grows out from the middle of the clock.
                transformBox: "view-box",
                transformOrigin: "50% 50%",
                fill:
                  each.wpm === null
                    ? undefined
                    : `color-mix(in oklab, var(--yolk) ${Math.round(35 + 65 * ((each.wpm - low) / (high - low || 1)))}%, var(--paper-raised))`,
              }}
              onPointerEnter={() => setFocus(each.hour)}
            />
          ),
        )}
        <g className={motion.rise} style={nth(0, { "--after": "900ms" })}>
          <text className={styles.clockBig} x={C} y={C - 4} textAnchor="middle">
            {shown ? hourName(shown.hour) : "–"}
          </text>
          <text className={styles.clockSmall} x={C} y={C + 20} textAnchor="middle">
            {shown
              ? shown.wpm === null
                ? `${shown.runs} ${shown.runs === 1 ? "run" : "runs"}`
                : `${Math.round(shown.wpm)} wpm, ${shown.runs} runs`
              : ""}
          </text>
        </g>
      </Stage>
      <p className={styles.clockNote}>
        {focus === null && fastest ? `Middle: your fastest hour with ${MIN_RUNS}+ runs. ` : ""}
        Longer is more runs, stronger color is faster. Grey hours have fewer than {MIN_RUNS} runs.
      </p>
    </div>
  );
}
