import { useId, useMemo, useState } from "react";
import { useWidth } from "../page/useWidth.js";
import { milestones, rolling } from "./filters.js";
import { useSeen, useTween } from "./motion.js";
import styles from "./RunsChart.module.css";
import type { Typed } from "./types.js";

const LEFT = 40;
const RIGHT = 14;
const TOP = 16;
const SPEED_H = 230;
const ACC_H = 110;
const GAP = 34;
const BOTTOM = 26;

const niceTop = (value: number) => Math.max(40, Math.ceil((value * 1.08) / 20) * 20);
const date = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/**
 * Every run in order: one dot each, the average of the last 10 and of the
 * last 100 as lines, and your best so far as a dashed step. First try
 * accuracy gets its own panel below on its own scale, sharing the same runs
 * left to right, rather than a second axis on the same plot.
 */
export function RunsChart({ runs }: { runs: ReadonlyArray<Typed> }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [stageRef, seen] = useSeen<HTMLElement>(0.3);
  // The chart replays your runs from the first, once, when it comes into view.
  const t = useTween(seen && width > 0, 2800);
  const clip = useId();
  const n = runs.length;
  // The series, worked out once per history rather than once per frame.
  const { speeds, accuracy, ten, hundred, accTen, bestSoFar } = useMemo(() => {
    const speeds = runs.map((item) => item.s.wpm ?? 0);
    const accuracy = runs.map((item) => item.s.firstAttemptAccuracy ?? null);
    let running = 0;
    return {
      speeds,
      accuracy,
      ten: rolling(speeds, 10),
      hundred: speeds.length >= 100 ? rolling(speeds, 100) : [],
      accTen: rolling(
        accuracy.map((value) => value ?? 0),
        10,
      ),
      bestSoFar: speeds.map((value) => {
        running = Math.max(running, value);
        return running;
      }),
    };
  }, [runs]);

  const top = niceTop(Math.max(...speeds, 0));
  const accValues = accuracy.filter((value): value is number => value !== null);
  // Accuracy lives near the top, so the panel starts where your runs start.
  const accLow = Math.max(0, Math.floor((Math.min(...accValues, 1) - 0.01) * 20) / 20);
  const height = TOP + SPEED_H + GAP + ACC_H + BOTTOM;
  const inner = Math.max(1, width - LEFT - RIGHT);
  const x = (index: number) => LEFT + (n <= 1 ? inner / 2 : (index / (n - 1)) * inner);
  const ySpeed = (wpm: number) => TOP + (1 - wpm / top) * SPEED_H;
  const accTop = TOP + SPEED_H + GAP;
  const yAcc = (value: number) =>
    accTop + (1 - (Math.max(value, accLow) - accLow) / (1 - accLow || 1)) * ACC_H;
  const line = (values: ReadonlyArray<number | null>, y: (value: number) => number) => {
    let d = "";
    let pen = false;
    values.forEach((value, index) => {
      if (value === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const step = bestSoFar
    .map((value, index) => {
      const at = `${x(index).toFixed(1)},${ySpeed(value).toFixed(1)}`;
      if (index === 0) return `M${at}`;
      return `H${x(index).toFixed(1)}V${ySpeed(value).toFixed(1)}`;
    })
    .join("");
  const dates = n >= 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [0];
  const last = runs.at(-1);
  const label = `${n} Flow runs from ${date(runs[0]?.at ?? 0)} to ${date(last?.at ?? 0)}. Average of the last 10: ${Math.round(ten.at(-1) ?? speeds.at(-1) ?? 0)} words per minute. Best ${Math.round(bestSoFar.at(-1) ?? 0)}.`;

  const pick = (clientX: number) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box || n === 0) return;
    const index = Math.round(((clientX - box.left - LEFT) / inner) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, index)));
  };
  const item = hover === null ? null : runs[hover];
  const flags = milestones(ten);
  const reveal = LEFT + t * inner;
  const pen = Math.round(t * (n - 1));
  const penWpm = ten[pen] ?? speeds[pen] ?? 0;
  const replaying = t > 0 && t < 1;
  // Labels too close to the last one would overlap, so they keep their dot only.
  let lastLabel = Number.NEGATIVE_INFINITY;
  const labelled = flags.map((flag) => {
    const show = x(flag.index) - lastLabel >= 46;
    if (show) lastLabel = x(flag.index);
    return show;
  });

  // Every dot and line, drawn once per size: the replay only moves the clip
  // and the pen, so a long history stays smooth while it plays.
  // biome-ignore lint/correctness/useExhaustiveDependencies: everything here follows from runs and width
  const layer = useMemo(
    () => (
      <>
        <path className={styles.best} d={step} />
        {speeds.map((value, index) => (
          <circle
            key={runs[index]?.run.finishedAt ?? index}
            className={styles.dot}
            cx={x(index)}
            cy={ySpeed(value)}
            r={2.6}
          />
        ))}
        <path className={styles.hundred} d={line(hundred, ySpeed)} />
        <path className={styles.ten} d={line(ten, ySpeed)} />

        {accuracy.map((value, index) =>
          value === null ? null : (
            <circle
              key={runs[index]?.run.finishedAt ?? index}
              className={styles.accDot}
              cx={x(index)}
              cy={yAcc(value)}
              r={2.2}
            />
          ),
        )}
        <path className={styles.accTen} d={line(accTen, yAcc)} />
      </>
    ),
    [runs, width],
  );

  return (
    <figure className={styles.chart} ref={stageRef}>
      <div
        ref={boxRef}
        className={styles.box}
        style={{ height }}
        role="img"
        aria-label={label}
        onPointerMove={(event) => pick(event.clientX)}
        onPointerDown={(event) => pick(event.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {[0, top / 2, top].map((value) => (
              <g key={`s${value}`}>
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
            <text className={styles.panel} x={LEFT} y={TOP - 4}>
              wpm
            </text>
            {[accLow, (accLow + 1) / 2, 1].map((value) => (
              <g key={`a${value}`}>
                <line
                  className={styles.grid}
                  x1={LEFT}
                  x2={width - RIGHT}
                  y1={yAcc(value)}
                  y2={yAcc(value)}
                />
                <text
                  className={styles.axis}
                  x={LEFT - 8}
                  y={yAcc(value)}
                  dy="0.32em"
                  textAnchor="end"
                >
                  {Math.round(value * 100)}
                </text>
              </g>
            ))}
            <text className={styles.panel} x={LEFT} y={accTop - 8}>
              first try %
            </text>
            {dates.map((index) => (
              <text
                key={index}
                className={styles.axis}
                x={x(index)}
                y={height - 6}
                textAnchor={index === 0 ? "start" : index === n - 1 ? "end" : "middle"}
              >
                {date(runs[index]?.at ?? 0)}
              </text>
            ))}

            <defs>
              <clipPath id={clip}>
                <rect x={0} y={0} width={reveal + 3} height={height} />
              </clipPath>
            </defs>
            <g clipPath={`url(#${clip})`}>{layer}</g>

            {flags.map((flag, index) => {
              const fx = x(flag.index);
              const fy = ySpeed(ten[flag.index] ?? flag.wpm);
              return (
                <g key={flag.wpm} className={styles.flag} data-on={fx <= reveal || undefined}>
                  <line className={styles.flagPole} x1={fx} x2={fx} y1={TOP + 14} y2={fy} />
                  <circle className={styles.flagDot} cx={fx} cy={fy} r={5} />
                  {labelled[index] && (
                    <text className={styles.flagText} x={fx} y={TOP + 8} textAnchor="middle">
                      {flag.wpm}
                    </text>
                  )}
                </g>
              );
            })}

            {replaying && (
              <g>
                <line
                  className={styles.penLine}
                  x1={reveal}
                  x2={reveal}
                  y1={TOP}
                  y2={accTop + ACC_H}
                />
                <circle className={styles.pen} cx={x(pen)} cy={ySpeed(penWpm)} r={6} />
              </g>
            )}

            {hover !== null && item && (
              <g>
                <line
                  className={styles.cross}
                  x1={x(hover)}
                  x2={x(hover)}
                  y1={TOP}
                  y2={accTop + ACC_H}
                />
                <circle
                  className={styles.focus}
                  cx={x(hover)}
                  cy={ySpeed(speeds[hover] ?? 0)}
                  r={5}
                />
                {accuracy[hover] !== null && (
                  <circle
                    className={styles.focus}
                    cx={x(hover)}
                    cy={yAcc(accuracy[hover] ?? 0)}
                    r={4}
                  />
                )}
              </g>
            )}
          </svg>
        )}
        {replaying && (
          <div
            className={styles.penTip}
            style={{ left: Math.min(Math.max(x(pen), 60), width - 60), top: ySpeed(penWpm) - 54 }}
            aria-hidden="true"
          >
            <b>{Math.round(penWpm)}</b> wpm
            <span>{date(runs[pen]?.at ?? 0)}</span>
          </div>
        )}
        {hover !== null && item && width > 0 && (
          <div
            className={styles.tip}
            style={{ left: Math.min(Math.max(x(hover), 90), width - 90) }}
          >
            <span className={styles.tipDate}>
              {new Date(item.at).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </span>
            <span>
              <b>{Math.round(item.s.wpm ?? 0)}</b> wpm
            </span>
            <span>
              <b>{Math.round(item.s.rawWpm ?? 0)}</b> raw
            </span>
            {typeof item.s.firstAttemptAccuracy === "number" && (
              <span>
                <b>{(item.s.firstAttemptAccuracy * 100).toFixed(1)}%</b>
              </span>
            )}
          </div>
        )}
      </div>
      <figcaption className={styles.legend}>
        <span>
          <i className={styles.keyDot} aria-hidden="true" /> a run
        </span>
        <span>
          <i className={styles.keyTen} aria-hidden="true" /> average of 10
        </span>
        {n >= 100 && (
          <span>
            <i className={styles.keyHundred} aria-hidden="true" /> average of 100
          </span>
        )}
        <span>
          <i className={styles.keyBest} aria-hidden="true" /> best so far
        </span>
        {flags.length > 0 && (
          <span>
            <i className={styles.keyFlag} aria-hidden="true" /> average of 10 first reached
          </span>
        )}
      </figcaption>
    </figure>
  );
}
