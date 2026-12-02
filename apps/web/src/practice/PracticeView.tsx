import { generateWords, type SessionSummary, summarizeSession } from "@peckless/core";
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PracticeController } from "./controller.js";
import { bestWpm, type HistoryEntry, loadHistory, recordSession } from "./history.js";
import { Mascot } from "./Mascot.js";
import styles from "./PracticeView.module.css";

const DURATION_MS = 30_000;
/** Enough text that a 200 WPM typist does not run out in 30 seconds. */
const WORD_COUNT = 120;

type Phase = "ready" | "running" | "done";

interface Result {
  readonly summary: SessionSummary;
  readonly saved: boolean;
  readonly previousBest: number | null;
}

const whole = (value: number) => Math.round(value).toString();
const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);

export function PracticeView() {
  const [round, setRound] = useState(() => Date.now());
  const [phase, setPhase] = useState<Phase>("ready");
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLOutputElement>(null);

  const target = useMemo(() => generateWords(WORD_COUNT, round), [round]);

  const restart = useCallback(() => {
    setPhase("ready");
    setResult(null);
    setRound(Date.now());
  }, []);

  useEffect(() => {
    const input = inputRef.current;
    const text = textRef.current;
    const caret = caretRef.current;
    const timer = timerRef.current;
    if (!input || !text || !caret || !timer) return;

    const controller = new PracticeController(
      { input, text, caret, timer },
      {
        target,
        durationMs: DURATION_MS,
        classes: {
          correct: styles.correct ?? "",
          incorrect: styles.incorrect ?? "",
          fixed: styles.fixed ?? "",
        },
        onStart: () => setPhase("running"),
        onFinish: (state) => {
          const summary = summarizeSession(state);
          const previousBest = bestWpm(loadHistory(), DURATION_MS);
          const recorded = recordSession(summary, DURATION_MS);
          setHistory(recorded.history);
          setResult({ summary, saved: recorded.saved, previousBest });
          setPhase("done");
        },
      },
    );
    controller.focus();
    return () => controller.destroy();
  }, [target]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" || (event.key === "Enter" && phase === "done")) {
      event.preventDefault();
      restart();
    }
  };

  const isBest =
    result?.summary.comparable === true &&
    (result.previousBest === null || result.summary.wpm > result.previousBest);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Mascot className={phase === "done" ? `${styles.mascot} ${styles.hop}` : styles.mascot} />
        <span className={styles.wordmark}>peckless</span>
        <span className={styles.tagline}>stop pecking, start flowing</span>
      </header>

      {/* The input stays mounted and empty; the controller turns edits into events. */}
      <input
        ref={inputRef}
        className={styles.input}
        type="text"
        aria-label="Typing input"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-gramm="false"
        data-1p-ignore="true"
        onKeyDown={onKeyDown}
      />

      {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking the text only moves focus to the real input */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the input itself handles every key */}
      <section
        className={styles.stage}
        hidden={phase === "done"}
        onClick={() => inputRef.current?.focus()}
      >
        <div className={styles.meter}>
          <output ref={timerRef} className={styles.timer} aria-label="Seconds left" />
          <span className={styles.meterLabel}>seconds</span>
        </div>
        <div className={styles.viewport}>
          <div className={styles.scroller}>
            <span
              ref={caretRef}
              className={phase === "running" ? styles.caret : `${styles.caret} ${styles.blink}`}
            />
            <div ref={textRef} className={styles.text} />
          </div>
        </div>
        <p className={styles.hint}>
          {phase === "ready" ? "Just start typing. The clock starts on your first key." : " "}
          <span className={styles.focusHint}> Click here to focus.</span>
        </p>
      </section>

      {phase === "done" && result && (
        <section className={styles.results} aria-live="polite">
          <div className={styles.headline}>
            <span className={styles.bigNumber}>{whole(result.summary.wpm)}</span>
            <span className={styles.bigLabel}>
              words per minute
              {isBest && <strong className={styles.badge}>new best</strong>}
            </span>
          </div>
          <dl className={styles.stats}>
            <div>
              <dt>first try accuracy</dt>
              <dd>{percent(result.summary.firstAttemptAccuracy)}</dd>
            </div>
            <div>
              <dt>mistakes</dt>
              <dd>{result.summary.firstAttemptErrors}</dd>
            </div>
            <div>
              <dt>corrected</dt>
              <dd>{result.summary.corrections}</dd>
            </div>
            <div>
              <dt>raw speed</dt>
              <dd>{whole(result.summary.rawWpm)}</dd>
            </div>
          </dl>
          {!result.summary.comparable && (
            <p className={styles.note}>
              This run was interrupted or used paste, so it is not counted toward your best.
            </p>
          )}
          <p className={styles.note}>
            {result.saved ? "Saved on this device." : "Could not save on this device."}
          </p>
          <button type="button" className={styles.again} onClick={restart}>
            Go again <kbd>Enter</kbd>
          </button>

          {history.length > 1 && (
            <ol className={styles.history} aria-label="Recent runs">
              {history.slice(0, 6).map((entry) => (
                <li key={entry.finishedAt} className={entry.comparable ? undefined : styles.dim}>
                  <span>{whole(entry.wpm)} wpm</span>
                  <span>{percent(entry.firstAttemptAccuracy)}</span>
                  <time dateTime={entry.finishedAt}>
                    {new Date(entry.finishedAt).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <footer className={styles.footer}>
        <kbd>Esc</kbd> restarts at any time
      </footer>
    </main>
  );
}
