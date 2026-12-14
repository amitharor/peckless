import { dayOf } from "@peckless/core";
import { useState } from "react";
import { useWidth } from "../page/useWidth.js";
import styles from "./Activity.module.css";
import { motion, nth, Stage } from "./motion.js";
import type { Typed } from "./types.js";

const LEFT = 40;
const RIGHT = 14;

/** How many runs fell in each 10 wpm band, with your median and your last run marked. */
export function Histogram({ runs }: { runs: ReadonlyArray<Typed> }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const speeds = runs.map((item) => item.s.wpm ?? 0);
  if (speeds.length < 3) return null;
  const low = Math.floor(Math.min(...speeds) / 10) * 10;
  const high = Math.floor(Math.max(...speeds) / 10) * 10;
  const bands: { from: number; count: number }[] = [];
  for (let from = low; from <= high; from += 10) bands.push({ from, count: 0 });
  for (const speed of speeds) {
    const band = bands[Math.floor(speed / 10) - low / 10];
    if (band) band.count++;
  }
  const sorted = [...speeds].sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const last = speeds.at(-1) ?? 0;
  const most = Math.max(...bands.map((band) => band.count));
  const height = 200;
  const top = 18;
  const bottom = 24;
  const inner = Math.max(1, width - LEFT - RIGHT);
  const slot = inner / bands.length;
  const y = (count: number) => top + (1 - count / most) * (height - top - bottom);
  const xOf = (wpm: number) => LEFT + ((wpm - low) / (bands.length * 10)) * inner;
  const label = `${speeds.length} runs from ${Math.round(sorted[0] ?? 0)} to ${Math.round(sorted.at(-1) ?? 0)} wpm. Most fall between ${bands.find((band) => band.count === most)?.from} and ${(bands.find((band) => band.count === most)?.from ?? 0) + 9}. Median ${Math.round(mid)}.`;

  return (
    <Stage as="figure" className={styles.figure}>
      <div
        ref={boxRef}
        className={styles.box}
        style={{ height }}
        role="img"
        aria-label={label}
        onPointerMove={(event) => {
          const box = boxRef.current?.getBoundingClientRect();
          if (!box) return;
          const index = Math.floor((event.clientX - box.left - LEFT) / slot);
          setHover(index >= 0 && index < bands.length ? index : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            <line className={styles.base} x1={LEFT} x2={width - RIGHT} y1={y(0)} y2={y(0)} />
            {bands.map((band, index) => (
              <g key={band.from}>
                <rect
                  className={`${hover === index ? styles.barOn : styles.bar} ${motion.lift}`}
                  style={nth(index, { "--step": "90ms" })}
                  x={LEFT + index * slot + 1}
                  y={y(band.count)}
                  width={Math.max(1, slot - 2)}
                  height={y(0) - y(band.count)}
                  rx={4}
                />
                {(bands.length <= 12 || index % 2 === 0) && (
                  <text
                    className={styles.axis}
                    x={LEFT + index * slot}
                    y={height - 6}
                    textAnchor="middle"
                  >
                    {band.from}
                  </text>
                )}
                {index === bands.length - 1 && (
                  <text
                    className={styles.axis}
                    x={LEFT + bands.length * slot}
                    y={height - 6}
                    textAnchor="middle"
                  >
                    {band.from + 10}
                  </text>
                )}
              </g>
            ))}
            <g
              className={motion.rise}
              style={nth(0, { "--after": `${bands.length * 90 + 300}ms` })}
            >
              <line className={styles.median} x1={xOf(mid)} x2={xOf(mid)} y1={top - 6} y2={y(0)} />
              <text className={styles.markLabel} x={xOf(mid)} y={top - 8} textAnchor="middle">
                median {Math.round(mid)}
              </text>
            </g>
            <circle
              className={`${styles.last} ${motion.pop}`}
              style={nth(0, { "--after": `${bands.length * 90 + 600}ms` })}
              cx={xOf(last)}
              cy={y(0)}
              r={5}
            />
          </svg>
        )}
        {hover !== null && bands[hover] && width > 0 && (
          <div
            className={styles.tip}
            style={{ left: Math.min(Math.max(LEFT + hover * slot + slot / 2, 70), width - 70) }}
          >
            <b>
              {bands[hover].from} to {bands[hover].from + 9}
            </b>
            <span>
              <b>{bands[hover].count}</b> {bands[hover].count === 1 ? "run" : "runs"}
            </span>
          </div>
        )}
      </div>
      <figcaption className={styles.legend}>
        <span>wpm, in bands of 10</span>
        <span>
          <i className={styles.keyLast} aria-hidden="true" /> your last run
        </span>
      </figcaption>
    </Stage>
  );
}

/**
 * Minutes typed each day as bars, and that day's average speed below on its
 * own scale. Days without practice stay empty so gaps show.
 */
export function Daily({
  typed,
  speedRuns,
  days,
  now,
}: {
  typed: ReadonlyArray<Typed>;
  speedRuns: ReadonlyArray<Typed>;
  days: number;
  now: number;
}) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const list: { day: string; minutes: number; runs: number; speeds: number[] }[] = [];
  for (let back = days - 1; back >= 0; back--) {
    list.push({ day: dayOf(now - back * 86_400_000), minutes: 0, runs: 0, speeds: [] });
  }
  const index = new Map(list.map((entry, at) => [entry.day, at]));
  for (const item of typed) {
    const entry = list[index.get(dayOf(item.at)) ?? -1];
    if (!entry) continue;
    entry.minutes += (item.s.elapsedMs ?? 0) / 60_000;
    entry.runs++;
  }
  for (const item of speedRuns) {
    list[index.get(dayOf(item.at)) ?? -1]?.speeds.push(item.s.wpm ?? 0);
  }
  const average = (values: number[]) =>
    values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const speeds = list.map((entry) => average(entry.speeds));
  const most = Math.max(1, ...list.map((entry) => entry.minutes));
  const known = speeds.filter((value): value is number => value !== null);
  const slow = known.length ? Math.floor((Math.min(...known) - 5) / 10) * 10 : 0;
  const fast = known.length ? Math.ceil((Math.max(...known) + 5) / 10) * 10 : 100;
  const barH = 120;
  const speedH = 90;
  const gap = 30;
  const top = 18;
  const height = top + barH + gap + speedH + 24;
  const inner = Math.max(1, width - LEFT - RIGHT);
  const slot = inner / list.length;
  const yBar = (minutes: number) => top + (1 - minutes / most) * barH;
  const speedTop = top + barH + gap;
  const ySpeed = (wpm: number) => speedTop + (1 - (wpm - slow) / (fast - slow || 1)) * speedH;
  const cx = (at: number) => LEFT + at * slot + slot / 2;
  let d = "";
  let pen = false;
  speeds.forEach((value, at) => {
    if (value === null) return;
    d += `${pen ? "L" : "M"}${cx(at).toFixed(1)},${ySpeed(value).toFixed(1)}`;
    pen = true;
  });
  const label = (day: string) =>
    new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const ticks = [0, Math.floor((list.length - 1) / 2), list.length - 1];
  const active = list.filter((entry) => entry.minutes > 0).length;
  const total = list.reduce((sum, entry) => sum + entry.minutes, 0);
  const summary = `${active} of the last ${days} days with practice, ${Math.round(total)} minutes in all.`;
  const entry = hover === null ? null : list[hover];

  return (
    <Stage as="figure" className={styles.figure}>
      <div
        ref={boxRef}
        className={styles.box}
        style={{ height }}
        role="img"
        aria-label={summary}
        onPointerMove={(event) => {
          const box = boxRef.current?.getBoundingClientRect();
          if (!box) return;
          const at = Math.floor((event.clientX - box.left - LEFT) / slot);
          setHover(at >= 0 && at < list.length ? at : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            <text className={styles.panel} x={LEFT} y={top - 6}>
              minutes
            </text>
            {[0, most].map((value) => (
              <text
                key={value}
                className={styles.axis}
                x={LEFT - 8}
                y={yBar(value)}
                dy="0.32em"
                textAnchor="end"
              >
                {Math.round(value)}
              </text>
            ))}
            <line className={styles.base} x1={LEFT} x2={width - RIGHT} y1={yBar(0)} y2={yBar(0)} />
            {list.map((each, at) =>
              each.minutes > 0 ? (
                <rect
                  key={each.day}
                  className={`${hover === at ? styles.barOn : styles.bar} ${motion.lift}`}
                  style={nth(at, { "--step": `${Math.min(30, 900 / list.length)}ms` })}
                  x={LEFT + at * slot + Math.min(1, slot * 0.15)}
                  y={yBar(each.minutes)}
                  width={Math.max(1, slot - Math.min(2, slot * 0.3))}
                  height={Math.max(2, yBar(0) - yBar(each.minutes))}
                  rx={Math.min(3, slot / 3)}
                />
              ) : null,
            )}
            <text className={styles.panel} x={LEFT} y={speedTop - 8}>
              average wpm
            </text>
            {[slow, fast].map((value) => (
              <g key={value}>
                <line
                  className={styles.grid}
                  x1={LEFT}
                  x2={width - RIGHT}
                  y1={ySpeed(value)}
                  y2={ySpeed(value)}
                />
                <text
                  className={styles.axis}
                  x={LEFT - 8}
                  y={ySpeed(value)}
                  dy="0.32em"
                  textAnchor="end"
                >
                  {value}
                </text>
              </g>
            ))}
            <path
              className={`${styles.speed} ${motion.draw}`}
              pathLength={1}
              style={nth(0, { "--after": "500ms" })}
              d={d}
            />
            {speeds.map((value, at) =>
              value === null ? null : (
                <circle
                  key={list[at]?.day ?? at}
                  className={`${styles.speedDot} ${motion.pop}`}
                  style={nth(at, {
                    "--step": `${Math.min(30, 1400 / list.length)}ms`,
                    "--after": "500ms",
                  })}
                  cx={cx(at)}
                  cy={ySpeed(value)}
                  r={hover === at ? 5 : 3}
                />
              ),
            )}
            {ticks.map((at) => (
              <text
                key={at}
                className={styles.axis}
                x={cx(at)}
                y={height - 6}
                textAnchor={at === 0 ? "start" : at === list.length - 1 ? "end" : "middle"}
              >
                {label(list[at]?.day ?? "")}
              </text>
            ))}
          </svg>
        )}
        {entry && hover !== null && width > 0 && (
          <div
            className={styles.tip}
            style={{ left: Math.min(Math.max(cx(hover), 90), width - 90) }}
          >
            <b>{label(entry.day)}</b>
            <span>
              <b>{Math.round(entry.minutes)}</b> min
            </span>
            <span>
              <b>{entry.runs}</b> {entry.runs === 1 ? "run" : "runs"}
            </span>
            {speeds[hover] !== null && (
              <span>
                <b>{Math.round(speeds[hover] ?? 0)}</b> wpm
              </span>
            )}
          </div>
        )}
      </div>
    </Stage>
  );
}
