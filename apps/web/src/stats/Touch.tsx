import { type KeyStanding, TOUCH_ORDER, type TouchState } from "@peckless/core";
import { type CSSProperties, useId, useMemo, useState } from "react";
import { useWidth } from "../page/useWidth.js";
import { arrivals, rolling } from "./filters.js";
import { motion, nth, Stage, useSeen, useTween } from "./motion.js";
import styles from "./Touch.module.css";
import type { Typed } from "./types.js";

/**
 * All 26 letters in the order Learn teaches them: learned keys solid, keys
 * in play filled as far as they've come, the rest still to come.
 */
export function Course({
  course,
  standings,
  target,
}: {
  course: TouchState;
  standings: ReadonlyMap<string, KeyStanding>;
  target: number;
}) {
  return (
    <Stage
      as="ol"
      className={styles.course}
      aria-label={`Letters in the order Learn teaches them, toward ${target} wpm`}
    >
      {[...TOUCH_ORDER].map((key, index) => {
        const item = standings.get(key);
        const inPlay = course.keys.includes(key);
        const state = !inPlay ? "later" : item?.learned ? "learned" : "learning";
        const label =
          state === "later"
            ? `${key}: not yet`
            : state === "learned"
              ? `${key}: learned`
              : `${key}: ${Math.round((item?.progress ?? 0) * 100)}% of the way`;
        return (
          <li
            key={key}
            className={`${styles.tile} ${motion.key}`}
            data-state={state}
            data-focus={course.focus?.key === key || undefined}
            data-behind={course.behind.includes(key) || undefined}
            style={nth(index, { "--fill": item?.progress ?? 0, "--step": "35ms" })}
            aria-label={label}
          >
            <span aria-hidden="true">{key}</span>
          </li>
        );
      })}
    </Stage>
  );
}

const HEIGHT = 260;
const LEFT = 40;
const RIGHT = 16;
const TOP = 34;
const BOTTOM = 30;

/**
 * Every Learn lesson in order, its speed as a dot, the average of 10 as a
 * line, and a letter above the lesson where each new key arrived. It
 * replays from the first lesson when it comes into view.
 */
export function Journey({ lessons, target }: { lessons: ReadonlyArray<Typed>; target: number }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [stageRef, seen] = useSeen<HTMLElement>(0.3);
  const t = useTween(seen && width > 0, 2400);
  const [hover, setHover] = useState<number | null>(null);
  const clip = useId();
  // Worked out once per history, not once per frame of the replay.
  const { speeds, ten, came } = useMemo(() => {
    const speeds = lessons.map((lesson) => lesson.s.wpm ?? 0);
    return { speeds, ten: rolling(speeds, 10), came: arrivals(lessons) };
  }, [lessons]);
  const n = speeds.length;
  const inner = Math.max(1, width - LEFT - RIGHT);
  const high = Math.ceil(Math.max(target, ...speeds) / 10) * 10 + 5;
  const x = (index: number) => LEFT + (n === 1 ? inner / 2 : (index / (n - 1)) * inner);
  const y = (wpm: number) => TOP + (1 - wpm / high) * (HEIGHT - TOP - BOTTOM);
  const reveal = LEFT + t * inner;
  const line = ten
    .map((value, index) =>
      value === null ? null : `${x(index).toFixed(1)},${y(value).toFixed(1)}`,
    )
    .filter(Boolean);
  // The starting keys all arrive in the first lesson. Later keys arriving
  // within a few pixels of each other share one label.
  const groups: { index: number; keys: string[] }[] = [];
  for (const [key, index] of [...came].sort((a, b) => a[1] - b[1])) {
    if (index === 0) continue;
    const last = groups.at(-1);
    if (last && x(index) - x(last.index) < 14 + last.keys.length * 16) last.keys.push(key);
    else groups.push({ index, keys: [key] });
  }
  const item = hover === null ? null : lessons[hover];
  // Drawn once per size and hover: the replay only moves the clip.
  // biome-ignore lint/correctness/useExhaustiveDependencies: everything here follows from these
  const layer = useMemo(
    () => (
      <>
        {speeds.map((wpm, index) => (
          <circle
            key={lessons[index]?.run.finishedAt ?? index}
            className={hover === index ? styles.dotOn : styles.dot}
            cx={x(index)}
            cy={y(wpm)}
            r={hover === index ? 5 : 3}
          />
        ))}
        {line.length > 1 && <path className={styles.ten} d={`M${line.join("L")}`} />}
      </>
    ),
    [lessons, width, hover],
  );

  return (
    <figure className={styles.panel} ref={stageRef}>
      <figcaption className={styles.caption}>
        <span>every Learn lesson, wpm; letters mark where each new key arrived</span>
        <span>
          <i className={styles.keyDot} aria-hidden="true" /> lesson{" "}
          <i className={styles.keyLine} aria-hidden="true" /> average of 10{" "}
          <i className={styles.keyTarget} aria-hidden="true" /> {target} wpm target
        </span>
      </figcaption>
      <div className={styles.box} ref={boxRef}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${n} Learn lessons. Letters mark the lesson where each key arrived.`}
            onPointerLeave={() => setHover(null)}
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const at = Math.round(((event.clientX - box.left - LEFT) / inner) * (n - 1));
              setHover(Math.max(0, Math.min(n - 1, at)));
            }}
          >
            {[0, 0.5, 1].map((share) => (
              <g key={share}>
                <line
                  className={styles.grid}
                  x1={LEFT}
                  x2={width - RIGHT}
                  y1={y(high * share)}
                  y2={y(high * share)}
                />
                <text
                  className={styles.axis}
                  x={LEFT - 8}
                  y={y(high * share)}
                  dy="0.35em"
                  textAnchor="end"
                >
                  {Math.round(high * share)}
                </text>
              </g>
            ))}
            <line
              className={styles.target}
              x1={LEFT}
              x2={width - RIGHT}
              y1={y(target)}
              y2={y(target)}
            />
            <defs>
              <clipPath id={clip}>
                <rect x={0} y={0} width={reveal + 4} height={HEIGHT} />
              </clipPath>
            </defs>
            <g clipPath={`url(#${clip})`}>{layer}</g>
            {groups.map((group) => (
              <g
                key={group.keys.join("")}
                className={styles.arrival}
                data-on={x(group.index) <= reveal || undefined}
              >
                <line
                  className={styles.arrivalPole}
                  x1={x(group.index)}
                  x2={x(group.index)}
                  y1={TOP - 8}
                  y2={HEIGHT - BOTTOM}
                />
                <text
                  className={styles.arrivalKey}
                  x={x(group.index)}
                  y={TOP - 14}
                  textAnchor="middle"
                >
                  {group.keys.join(" ")}
                </text>
              </g>
            ))}
            {hover !== null && (
              <line
                className={styles.cursor}
                x1={x(hover)}
                x2={x(hover)}
                y1={TOP}
                y2={HEIGHT - BOTTOM}
              />
            )}
            <text className={styles.axis} x={LEFT} y={HEIGHT - 8}>
              first lesson
            </text>
            <text className={styles.axis} x={width - RIGHT} y={HEIGHT - 8} textAnchor="end">
              lesson {n}
            </text>
          </svg>
        )}
        {item && hover !== null && (
          <div
            className={styles.tip}
            style={{ left: Math.min(Math.max(x(hover), 70), width - 70) } as CSSProperties}
            aria-hidden="true"
          >
            <b>{Math.round(item.s.wpm ?? 0)} wpm</b>
            <span>
              {Math.round((item.s.firstAttemptAccuracy ?? 0) * 100)}% first try · lesson {hover + 1}
            </span>
            <span>
              {new Date(item.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </span>
          </div>
        )}
      </div>
    </figure>
  );
}
