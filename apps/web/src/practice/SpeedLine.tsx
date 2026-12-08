import type { Timeline } from "@peckless/core";
import styles from "./Results.module.css";

const WIDTH = 1000;
const HEIGHT = 150;
const PAD = 8;

/**
 * Speed through the run as one line, slips as red dots on it, and the run's
 * average as a dashed rule. Read left to right: where it sags, something
 * made you wait.
 */
export function SpeedLine({ timeline, average }: { timeline: Timeline; average: number }) {
  const { points, slips, durationMs } = timeline;
  if (points.length < 3 || durationMs <= 0) return null;
  const speeds = points.map((point) => point.wpm);
  const top = Math.max(...speeds, average) * 1.1 || 1;
  const bottom = Math.max(0, Math.min(...speeds, average) * 0.8);
  const x = (ms: number) => PAD + (ms / durationMs) * (WIDTH - 2 * PAD);
  const y = (wpm: number) => PAD + (1 - (wpm - bottom) / (top - bottom)) * (HEIGHT - 2 * PAD);
  const line = points
    .map(
      (point, index) =>
        `${index ? "L" : "M"}${x(point.atMs).toFixed(1)},${y(point.wpm).toFixed(1)}`,
    )
    .join(" ");
  // A slip sits on the line at the moment it happened.
  const speedAt = (ms: number) => {
    const after = points.findIndex((point) => point.atMs >= ms);
    if (after <= 0) return points[Math.max(0, after)]?.wpm ?? average;
    const a = points[after - 1];
    const b = points[after];
    if (!a || !b) return average;
    return a.wpm + ((ms - a.atMs) / (b.atMs - a.atMs)) * (b.wpm - a.wpm);
  };
  const seconds = Math.round(durationMs / 1000);
  const slowest = points.reduce((low, point) => (point.wpm < low.wpm ? point : low));
  const label = `Speed through ${seconds} seconds, averaging ${Math.round(average)} words per minute, slowest around second ${Math.round(slowest.atMs / 1000)}, with ${slips.length} ${slips.length === 1 ? "slip" : "slips"}.`;
  return (
    <figure className={styles.line}>
      {/* Stretched to the width; strokes keep their weight and dots stay round
          because they are drawn over the line, not inside it. */}
      <div className={styles.lineBox} role="img" aria-label={label}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <line
            className={styles.lineAverage}
            x1={PAD}
            x2={WIDTH - PAD}
            y1={y(average)}
            y2={y(average)}
          />
          <path className={styles.linePath} d={line} />
        </svg>
        {slips.map((ms) => (
          <i
            key={ms}
            className={styles.lineSlip}
            style={{
              left: `${(x(ms) / WIDTH) * 100}%`,
              top: `${(y(speedAt(ms)) / HEIGHT) * 100}%`,
            }}
          />
        ))}
      </div>
      <figcaption className={styles.lineCaption}>
        <span>0 s</span>
        <span>
          Speed through the run.{" "}
          {slips.length > 0 && (
            <>
              <i className={styles.slipKey} aria-hidden="true" /> a slip.
            </>
          )}
        </span>
        <span>{seconds} s</span>
      </figcaption>
    </figure>
  );
}
