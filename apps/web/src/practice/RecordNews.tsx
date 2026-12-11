import { type CSSProperties, useEffect, useState } from "react";
import { allRuns } from "../account/allRuns.js";
import type { Run } from "../account/vault.js";
import { brokenRecords, lengthOf, type PersonalRecord } from "../stats/filters.js";
import { recordWords } from "../stats/Records.js";
import type { Summary, Typed } from "../stats/types.js";
import styles from "./RecordNews.module.css";

const typed = (run: Run): Typed => ({
  run,
  at: new Date(run.finishedAt).getTime(),
  s: run.summary as Summary,
  practiced: 0,
});

/** What the record was before, said the same way as the record. */
function was(record: PersonalRecord, value: number) {
  switch (record.id) {
    case "fastest":
      return `${Math.round(value)} wpm`;
    case "cleanest":
      return `${Math.round(value * 1000) / 10}%`;
    case "steadiest":
      return `${Math.round(value)}%`;
    case "bestDay":
      return `${Math.round(value)} wpm`;
    case "streak":
      return `${value} ${value === 1 ? "day" : "days"}`;
  }
}

/**
 * A moment for a record: when a run beats one of your records, the result
 * says which, by how much, and that Stats now shows it on Records.
 */
export function RecordNews({ run }: { run: Run }) {
  const [broken, setBroken] = useState<ReturnType<typeof brokenRecords>>([]);
  useEffect(() => {
    let live = true;
    void allRuns().then((runs) => {
      if (!live) return;
      const latest = typed(run);
      const history = runs.filter((other) => other.finishedAt !== run.finishedAt).map(typed);
      setBroken(brokenRecords(history, latest));
    });
    return () => {
      live = false;
    };
  }, [run]);
  if (broken.length === 0) return null;
  const length = lengthOf(typed(run));
  return (
    <aside className={styles.news} aria-label="New records">
      <span className={styles.burst} aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed decoration, never reordered
          <i key={index} style={{ "--a": `${index * 30}deg` } as CSSProperties} />
        ))}
      </span>
      <div>
        <strong className={styles.title}>
          {broken.length === 1 ? "New record" : `${broken.length} new records`}
        </strong>
        <ul className={styles.list}>
          {broken.map(({ record, was: value }) => {
            const said = recordWords(record, length);
            return (
              <li key={record.id}>
                {said.name}: <b>{said.value}</b>
                <span className={styles.was}>, up from {was(record, value)}</span>
              </li>
            );
          })}
        </ul>
        <span className={styles.where}>Pinned on Records in Stats.</span>
      </div>
    </aside>
  );
}
