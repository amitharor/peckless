import type { Factor } from "@peckless/core";
import type { CSSProperties, ReactNode } from "react";
import { motion, nth, Stage } from "./motion.js";
import styles from "./Stats.module.css";

/**
 * Pieces shared by the report pages (Stats and Lab). See the table of
 * pieces in docs/design.md: each exists once, here or in charts.tsx.
 */

const css = (vars: Record<string, number | string>) => vars as CSSProperties;
const cap = (text: string) => (text[0]?.toUpperCase() ?? "") + text.slice(1);

/** How much more data a section needs, in place of its finding. */
export function Needs({ children }: { children: ReactNode }) {
  return <p className={styles.needs}>{children}</p>;
}

/** The dashed area a chart leaves while it waits for data. */
export function Empty({ children }: { children: ReactNode }) {
  return <div className={styles.empty}>{children}</div>;
}

/** A bar filled as far as `done` (0 to 1), for "how close to enough". */
export function Toward({ done }: { done: number }) {
  return (
    <span className={styles.progress} style={css({ "--done": Math.max(0, Math.min(1, done)) })} />
  );
}

/** Numbers in a row on one surface, each with a line of context. */
export function Strip({
  cells,
}: {
  cells: ReadonlyArray<{ label: string; value: ReactNode; note?: ReactNode; spark?: ReactNode }>;
}) {
  return (
    <dl className={styles.strip} style={css({ "--cells": cells.length })}>
      {cells.map((cell) => (
        <div key={cell.label}>
          <dt>{cell.label}</dt>
          <dd>{cell.value}</dd>
          {cell.note && <dd className={styles.stripNote}>{cell.note}</dd>}
          {cell.spark}
        </div>
      ))}
    </dl>
  );
}

/** Habits that change slips or time by more than 10%, biggest first. */
export function notableHabits<T extends Pick<Factor, "slipTimes" | "timeFactor">>(
  found: ReadonlyArray<T>,
): T[] {
  const notable = (value: number) => Math.abs(Math.log(value)) > Math.log(1.1);
  return [...found]
    .filter((factor) => notable(factor.slipTimes) || notable(factor.timeFactor))
    .sort(
      (a, b) => Math.max(b.slipTimes, b.timeFactor ** 3) - Math.max(a.slipTimes, a.timeFactor ** 3),
    );
}

/** A reference value drawn as a tick on a habit's bar, such as a planted truth. */
export interface HabitMark {
  readonly slipTimes: number;
  readonly timeFactor: number;
}

const scale = (value: number) => Math.min(1, Math.abs(Math.log(value)) / Math.log(4));

/**
 * Each habit with two bars that grow away from a centre line: right when
 * it costs you, left when it helps. A side that isn't trusted is left out.
 * With `marks`, each bar also gets a tick for a reference value, written
 * out beside the habit's name as well, so the tick is never the only cue.
 */
export function HabitBars({
  habits,
  slips,
  timing,
  marks,
  markName,
}: {
  habits: ReadonlyArray<Pick<Factor, "id" | "label" | "slipTimes" | "timeFactor">>;
  slips: boolean;
  timing: boolean;
  marks?: Readonly<Record<string, HabitMark>>;
  markName?: string;
}) {
  return (
    <Stage as="ul" className={styles.factors}>
      {habits.map((habit, row) => {
        const mark = marks?.[habit.id];
        return (
          <li key={habit.id}>
            <span className={styles.factorName}>
              {cap(habit.label)}
              {mark && markName && (
                <small className={styles.factorMarkNote}>
                  {markName}{" "}
                  {[
                    slips ? `${mark.slipTimes.toFixed(1)}×` : null,
                    timing ? `${mark.timeFactor.toFixed(2)}×` : null,
                  ]
                    .filter(Boolean)
                    .join(" and ")}
                </small>
              )}
            </span>
            {(
              [
                ["slip", habit.slipTimes, `${habit.slipTimes.toFixed(1)}×`, mark?.slipTimes],
                ["time", habit.timeFactor, `${habit.timeFactor.toFixed(2)}×`, mark?.timeFactor],
              ] as const
            )
              .filter(([kind]) => (kind === "slip" ? slips : timing))
              .map(([kind, value, text, reference]) => (
                <span
                  key={kind}
                  className={styles.factorBar}
                  data-kind={kind}
                  data-side={value >= 1 ? "worse" : "better"}
                  style={css({ "--size": scale(value) })}
                >
                  <i
                    className={`${styles.factorFill} ${motion.grow}`}
                    style={nth(row, { "--step": "110ms" })}
                    aria-hidden="true"
                  />
                  {reference !== undefined && (
                    <i
                      className={styles.factorMark}
                      data-side={reference >= 1 ? "worse" : "better"}
                      style={css({ "--at": scale(reference) })}
                      aria-hidden="true"
                    />
                  )}
                  <b className={styles.factorValue}>{text}</b>
                </span>
              ))}
          </li>
        );
      })}
    </Stage>
  );
}
