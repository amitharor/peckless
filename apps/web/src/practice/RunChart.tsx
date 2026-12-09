import { useEffect, useRef, useState } from "react";
import styles from "./RunChart.module.css";

export interface RunSeries {
  /** Average speed of correct keys up to each second. */
  readonly wpm: ReadonlyArray<number>;
  /** Everything typed within each second. */
  readonly raw: ReadonlyArray<number>;
  /** First try slips within each second. */
  readonly slips: ReadonlyArray<number>;
}

const HEIGHT_FULL = 200;
const HEIGHT_SMALL = 120;
const LEFT = 36;
const RIGHT = 12;
const TOP = 22;
const BOTTOM = 26;

/** A round top for the axis: 40, 60, 80, 100, 120 and so on. */
const niceTop = (value: number) => Math.max(40, Math.ceil((value * 1.08) / 20) * 20);

/** Ticks every 1, 5, 10 or 20 seconds, so there are never more than a dozen. */
function secondTicks(seconds: number): number[] {
  const step = seconds <= 12 ? 1 : seconds <= 40 ? 5 : seconds <= 80 ? 10 : 20;
  const ticks = [1];
  for (let at = step; at <= seconds; at += step) if (at !== 1) ticks.push(at);
  return ticks;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * One run second by second: speed so far as the bold line, raw speed in each
 * second as the faint one, slips marked along the top, and the best for
 * this length as a dashed rule. Hover or tap for the numbers at any second.
 */
export function RunChart({
  series,
  best = null,
  small = false,
}: {
  series: RunSeries;
  best?: number | null;
  small?: boolean;
}) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const seconds = series.wpm.length;
  if (seconds < 2) return null;

  const height = small ? HEIGHT_SMALL : HEIGHT_FULL;
  const top = niceTop(Math.max(...series.wpm, ...series.raw, best ?? 0));
  const inner = Math.max(1, width - LEFT - RIGHT);
  const x = (second: number) => LEFT + ((second - 1) / (seconds - 1)) * inner;
  const y = (wpm: number) => TOP + (1 - Math.min(wpm, top) / top) * (height - TOP - BOTTOM);
  const path = (values: ReadonlyArray<number>) =>
    values.map((value, index) => `${index ? "L" : "M"}${x(index + 1)},${y(value)}`).join("");
  const grid = [0, top / 2, top];
  const totalSlips = series.slips.reduce((sum, count) => sum + count, 0);
  const final = series.wpm.at(-1) ?? 0;
  const label = `Speed through ${seconds} seconds, ending at ${Math.round(final)} words per minute, raw speed from ${Math.round(Math.min(...series.raw))} to ${Math.round(Math.max(...series.raw))}, ${totalSlips} ${totalSlips === 1 ? "slip" : "slips"}${best ? `, best ${Math.round(best)}` : ""}.`;

  const at = hover === null ? null : hover;
  const pick = (clientX: number) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    const second = Math.round(((clientX - box.left - LEFT) / inner) * (seconds - 1)) + 1;
    setHover(Math.min(seconds, Math.max(1, second)));
  };

  return (
    <figure className={small ? styles.small : styles.chart}>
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
            {grid.map((value) => (
              <g key={value}>
                <line
                  className={styles.grid}
                  x1={LEFT}
                  x2={width - RIGHT}
                  y1={y(value)}
                  y2={y(value)}
                />
                <text
                  className={styles.axis}
                  x={LEFT - 8}
                  y={y(value)}
                  dy="0.32em"
                  textAnchor="end"
                >
                  {Math.round(value)}
                </text>
              </g>
            ))}
            {!small &&
              secondTicks(seconds).map((second) => (
                <text
                  key={second}
                  className={styles.axis}
                  x={x(second)}
                  y={height - 6}
                  textAnchor="middle"
                >
                  {second}
                </text>
              ))}
            {best !== null && best > 0 && (
              <g>
                <line
                  className={styles.best}
                  x1={LEFT}
                  x2={width - RIGHT}
                  y1={y(best)}
                  y2={y(best)}
                />
                {!small && (
                  <text
                    className={styles.bestLabel}
                    x={width - RIGHT}
                    y={y(best) - 6}
                    textAnchor="end"
                  >
                    best {Math.round(best)}
                  </text>
                )}
              </g>
            )}
            <path className={styles.raw} d={path(series.raw)} />
            <path className={styles.wpm} d={path(series.wpm)} />
            {series.slips.map((count, index) =>
              count > 0 ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: one mark per second
                <g key={index} transform={`translate(${x(index + 1)},${TOP - 12})`}>
                  <path className={styles.slip} d="M-4,-4L4,4M4,-4L-4,4" />
                  {count > 1 && !small && (
                    <text className={styles.slipCount} x={7} dy="0.35em">
                      {count}
                    </text>
                  )}
                </g>
              ) : null,
            )}
            {at !== null && (
              <g>
                <line
                  className={styles.cross}
                  x1={x(at)}
                  x2={x(at)}
                  y1={TOP - 4}
                  y2={height - BOTTOM}
                />
                <circle
                  className={styles.rawDot}
                  cx={x(at)}
                  cy={y(series.raw[at - 1] ?? 0)}
                  r={4}
                />
                <circle
                  className={styles.wpmDot}
                  cx={x(at)}
                  cy={y(series.wpm[at - 1] ?? 0)}
                  r={5}
                />
              </g>
            )}
          </svg>
        )}
        {at !== null && width > 0 && (
          <div className={styles.tip} style={{ left: Math.min(Math.max(x(at), 70), width - 70) }}>
            <b>{at} s</b>
            <span>
              <b>{Math.round(series.wpm[at - 1] ?? 0)}</b> wpm
            </span>
            <span>
              <b>{Math.round(series.raw[at - 1] ?? 0)}</b> raw
            </span>
            {(series.slips[at - 1] ?? 0) > 0 && (
              <span className={styles.tipSlip}>
                <b>{series.slips[at - 1]}</b> {series.slips[at - 1] === 1 ? "slip" : "slips"}
              </span>
            )}
          </div>
        )}
      </div>
      {!small && (
        <figcaption className={styles.legend}>
          <span>
            <i className={styles.keyWpm} aria-hidden="true" /> wpm so far
          </span>
          <span>
            <i className={styles.keyRaw} aria-hidden="true" /> raw each second
          </span>
          {totalSlips > 0 && (
            <span>
              <i className={styles.keySlip} aria-hidden="true">
                ×
              </i>{" "}
              slip
            </span>
          )}
          {best !== null && best > 0 && (
            <span>
              <i className={styles.keyBest} aria-hidden="true" /> your best
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
