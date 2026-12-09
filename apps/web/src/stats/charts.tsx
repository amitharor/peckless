import type { CSSProperties, ReactNode } from "react";
import { motion, nth, Stage } from "./motion.js";
import styles from "./Stats.module.css";

/**
 * The charts on the Stats page. Each one writes its own key values in ink
 * beside or on the marks, so nobody has to hover to read a number, and
 * none relies on color alone: highlighted marks are also striped or
 * labelled. Colors come from the theme, so dark mode follows.
 */

const css = (vars: Record<string, number | string>) => vars as CSSProperties;

export function Spark({ values, label }: { values: ReadonlyArray<number>; label: string }) {
  if (values.length < 2) return null;
  const W = 120;
  const H = 34;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const x = (index: number) => 3 + (index / (values.length - 1)) * (W - 6);
  const y = (value: number) => 4 + (1 - (value - low) / span) * (H - 8);
  const path = values.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join("");
  const last = values.length - 1;
  return (
    <svg className={styles.spark} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <path d={path} />
      <circle cx={x(last)} cy={y(values[last] ?? 0)} r="3.5" />
    </svg>
  );
}

export interface Bar {
  readonly key: string;
  readonly label: string;
  /** Length of the bar, from 0 to 1. */
  readonly share: number;
  readonly value: string;
  readonly note?: string;
  /** Striped as well as colored, so it stands out without color. */
  readonly marked?: boolean;
}

/** Labelled horizontal bars, each value written beside its bar. */
export function Bars({
  bars,
  tone,
  target,
  label,
}: {
  bars: ReadonlyArray<Bar>;
  tone: "yolk" | "error";
  /** Where to draw a tick for the target, from 0 to 1. */
  target?: number;
  label?: string;
}) {
  return (
    <Stage
      as="ol"
      className={styles.bars}
      data-tone={tone}
      data-notes={bars.some((bar) => bar.note) || undefined}
      aria-label={label}
    >
      {bars.map((bar, index) => (
        <li key={bar.key} className={styles.bar}>
          <span className={styles.barLabel}>{bar.label}</span>
          <span className={styles.barTrack}>
            <i
              className={`${bar.marked ? `${styles.barFill} ${styles.barMarked}` : styles.barFill} ${motion.grow}`}
              style={nth(index, { "--share": bar.share, "--step": "70ms" })}
            />
            {target !== undefined && (
              <i className={styles.barTarget} style={css({ "--share": target })} />
            )}
          </span>
          <b className={styles.barValue}>{bar.value}</b>
          {bar.note !== undefined && <small className={styles.barNote}>{bar.note}</small>}
        </li>
      ))}
    </Stage>
  );
}

/** Vertical columns with their values on top and names below. */
export function Columns({
  columns,
  label,
  tone = "yolk",
}: {
  columns: ReadonlyArray<{
    key: string;
    name: ReactNode;
    share: number;
    value?: string;
    marked?: boolean;
  }>;
  label: string;
  tone?: "yolk" | "ink";
}) {
  return (
    <Stage
      as="ol"
      className={styles.columns}
      data-tone={tone}
      aria-label={label}
      style={css({ "--count": columns.length })}
    >
      {columns.map((column, index) => (
        <li key={column.key} className={styles.column}>
          <b className={styles.columnValue}>{column.value ?? ""}</b>
          <i
            className={`${column.marked ? `${styles.columnBar} ${styles.barMarked}` : styles.columnBar} ${motion.grow}`}
            style={nth(index, {
              "--share": Math.max(0, Math.min(1, column.share)),
              "--step": "90ms",
            })}
          />
          <span className={styles.columnName}>{column.name}</span>
        </li>
      ))}
    </Stage>
  );
}

/** Practice per day for the last weeks, a square a day, darker for more. */
export function Calendar({
  minutesByDay,
  weeks = 20,
  now,
}: {
  minutesByDay: ReadonlyMap<string, number>;
  weeks?: number;
  now: number;
}) {
  const today = new Date(now);
  today.setHours(12, 0, 0, 0);
  // Start on the Monday `weeks` weeks back.
  const start = new Date(today);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - (weeks - 1) * 7);
  const cells: { day: string; minutes: number; future: boolean }[] = [];
  for (let at = new Date(start); cells.length < weeks * 7; at.setDate(at.getDate() + 1)) {
    const pad = (value: number) => String(value).padStart(2, "0");
    const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
    cells.push({ day, minutes: minutesByDay.get(day) ?? 0, future: at > today });
  }
  // Shades are quarters of your own practice days, so a light week still
  // shows its pattern whether your days are two minutes or twenty.
  const busy = [...minutesByDay.values()].filter((minutes) => minutes > 0).sort((a, b) => a - b);
  const cut = (q: number) => busy[Math.floor((busy.length - 1) * q)] ?? 0;
  const level = (minutes: number) =>
    minutes === 0
      ? 0
      : minutes <= cut(0.25)
        ? 1
        : minutes <= cut(0.5)
          ? 2
          : minutes <= cut(0.75)
            ? 3
            : 4;
  // A month's name sits above the first week that starts in it.
  const months: { column: number; name: string }[] = [];
  for (let week = 0; week < weeks; week++) {
    const first = cells[week * 7]?.day ?? "";
    const date = new Date(`${first}T12:00`);
    const previous = week > 0 ? new Date(`${cells[(week - 1) * 7]?.day}T12:00`) : null;
    if (week === 0 ? date.getDate() <= 7 : previous?.getMonth() !== date.getMonth()) {
      months.push({ column: week, name: date.toLocaleDateString(undefined, { month: "short" }) });
    }
  }
  return (
    <Stage className={styles.calendar} style={css({ "--weeks": weeks })}>
      {months.map((month) => (
        <span
          key={`${month.column}`}
          className={styles.calendarMonth}
          style={{ gridColumn: month.column + 2, gridRow: 1 }}
        >
          {month.name}
        </span>
      ))}
      {["Mon", "Wed", "Fri"].map((name, index) => (
        <span
          key={name}
          className={styles.calendarDay}
          style={{ gridColumn: 1, gridRow: 2 + index * 2 }}
        >
          {name}
        </span>
      ))}
      {cells.map((cell, index) => (
        <i
          key={cell.day}
          className={motion.ripple}
          style={{
            gridColumn: Math.floor(index / 7) + 2,
            gridRow: (index % 7) + 2,
            ...nth(Math.floor(index / 7) + (index % 7), { "--step": "14ms" }),
          }}
          data-level={cell.future ? undefined : level(cell.minutes)}
          title={
            cell.future
              ? undefined
              : `${new Date(`${cell.day}T12:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}: ${Math.round(cell.minutes)} min`
          }
        />
      ))}
    </Stage>
  );
}

interface Axis {
  readonly min: number;
  readonly max: number;
}

// Small enough that 19 px text stays readable when the plot shrinks to a
// column; the frame keeps that size and the browser scales it.
const W = 460;
const H = 290;
const PAD = { top: 34, right: 18, bottom: 50, left: 48 };
const innerW = W - PAD.left - PAD.right;
const innerH = H - PAD.top - PAD.bottom;
const sx = (axis: Axis, value: number) =>
  PAD.left + ((value - axis.min) / (axis.max - axis.min || 1)) * innerW;
const sy = (axis: Axis, value: number) =>
  PAD.top + (1 - (value - axis.min) / (axis.max - axis.min || 1)) * innerH;

function Frame({
  x,
  y,
  xTicks,
  yTicks,
  xLabel,
  yLabel,
  label,
  children,
}: {
  x: Axis;
  y: Axis;
  xTicks: ReadonlyArray<{ at: number; text: string }>;
  yTicks: ReadonlyArray<{ at: number; text: string }>;
  xLabel: string;
  yLabel: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <Stage as="svg" className={styles.plot} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {yTicks.map((tick) => (
        <g key={`y${tick.at}`}>
          <line
            className={styles.grid}
            x1={PAD.left}
            x2={W - PAD.right}
            y1={sy(y, tick.at)}
            y2={sy(y, tick.at)}
          />
          <text className={styles.tick} x={PAD.left - 8} y={sy(y, tick.at) + 5} textAnchor="end">
            {tick.text}
          </text>
        </g>
      ))}
      {xTicks.map((tick) => (
        <text
          key={`x${tick.at}`}
          className={styles.tick}
          x={sx(x, tick.at)}
          y={H - PAD.bottom + 24}
          textAnchor="middle"
        >
          {tick.text}
        </text>
      ))}
      <text className={styles.axisLabel} x={W - PAD.right} y={H - 2} textAnchor="end">
        {xLabel}
      </text>
      <text className={styles.axisLabel} x={0} y={16}>
        {yLabel}
      </text>
      {children}
    </Stage>
  );
}

const niceTicks = (axis: Axis, count = 4) => {
  const step = (axis.max - axis.min) / count;
  return Array.from({ length: count + 1 }, (_, index) => axis.min + step * index);
};

export function ProgressChart({
  runs,
  curve,
  target,
}: {
  runs: ReadonlyArray<{ minutes: number; wpm: number }>;
  curve: { exponent: number; at: (minutes: number) => number; minutesTo: number | null } | null;
  target: number;
}) {
  const last = runs.at(-1)?.minutes ?? 1;
  const horizon =
    curve?.minutesTo && curve.minutesTo > 0
      ? Math.min(last + curve.minutesTo * 1.1, last * 4)
      : last * 1.15;
  const speeds = runs.map((run) => run.wpm);
  const x: Axis = { min: 0, max: horizon };
  const low = Math.min(...speeds, target);
  const high = Math.max(...speeds, target);
  const y: Axis = {
    min: Math.max(0, Math.floor((low - 8) / 10) * 10),
    max: Math.ceil((high + 8) / 10) * 10,
  };
  const line = (from: number, to: number) => {
    if (!curve) return "";
    const steps = 40;
    return Array.from({ length: steps + 1 }, (_, index) => {
      const minutes = Math.max(0.5, from + ((to - from) * index) / steps);
      return `${index ? "L" : "M"}${sx(x, minutes).toFixed(1)} ${sy(y, curve.at(minutes)).toFixed(1)}`;
    }).join("");
  };
  const minutesText = (value: number) =>
    value >= 120 ? `${(value / 60).toFixed(value >= 600 ? 0 : 1)} h` : `${Math.round(value)} min`;
  return (
    <Frame
      x={x}
      y={y}
      label="Flow speed against total practice time, with the fitted curve and its projection"
      xLabel="total practice"
      yLabel="wpm"
      xTicks={niceTicks(x, 4).map((at) => ({ at, text: minutesText(at) }))}
      yTicks={niceTicks(y, 4).map((at) => ({ at, text: String(Math.round(at)) }))}
    >
      <line
        className={styles.target}
        x1={PAD.left}
        x2={W - PAD.right}
        y1={sy(y, target)}
        y2={sy(y, target)}
      />
      <text className={styles.targetText} x={W - PAD.right} y={sy(y, target) - 8} textAnchor="end">
        target {target}
      </text>
      {runs.map((run) => (
        <circle
          key={`${run.minutes}-${run.wpm}`}
          className={styles.dot}
          cx={sx(x, run.minutes)}
          cy={sy(y, run.wpm)}
          r="5"
        />
      ))}
      {curve && <path className={styles.fit} d={line(0.5, last)} />}
      {curve && <path className={styles.projection} d={line(last, horizon)} />}
    </Frame>
  );
}

/** Each run's speed against its accuracy, and the line through them. */
export function Scatter({
  points,
  fit,
}: {
  points: ReadonlyArray<{ wpm: number; accuracy: number }>;
  fit: { slope: number; intercept: number } | null;
}) {
  const speeds = points.map((point) => point.wpm);
  const accuracies = points.map((point) => point.accuracy * 100);
  const x: Axis = {
    min: Math.floor((Math.min(...speeds) - 5) / 10) * 10,
    max: Math.ceil((Math.max(...speeds) + 5) / 10) * 10,
  };
  const y: Axis = { min: Math.max(0, Math.floor(Math.min(...accuracies) - 2)), max: 100 };
  return (
    <Frame
      x={x}
      y={y}
      label="Each run's speed against its first try accuracy"
      xLabel="wpm"
      yLabel="first try %"
      xTicks={niceTicks(x, 4).map((at) => ({ at, text: String(Math.round(at)) }))}
      yTicks={niceTicks(y, 4).map((at) => ({ at, text: String(Math.round(at)) }))}
    >
      {points.map((point, index) => (
        <circle
          // biome-ignore lint/suspicious/noArrayIndexKey: runs can share a speed and accuracy
          key={index}
          className={`${styles.dot} ${motion.pop}`}
          style={nth(index, { "--step": `${Math.max(2, 900 / points.length)}ms` })}
          cx={sx(x, point.wpm)}
          cy={sy(y, point.accuracy * 100)}
          r="5.5"
        />
      ))}
      {fit && (
        <line
          className={`${styles.fit} ${motion.draw}`}
          pathLength={1}
          style={nth(0, { "--after": "900ms" })}
          x1={sx(x, x.min)}
          x2={sx(x, x.max)}
          y1={sy(y, Math.min(100, (fit.intercept + fit.slope * x.min) * 100))}
          y2={sy(y, Math.min(100, (fit.intercept + fit.slope * x.max) * 100))}
        />
      )}
    </Frame>
  );
}

/** Predicted against observed slip rate. Points on the diagonal are right. */
export function CalibrationPlot({
  points,
}: {
  points: ReadonlyArray<{ predicted: number; observed: number; keys: number }>;
}) {
  const top = Math.min(
    1,
    Math.ceil(
      Math.max(0.05, ...points.flatMap((point) => [point.predicted, point.observed])) * 20,
    ) / 20,
  );
  const axis: Axis = { min: 0, max: top };
  const pct = (value: number) => `${Math.round(value * 100)}%`;
  const ticks = niceTicks(axis, 4).map((at) => ({ at, text: pct(at) }));
  const biggest = Math.max(...points.map((point) => point.keys));
  return (
    <Frame
      x={axis}
      y={axis}
      label="Predicted slip chance against how often a slip happened"
      xLabel="predicted"
      yLabel="happened"
      xTicks={ticks}
      yTicks={ticks}
    >
      <line
        className={styles.diagonal}
        x1={sx(axis, 0)}
        y1={sy(axis, 0)}
        x2={sx(axis, top)}
        y2={sy(axis, top)}
      />
      {points.map((point, index) => (
        <circle
          key={point.predicted}
          className={`${styles.calibrationDot} ${motion.pop}`}
          style={nth(index, { "--step": "120ms", "--after": "300ms" })}
          cx={sx(axis, point.predicted)}
          cy={sy(axis, point.observed)}
          r={4 + 8 * Math.sqrt(point.keys / biggest)}
        />
      ))}
    </Frame>
  );
}

/**
 * Letter pairs as a grid: rows are the first letter, columns the second.
 * Each cell is shaded by how slow the transition is against your typical
 * pair, and crossed when it slips often.
 */
export function PairGrid({
  letters,
  cell,
}: {
  letters: ReadonlyArray<string>;
  cell: (first: string, second: string) => { slow: number; slips: boolean; ms: number } | null;
}) {
  return (
    <Stage
      className={styles.pairGrid}
      style={css({ "--size": letters.length + 1 })}
      role="img"
      aria-label="Time for each letter pair, first letter down the side, stronger color is slower"
    >
      <span />
      {letters.map((letter) => (
        <span key={letter} className={styles.pairHead}>
          {letter}
        </span>
      ))}
      {letters.map((first, row) => (
        <div key={first} className={styles.pairRow}>
          <span className={styles.pairHead}>{first}</span>
          {letters.map((second, column) => {
            const value = cell(first, second);
            return (
              <i
                key={second}
                className={`${value?.slips ? `${styles.pairCell} ${styles.pairSlips}` : styles.pairCell} ${motion.ripple}`}
                data-empty={value === null || undefined}
                style={nth(row + column, { "--slow": value?.slow ?? 0, "--step": "35ms" })}
                title={
                  value
                    ? `${first}${second}: ${Math.round(value.ms)} ms`
                    : `${first}${second}: not enough yet`
                }
              />
            );
          })}
        </div>
      ))}
    </Stage>
  );
}
