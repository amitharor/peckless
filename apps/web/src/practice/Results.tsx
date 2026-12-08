import type { Rhythm, SessionSummary, Timeline } from "@peckless/core";
import { keyName } from "@peckless/core";
import styles from "./Results.module.css";
import { SpeedLine } from "./SpeedLine.js";

export interface ResultsProps {
  readonly summary: SessionSummary;
  readonly rhythm: Rhythm;
  readonly timeline: Timeline;
  /** A short tag after the number: "new best", "drill done", a language. */
  readonly tag: string | null;
  /** The comparison on the right of the number, such as "best 88 · 9 under". */
  readonly against: string | null;
  readonly next: { readonly id: string; readonly why: string } | null;
  readonly missed: ReadonlyArray<string>;
  readonly saved: boolean;
  readonly onDrill: () => void;
  readonly onMissed: () => void;
  readonly onAgain: () => void;
}

const whole = (value: number) => Math.round(value).toString();
const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);

/**
 * The scoreboard after a run: one number, the run as a line, the details as
 * one strip, and what to do next in one card.
 */
export function Results(props: ResultsProps) {
  const { summary, rhythm, timeline, next, missed } = props;
  const cells: ReadonlyArray<[string, string]> = [
    ["first try", percent(summary.firstAttemptAccuracy)],
    ["slips", String(summary.firstAttemptErrors)],
    ["fixed", String(summary.corrections)],
    ["raw", whole(summary.rawWpm)],
    ["rhythm", percent(rhythm.evenness)],
  ];
  const paused = rhythm.hesitations.map((item) => keyName(item.key));
  return (
    <section className={styles.results} aria-live="polite" aria-label="Your result">
      <div className={styles.headline}>
        <span className={styles.bigNumber}>{whole(summary.wpm)}</span>
        <span className={styles.unit}>wpm</span>
        {props.tag && <strong className={styles.tag}>{props.tag}</strong>}
        {props.against && <span className={styles.against}>{props.against}</span>}
      </div>

      <SpeedLine timeline={timeline} average={summary.wpm} />

      <dl className={styles.strip}>
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {paused.length > 0 && (
        <p className={styles.note}>
          You paused longest before <strong>{paused.join(", ")}</strong>. Even beats fast: slow down
          until no key makes you wait.
        </p>
      )}

      <section className={styles.card} aria-label="What next">
        {next ? (
          <div className={styles.row}>
            <div className={styles.rowText}>
              <strong className={styles.rowTitle}>
                Drill <span className={styles.chip}>{next.id}</span>
              </strong>
              <span className={styles.rowWhy}>{next.why}</span>
            </div>
            <button type="button" className={styles.primary} onClick={props.onDrill}>
              Start drill
            </button>
          </div>
        ) : (
          <div className={styles.row}>
            <div className={styles.rowText}>
              <strong className={styles.rowTitle}>No weak spot yet</strong>
              <span className={styles.rowWhy}>
                A key is weak after 8 tries with 2 first try misses, or when it is slower than your
                target speed.
              </span>
            </div>
          </div>
        )}
        {missed.length >= 2 && (
          <div className={styles.row}>
            <div className={styles.rowText}>
              <strong className={styles.rowTitle}>{missed.length} words tripped you up</strong>
              <span className={styles.rowWhy}>
                {missed.slice(0, 8).join(", ")}
                {missed.length > 8 && " and more"}
              </span>
            </div>
            <button type="button" className={styles.quiet} onClick={props.onMissed}>
              Practice them
            </button>
          </div>
        )}
      </section>

      {!summary.comparable && (
        <p className={styles.note}>
          This run was interrupted, or text arrived without being typed, so it is not counted toward
          your best.
        </p>
      )}

      <div className={styles.footer}>
        <span className={styles.saved}>
          <i className={props.saved ? styles.dotOn : styles.dotOff} aria-hidden="true" />
          {props.saved ? "Saved to your account" : "Not saved. Sign in to keep it."}
        </span>
        <button type="button" className={styles.again} onClick={props.onAgain}>
          Go again <kbd>Enter</kbd>
        </button>
      </div>
    </section>
  );
}
