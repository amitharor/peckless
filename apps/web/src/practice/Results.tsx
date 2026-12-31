import type { Rhythm, RunDetail, SessionSummary, TypedLetter } from "@peckless/core";
import { keyName } from "@peckless/core";
import { useState } from "react";
import type { Run } from "../account/vault.js";
import { RecordNews } from "./RecordNews.js";
import styles from "./Results.module.css";
import { RunChart } from "./RunChart.js";

export interface ResultsProps {
  readonly summary: SessionSummary;
  readonly rhythm: Rhythm;
  readonly detail: RunDetail | null;
  /** Every word reached, letter by letter. */
  readonly words: ReadonlyArray<ReadonlyArray<TypedLetter>>;
  /** The length the run was set to, or null for a run with no clock. */
  readonly lengthMs: number | null;
  /** The best before this run, at this length, for the dashed rule. */
  readonly best: number | null;
  /** A short tag after the number: "new best", "drill done", a language. */
  readonly tag: string | null;
  /** The comparison on the right of the number, such as "best 88 · 9 under". */
  readonly against: string | null;
  readonly next: { readonly id: string; readonly why: string } | null;
  readonly missed: ReadonlyArray<string>;
  /** The saved run, checked against your records. */
  readonly run?: Run;
  readonly saved: boolean;
  readonly preview?: boolean;
  readonly onDrill: () => void;
  readonly onMissed: () => void;
  readonly onAgain: () => void;
}

const whole = (value: number) => Math.round(value).toString();
const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);

/**
 * The scoreboard after a run: speed and accuracy on the left, the run second
 * by second on the right, every other number in one strip, then the words
 * as you typed them and what to practice next.
 */
export function Results(props: ResultsProps) {
  const { summary, rhythm, detail, next, missed, words } = props;
  const [showWords, setShowWords] = useState(false);
  const chars = detail?.chars;
  const seconds = Math.round((props.lengthMs ?? summary.elapsedMs) / 1000);
  const paused = rhythm.hesitations.map((item) => keyName(item.key));
  return (
    <section className={styles.results} aria-live="polite" aria-label="Your result">
      <div className={styles.top}>
        <div className={styles.side}>
          <div className={styles.figure}>
            <span className={styles.label}>wpm</span>
            <span className={styles.bigNumber}>{whole(summary.wpm)}</span>
          </div>
          <div className={styles.figure}>
            <span className={styles.label}>first try</span>
            <span className={styles.midNumber}>{percent(summary.firstAttemptAccuracy)}</span>
          </div>
          {(props.tag || props.against) && (
            <div className={styles.badges}>
              {props.tag && <strong className={styles.tag}>{props.tag}</strong>}
              {props.against && <span className={styles.against}>{props.against}</span>}
            </div>
          )}
        </div>
        {detail && <RunChart series={detail} best={props.best} />}
      </div>
      {props.run && <RecordNews run={props.run} />}

      <dl className={styles.strip}>
        <div>
          <dt>raw</dt>
          <dd>{whole(summary.rawWpm)}</dd>
        </div>
        <div>
          <dt title="correct, wrong, extra, skipped">characters</dt>
          <dd className={styles.chars}>
            {chars ? (
              <>
                <span title="correct">{chars.correct}</span>
                <i>/</i>
                <span title="wrong" className={chars.incorrect ? styles.bad : undefined}>
                  {chars.incorrect}
                </span>
                <i>/</i>
                <span title="extra" className={chars.extra ? styles.bad : undefined}>
                  {chars.extra}
                </span>
                <i>/</i>
                <span title="skipped" className={chars.missed ? styles.bad : undefined}>
                  {chars.missed}
                </span>
              </>
            ) : (
              summary.correctStanding
            )}
          </dd>
          <dd className={styles.sub}>right / wrong / extra / skipped</dd>
        </div>
        <div>
          <dt>consistency</dt>
          <dd>{detail?.consistency == null ? "n/a" : `${Math.round(detail.consistency)}%`}</dd>
        </div>
        <div>
          <dt>slips fixed</dt>
          <dd>
            {summary.corrections}
            <small className={styles.of}>/{summary.firstAttemptErrors}</small>
          </dd>
        </div>
        <div>
          <dt>{props.lengthMs ? "length" : "time"}</dt>
          <dd>
            {seconds}
            <small className={styles.of}>s</small>
          </dd>
        </div>
      </dl>

      {words.length > 0 && (
        <section className={styles.words} aria-label="Words typed">
          <button
            type="button"
            className={styles.wordsToggle}
            aria-expanded={showWords}
            onClick={() => setShowWords((open) => !open)}
          >
            {showWords ? "Hide" : "Show"} the {words.length} words you typed
          </button>
          {showWords && (
            <p className={styles.wordList}>
              {words.map((word, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: words repeat, their order doesn't change
                <span key={index} className={styles.word}>
                  {word.map((letter, at) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: letters repeat too
                      key={at}
                      className={styles[letter.mark]}
                      title={letter.typed ? `typed ${letter.typed}` : undefined}
                    >
                      {letter.char}
                    </span>
                  ))}
                </span>
              ))}
            </p>
          )}
        </section>
      )}

      {paused.length > 0 && (
        <p className={styles.note}>
          You paused longest before <strong>{paused.join(", ")}</strong>. Even beats fast: slow down
          until no key makes you wait.
        </p>
      )}

      {!props.preview && (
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
                  A key is weak after 8 tries with 2 first try misses, or when it is slower than
                  your target speed.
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
      )}

      {!summary.comparable && (
        <p className={styles.note}>
          This run was interrupted, or text arrived without being typed, so it is not counted toward
          your best.
        </p>
      )}

      <div className={styles.footer}>
        <span className={styles.saved}>
          <i className={props.saved ? styles.dotOn : styles.dotOff} aria-hidden="true" />
          {props.preview
            ? "Touch preview · not saved or used for learning."
            : props.saved
              ? "Saved to your account"
              : "Not saved. Sign in to keep it."}
        </span>
        <button type="button" className={styles.again} onClick={props.onAgain}>
          Go again <kbd>Enter</kbd>
        </button>
      </div>
    </section>
  );
}
