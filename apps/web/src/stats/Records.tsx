import type { CSSProperties } from "react";
import { BEST_DAY_RUNS, type PersonalRecord } from "./filters.js";
import { motion, nth, Stage } from "./motion.js";
import styles from "./Records.module.css";

const WEEK = 7 * 86_400_000;

const date = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;

export function recordWords(record: PersonalRecord, length: number) {
  switch (record.id) {
    case "fastest":
      return {
        name: `Fastest ${length} s run`,
        value: `${Math.round(record.value)} wpm`,
        detail: null,
      };
    case "cleanest":
      return {
        name: "Cleanest run",
        value: `${percent(record.value)} first try`,
        detail: `at ${Math.round(record.with ?? 0)} wpm`,
      };
    case "steadiest":
      return {
        name: "Steadiest run",
        value: `${Math.round(record.value)}% consistency`,
        detail: null,
      };
    case "bestDay":
      return {
        name: "Best day",
        value: `${Math.round(record.value)} wpm median`,
        detail: `over ${record.with} runs`,
      };
    case "streak":
      return {
        name: "Longest streak",
        value: `${record.value} ${record.value === 1 ? "day" : "days"}`,
        detail: null,
      };
  }
}

/**
 * Each record on its own row, all sharing one time line from your first
 * run to today, so you can see when each was set against the others.
 */
export function Records({
  list,
  from,
  now,
  length,
}: {
  list: ReadonlyArray<PersonalRecord>;
  from: number;
  now: number;
  length: number;
}) {
  const span = Math.max(1, now - from);
  const place = (time: number) => Math.min(1, Math.max(0, (time - from) / span));
  return (
    <figure className={styles.records}>
      <Stage as="ol" className={styles.list}>
        {list.map((record, index) => {
          const said = recordWords(record, length);
          const at = place(record.at);
          const until = record.until === undefined ? at : place(record.until);
          const fresh = now - (record.until ?? record.at) < WEEK;
          return (
            <li
              key={record.id}
              className={`${styles.row} ${motion.rise}`}
              style={nth(index, { "--step": "120ms" })}
            >
              <div className={styles.what}>
                <span className={styles.name}>
                  {said.name}
                  {fresh && <em className={styles.fresh}>last 7 days</em>}
                </span>
                <b className={styles.value}>{said.value}</b>
                {said.detail && <span className={styles.detail}>{said.detail}</span>}
              </div>
              <div
                className={styles.track}
                style={{ "--at": at, "--until": until } as CSSProperties}
              >
                {record.until !== undefined && (
                  <i
                    className={`${styles.span} ${motion.grow}`}
                    style={nth(index, { "--step": "120ms", "--after": "500ms" })}
                  />
                )}
                <i
                  className={`${styles.pin} ${motion.pop}`}
                  data-fresh={fresh || undefined}
                  style={nth(index, { "--step": "120ms", "--after": "400ms" })}
                />
                <span className={styles.when} data-side={at > 0.8 ? "left" : "right"}>
                  {record.until === undefined
                    ? date(record.at)
                    : `${date(record.at)} to ${date(record.until)}`}
                </span>
              </div>
            </li>
          );
        })}
      </Stage>
      <div className={styles.axisRow} aria-hidden="true">
        <span />
        <div className={styles.axis}>
          <span>{date(from)}</span>
          <span>today</span>
        </div>
      </div>
      <p className={styles.note}>
        Speed records are from {length} s Flow runs. A best day needs {BEST_DAY_RUNS} runs. A streak
        counts days with any practice.
      </p>
    </figure>
  );
}
