import { median, medianInterval, streaks } from "@peckless/core";
import type { ReactNode } from "react";
import {
  clock,
  isFlow,
  LENGTHS,
  lengthOf,
  type MetricRow,
  metricRows,
  rolling,
} from "./filters.js";
import { CountUp, motion, Stage } from "./motion.js";
import styles from "./Numbers.module.css";
import type { Typed } from "./types.js";

const round = (value: number) => Math.round(value);
const signed = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(Math.round(value))}`;
const day = (time: number) => {
  const date = new Date(time);
  const thisYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(thisYear ? {} : { year: "numeric" }),
  });
};

/**
 * The numbers first: your usual speed with its margin, your best at every
 * length, best against average against the last ten for everything a run
 * is judged by, and how much you've practised.
 */
export function Numbers({
  all,
  ranged,
  flow,
  length,
  rangeLabel,
  now,
  onLength,
  children,
}: {
  /** Every run, all time, for bests and streaks. */
  all: ReadonlyArray<Typed>;
  /** Every run in the chosen range, any mode. */
  ranged: ReadonlyArray<Typed>;
  /** Flow runs of the chosen length in the chosen range. */
  flow: ReadonlyArray<Typed>;
  length: number;
  rangeLabel: string;
  now: number;
  onLength: (seconds: number) => void;
  children?: ReactNode;
}) {
  const speeds = flow.map((item) => item.s.wpm ?? 0);
  const typical = medianInterval(speeds.slice(-10));
  const change =
    speeds.length >= 15
      ? (median(speeds.slice(-10)) ?? 0) - (median(speeds.slice(0, 10)) ?? 0)
      : null;
  const rows = metricRows(flow);
  const streak = streaks(
    all.map((item) => item.at),
    now,
  );
  const ms = ranged.reduce((sum, item) => sum + (item.s.elapsedMs ?? 0), 0);
  const words =
    ranged.reduce(
      (sum, item) => sum + (item.s.chars?.correct ?? item.s.positionsAttempted ?? 0),
      0,
    ) / 5;
  const bests = LENGTHS.map((seconds) => {
    const runs = all.filter((item) => isFlow(item) && lengthOf(item) === seconds);
    const best = [...runs].sort((a, b) => (b.s.wpm ?? 0) - (a.s.wpm ?? 0))[0];
    return { seconds, best, runs: runs.length };
  });

  return (
    <section id="overview" className={styles.overview} aria-labelledby="overview-title">
      <h2 id="overview-title" className={styles.hidden}>
        Overview
      </h2>

      <div className={styles.hero}>
        <div className={styles.heroFigure}>
          <span className={styles.heroNumber}>
            {typical ? (
              <CountUp value={typical.median} ms={1400} />
            ) : speeds.length ? (
              round(speeds.at(-1) ?? 0)
            ) : (
              "–"
            )}
          </span>
          <span className={styles.heroUnit}>wpm</span>
        </div>
        <dl className={styles.heroFacts}>
          <div>
            <dt>give or take</dt>
            <dd>{typical ? `±${Math.max(1, round((typical.high - typical.low) / 2))}` : "–"}</dd>
          </div>
          <div>
            <dt>since your first 10</dt>
            <dd className={change !== null && change > 0 ? styles.up : undefined}>
              {change === null ? "–" : <CountUp value={change} format={signed} ms={1400} />}
            </dd>
          </div>
          <div>
            <dt>runs</dt>
            <dd>
              <CountUp value={flow.length} format={(value) => round(value).toLocaleString()} />
            </dd>
          </div>
        </dl>
        {speeds.length >= 12 && <Trail speeds={speeds} />}
        <p className={styles.heroNote}>
          {typical
            ? `Median of your last 10 Flow runs at ${length} s, ${rangeLabel}, with a 90% interval.`
            : `Five ${length} s Flow runs give a usual speed with a margin; ${flow.length} so far, ${rangeLabel}.`}
        </p>
      </div>

      <fieldset className={styles.bests}>
        <legend className={styles.hidden}>Best at each length, all time</legend>
        {bests.map(({ seconds, best, runs }) => (
          <button
            key={seconds}
            type="button"
            className={seconds === length ? styles.bestOn : styles.best}
            aria-pressed={seconds === length}
            onClick={() => onLength(seconds)}
            disabled={runs === 0}
          >
            <span className={styles.bestLength}>{seconds} s</span>
            <span className={styles.bestWpm}>{best ? round(best.s.wpm ?? 0) : "–"}</span>
            <span className={styles.bestMeta}>
              {best ? (
                <>
                  {typeof best.s.firstAttemptAccuracy === "number" &&
                    `${round(best.s.firstAttemptAccuracy * 100)}% · `}
                  {day(best.at)}
                </>
              ) : (
                "no runs yet"
              )}
            </span>
          </button>
        ))}
      </fieldset>

      <Matrix rows={rows} />

      <dl className={styles.totals}>
        <div>
          <dt>time typing</dt>
          <dd>
            <CountUp value={ms} format={clock} ms={1600} />
          </dd>
        </div>
        <div>
          <dt>runs</dt>
          <dd>
            <CountUp value={ranged.length} format={(value) => round(value).toLocaleString()} />
          </dd>
        </div>
        <div>
          <dt>words typed</dt>
          <dd>
            <CountUp value={words} format={(value) => round(value).toLocaleString()} ms={1600} />
          </dd>
        </div>
        <div>
          <dt>streak</dt>
          <dd>
            {streak.current}
            <small> d · best {streak.longest}</small>
          </dd>
        </div>
      </dl>

      {children}
    </section>
  );
}

function Matrix({ rows }: { rows: MetricRow[] }) {
  const show = (row: MetricRow, value: number | null) => (value === null ? "–" : row.format(value));
  return (
    <table className={styles.matrix}>
      <thead>
        <tr>
          <td />
          <th scope="col">best</th>
          <th scope="col">average</th>
          <th scope="col">last 10</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const trend =
            row.recent !== null && row.average !== null && row.average > 0
              ? row.recent / row.average - 1
              : null;
          return (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>{show(row, row.best)}</td>
              <td>{show(row, row.average)}</td>
              <td>
                {show(row, row.recent)}
                {trend !== null && Math.abs(trend) >= 0.01 && (
                  <small className={trend > 0 ? styles.up : styles.down}>
                    {trend > 0 ? "▲" : "▼"}
                    {Math.abs(trend * 100).toFixed(0)}%
                  </small>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * Your average of 10 over every run, drawn faintly behind your speed:
 * where the number came from, before any axis or label.
 */
function Trail({ speeds }: { speeds: ReadonlyArray<number> }) {
  const line = rolling(speeds, 10).filter((value): value is number => value !== null);
  if (line.length < 2) return null;
  const low = Math.min(...line);
  const high = Math.max(...line);
  const span = high - low || 1;
  const W = 600;
  const H = 120;
  const points = line.map(
    (value, index) =>
      `${((index / (line.length - 1)) * W).toFixed(1)},${(8 + (1 - (value - low) / span) * (H - 16)).toFixed(1)}`,
  );
  const path = `M${points.join("L")}`;
  return (
    <Stage
      as="svg"
      className={styles.trail}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="trail-fade" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--yolk)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--yolk)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className={`${styles.trailArea} ${motion.rise}`} d={`${path}L${W},${H}L0,${H}Z`} />
      <path className={`${styles.trailLine} ${motion.draw}`} pathLength={1} d={path} />
    </Stage>
  );
}
