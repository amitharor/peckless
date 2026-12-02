import {
  applySession,
  buildDrill,
  buildLessonStep,
  generateWords,
  LESSONS,
  PASS_ACCURACY,
  rankTargets,
  type SessionSummary,
  type SkillProfile,
  STEP_NAMES,
  STEPS_PER_LESSON,
  summarizeSession,
  type Target,
} from "@peckless/core";
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PracticeController } from "./controller.js";
import { bestWpm, type HistoryEntry, loadHistory, recordSession } from "./history.js";
import { Keyboard } from "./Keyboard.js";
import { advance, isLastStep, type LearnPosition, loadLearn, saveLearn } from "./learn.js";
import { Mascot } from "./Mascot.js";
import styles from "./PracticeView.module.css";
import { loadProfile, saveProfile } from "./profile.js";

const FLOW_MS = 30_000;
/** Enough text that a 200 WPM typist does not run out in 30 seconds. */
const FLOW_WORDS = 120;
const DRILL_WORDS = 36;
const GUIDE_KEY = "peckless.guide.v1";

type Mode = "flow" | "drill" | "learn";
type Phase = "ready" | "running" | "done";

interface Result {
  readonly mode: Mode;
  readonly summary: SessionSummary;
  readonly saved: boolean;
  readonly previousBest: number | null;
  readonly next: Target | null;
  /** Learn only: whether the step met the accuracy bar. */
  readonly passed: boolean;
}

const whole = (value: number) => Math.round(value).toString();
const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);
const named = (target: Target) => `the ${target.id} ${target.kind}`;

/** The evidence behind a recommendation, in plain numbers. */
function evidence(target: Target): string {
  const errors = Math.max(1, Math.round(target.errors));
  const attempts = Math.max(errors, Math.round(target.attempts));
  return `${errors} first try ${errors === 1 ? "error" : "errors"} in your last ${attempts} attempts`;
}

function loadGuide(): boolean {
  try {
    return window.localStorage.getItem(GUIDE_KEY) === "on";
  } catch {
    return false;
  }
}

export function PracticeView() {
  const [mode, setMode] = useState<Mode>("flow");
  const [round, setRound] = useState(() => Date.now());
  const [phase, setPhase] = useState<Phase>("ready");
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [guide, setGuide] = useState(loadGuide);
  const [learn, setLearn] = useState<LearnPosition>(loadLearn);

  // The profile lives in a ref so that learning from a finished session
  // never rebuilds the text that is on screen.
  const profileRef = useRef<SkillProfile | null>(null);
  profileRef.current ??= loadProfile();

  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLOutputElement>(null);
  const keyboardRef = useRef<HTMLDivElement>(null);
  const fingerRef = useRef<HTMLSpanElement>(null);

  const plan = useMemo(() => {
    const profile = profileRef.current;
    return mode === "drill" && profile ? buildDrill(profile, Date.now(), DRILL_WORDS, round) : null;
  }, [mode, round]);
  const lesson = LESSONS[learn.lesson];
  const target = useMemo(() => {
    if (mode === "learn") return buildLessonStep(learn.lesson, learn.step, round);
    return plan?.text ?? generateWords(FLOW_WORDS, round);
  }, [mode, plan, round, learn.lesson, learn.step]);

  const start = useCallback((next: Mode) => {
    setMode(next);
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
      { input, text, caret, timer, keyboard: keyboardRef.current, finger: fingerRef.current },
      {
        target,
        durationMs: mode === "flow" ? FLOW_MS : null,
        classes: {
          correct: styles.correct ?? "",
          incorrect: styles.incorrect ?? "",
          fixed: styles.fixed ?? "",
          nextKey: styles.nextKey ?? "",
        },
        onStart: () => setPhase("running"),
        onFinish: (state) => {
          const now = Date.now();
          const summary = summarizeSession(state);
          const learned = applySession(profileRef.current ?? loadProfile(), state, now);
          profileRef.current = learned;
          let saved = saveProfile(learned);
          let previousBest: number | null = null;
          if (mode === "flow") {
            previousBest = bestWpm(loadHistory(), FLOW_MS);
            const recorded = recordSession(summary, FLOW_MS);
            setHistory(recorded.history);
            saved = saved && recorded.saved;
          }
          const passed = (summary.firstAttemptAccuracy ?? 0) >= PASS_ACCURACY;
          const next = rankTargets(learned, now)[0] ?? null;
          setResult({ mode, summary, saved, previousBest, next, passed });
          setPhase("done");
        },
      },
    );
    controller.focus();
    return () => controller.destroy();
  }, [target, mode]);

  const goToLesson = (position: LearnPosition) => {
    setLearn(position);
    saveLearn(position);
    start("learn");
  };

  /** What Enter and the main button do once a run is finished. */
  const proceed = () => {
    if (result?.mode === "learn" && result.passed && !isLastStep(learn)) goToLesson(advance(learn));
    else start(mode);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      start(mode);
    } else if (event.key === "Enter" && phase === "done") {
      event.preventDefault();
      proceed();
    }
  };

  const toggleGuide = () => {
    const next = !guide;
    setGuide(next);
    try {
      window.localStorage.setItem(GUIDE_KEY, next ? "on" : "off");
    } catch {
      // The guide still works for this visit.
    }
    inputRef.current?.focus();
  };

  const isBest =
    result?.mode === "flow" &&
    result.summary.comparable &&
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
        <div className={styles.modes}>
          <button
            type="button"
            className={mode === "flow" ? styles.modeOn : styles.mode}
            aria-pressed={mode === "flow"}
            onClick={() => start("flow")}
          >
            Flow
          </button>
          <button
            type="button"
            className={mode === "drill" ? styles.modeOn : styles.mode}
            aria-pressed={mode === "drill"}
            onClick={() => start("drill")}
          >
            Drill
          </button>
          <button
            type="button"
            className={mode === "learn" ? styles.modeOn : styles.mode}
            aria-pressed={mode === "learn"}
            onClick={() => start("learn")}
          >
            Learn
          </button>
          <button
            type="button"
            hidden={mode === "learn"}
            className={guide ? styles.guideOn : styles.guide}
            aria-pressed={guide}
            onClick={toggleGuide}
          >
            Finger guide {guide ? "on" : "off"}
          </button>
        </div>

        {mode === "drill" && (
          <div className={styles.why}>
            {plan?.focus ? (
              <>
                <strong className={styles.whyTitle}>
                  Today: <span className={styles.chip}>{plan.focus.id}</span>
                </strong>
                <span>
                  Why: {evidence(plan.focus)}. An estimate from few attempts, not a mastery score.
                </span>
              </>
            ) : (
              <>
                <strong className={styles.whyTitle}>Warm up</strong>
                <span>
                  Peckless has not seen enough of your typing to pick a weak spot yet, so this drill
                  covers a bit of everything.
                </span>
              </>
            )}
          </div>
        )}

        {mode === "learn" && lesson && (
          <div className={styles.lesson}>
            <div className={styles.lessonHead}>
              <strong className={styles.whyTitle}>
                Lesson {learn.lesson + 1}: {lesson.title}
              </strong>
              <label className={styles.lessonPick}>
                Jump to
                <select
                  value={learn.lesson}
                  onChange={(event) =>
                    goToLesson({ ...learn, lesson: Number(event.target.value), step: 0 })
                  }
                >
                  {LESSONS.map((item, index) => (
                    <option key={item.id} value={index} disabled={index > learn.reached}>
                      {index + 1}. {item.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className={styles.teach}>{lesson.teach}</p>
            <ol className={styles.steps}>
              {STEP_NAMES.map((name, index) => (
                <li
                  key={name}
                  className={
                    index < learn.step
                      ? styles.stepDone
                      : index === learn.step
                        ? styles.stepNow
                        : styles.step
                  }
                >
                  {name}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className={styles.meter} hidden={mode === "learn"}>
          <output ref={timerRef} className={styles.timer} aria-label="Seconds" />
          <span className={styles.meterLabel}>{mode === "flow" ? "seconds left" : "seconds"}</span>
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
        <p className={styles.hint} hidden={!guide && mode !== "learn"}>
          Next: <span ref={fingerRef} className={styles.finger} />
        </p>
        <Keyboard ref={keyboardRef} hidden={!guide && mode !== "learn"} />
        <p className={styles.hint}>
          {phase !== "ready"
            ? " "
            : mode === "learn"
              ? "No clock here. Go slowly and aim for every key on the first try."
              : "Just start typing. The clock starts on your first key."}
          <span className={styles.focusHint}> Click here to focus.</span>
        </p>
      </section>

      {phase === "done" && result && (
        <section className={styles.results} aria-live="polite">
          <div className={styles.headline}>
            <span className={styles.bigNumber}>
              {result.mode === "learn"
                ? percent(result.summary.firstAttemptAccuracy)
                : whole(result.summary.wpm)}
            </span>
            <span className={styles.bigLabel}>
              {result.mode === "learn" ? "first try accuracy" : "words per minute"}
              {result.mode === "learn" && (
                <strong className={styles.badge}>
                  {result.passed ? "step passed" : "not yet"}
                </strong>
              )}
              {isBest && <strong className={styles.badge}>new best</strong>}
              {result.mode === "drill" && <strong className={styles.badge}>drill done</strong>}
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

          {result.mode === "learn" && (
            <div className={styles.next}>
              <div>
                <strong className={styles.whyTitle}>
                  {!result.passed
                    ? "Try this step again"
                    : isLastStep(learn)
                      ? "You finished every lesson"
                      : learn.step + 1 < STEPS_PER_LESSON
                        ? `Next: ${STEP_NAMES[learn.step + 1]}`
                        : `Next lesson: ${LESSONS[learn.lesson + 1]?.title}`}
                </strong>
                <p className={styles.note}>
                  {!result.passed
                    ? `A step needs ${Math.round(PASS_ACCURACY * 100)}% on the first try. Slow right down; speed comes later.`
                    : isLastStep(learn)
                      ? "Use Drill to work on the keys you miss most, and Flow to measure your speed."
                      : "You passed on accuracy. Keep your eyes on the screen for the next one."}
                </p>
              </div>
              <button type="button" className={styles.again} onClick={proceed}>
                {result.passed && !isLastStep(learn) ? "Continue" : "Try again"} <kbd>Enter</kbd>
              </button>
            </div>
          )}

          <div className={styles.next} hidden={result.mode === "learn"}>
            {result.next ? (
              <>
                <div>
                  <strong className={styles.whyTitle}>
                    Next: drill <span className={styles.chip}>{result.next.id}</span>
                  </strong>
                  <p className={styles.note}>
                    Why {named(result.next)}: {evidence(result.next)}.
                  </p>
                </div>
                <button type="button" className={styles.again} onClick={() => start("drill")}>
                  Start drill
                </button>
              </>
            ) : (
              <div>
                <strong className={styles.whyTitle}>No weak spot yet</strong>
                <p className={styles.note}>
                  Peckless needs at least 8 tries and 2 misses on a key or pair before it calls it
                  weak. Keep typing and it will pick a drill for you.
                </p>
              </div>
            )}
          </div>

          {!result.summary.comparable && (
            <p className={styles.note}>
              This run was interrupted or used paste, so it is not counted toward your best.
            </p>
          )}
          <p className={styles.note}>
            {result.saved ? "Saved on this device." : "Could not save on this device."}
          </p>
          {result.mode !== "learn" && (
            <button
              type="button"
              className={result.next ? styles.againQuiet : styles.again}
              onClick={() => start(result.mode)}
            >
              Go again <kbd>Enter</kbd>
            </button>
          )}

          {result.mode === "flow" && history.length > 1 && (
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
