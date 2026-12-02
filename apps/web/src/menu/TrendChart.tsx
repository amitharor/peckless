import { useState } from "react";
import styles from "./Menu.module.css";

export interface TrendPoint {
  /** When the run finished, as epoch milliseconds. */
  readonly at: number;
  readonly value: number;
}

const WIDTH = 640;
const HEIGHT = 200;
const PAD = { top: 16, right: 56, bottom: 28, left: 40 };
/** Runs averaged into each point of the trend line. */
const WINDOW = 5;

const day = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** The average of each run and the runs just before it. */
export function movingAverage(values: ReadonlyArray<number>, size = WINDOW): number[] {
  return values.map((_, index) => {
    const slice = values.slice(Math.max(0, index - size + 1), index + 1);
    return slice.reduce((sum, value) => sum + value, 0) / slice.length;
  });
}

/**
 * One measure over time: each run as a faint dot, and a single line for the
 * trend through them. The line is the message; the dots show how much any
 * one run can wander from it. Runs are evenly spaced, oldest to newest.
 */
export function TrendChart({
  points,
  unit,
  label,
  format = (value) => String(Math.round(value)),
}: {
  points: ReadonlyArray<TrendPoint>;
  unit: string;
  label: string;
  format?: (value: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((point) => point.value);
  const trend = movingAverage(values);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  // A little headroom, so the line never rides the frame.
  const min = Math.max(0, low - span * 0.15);
  const max = high + span * 0.15;
  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => PAD.top + (1 - (value - min) / (max - min)) * innerH;
  const ticks = [min, (min + max) / 2, max];
  const path = trend
    .map(
      (value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`,
    )
    .join(" ");
  const last = points.length - 1;
  const active = hover ?? last;
  const first = points[0];
  const final = points[last];
  const shown = points[active];
  if (!first || !final || !shown) return null;

  return (
    <figure className={styles.trend}>
      <figcaption className={styles.trendCaption}>
        <strong>{label}</strong>
        <span className={styles.trendNow}>
          {hover === null ? "Latest" : day(shown.at)}: {format(shown.value)} {unit}, trend{" "}
          {format(trend[active] ?? shown.value)}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className={styles.trendSvg}
        role="img"
        aria-label={`${label}: from ${format(trend[0] ?? 0)} to ${format(trend[last] ?? 0)} ${unit} over ${points.length} runs`}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const at = ((event.clientX - box.left) / box.width) * WIDTH;
          const index = Math.round(((at - PAD.left) / innerW) * (points.length - 1));
          setHover(Math.max(0, Math.min(last, index)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              className={styles.grid}
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text
              className={styles.axis}
              x={PAD.left - 8}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {format(tick)}
            </text>
          </g>
        ))}
        <text className={styles.axis} x={PAD.left} y={HEIGHT - 6}>
          {day(first.at)}
        </text>
        <text className={styles.axis} x={WIDTH - PAD.right} y={HEIGHT - 6} textAnchor="end">
          {day(final.at)}
        </text>
        {points.map((point, index) => (
          <circle key={point.at} className={styles.dot} cx={x(index)} cy={y(point.value)} r="3" />
        ))}
        <path className={styles.line} d={path} />
        {hover !== null && (
          <line
            className={styles.cross}
            x1={x(active)}
            x2={x(active)}
            y1={PAD.top}
            y2={PAD.top + innerH}
          />
        )}
        <circle className={styles.marker} cx={x(active)} cy={y(trend[active] ?? 0)} r="5" />
        {hover === null && (
          <text
            className={styles.value}
            x={x(last) + 10}
            y={y(trend[last] ?? 0)}
            dominantBaseline="middle"
          >
            {format(trend[last] ?? 0)}
          </text>
        )}
      </svg>
    </figure>
  );
}
