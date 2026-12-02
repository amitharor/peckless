import {
  ALL_KEYS,
  applySession,
  buildDrill,
  buildPlacement,
  ERROR_HELP,
  type ErrorKind,
  generateWords,
  type KeyProgress,
  keyName,
  keyProgress,
  PATH,
  PATH_KEYS,
  placeKeys,
  planLesson,
  type Rhythm,
  rankTargets,
  rhythmOf,
  type SessionSummary,
  type SkillProfile,
  summarizeErrors,
  summarizeSession,
  type Target,
  teachKey,
} from "@peckless/core";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AccountPanel } from "../account/AccountPanel.js";
import { getState, recordRun, subscribe } from "../account/vault.js";
import { beatInterval, startBeat, stopBeat } from "./beat.js";
import { PracticeController } from "./controller.js";
import { bestWpm, type HistoryEntry, loadHistory, recordSession } from "./history.js";
import { Keyboard } from "./Keyboard.js";
import { type LearnState, loadLearn, saveLearn } from "./learn.js";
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
  readonly learn: LearnResult | null;
  readonly rhythm: Rhythm;
}

interface LearnResult {
  /** Where each key that was in focus stands after this round. */
  readonly focus: ReadonlyArray<KeyProgress>;
  readonly kinds: ReadonlyArray<{ kind: ErrorKind; count: number }>;
  /** Placement check only: how many keys were skipped. */
  readonly placed: number | null;
  /** The pair that comes next, when the focus keys are all solid. */
  readonly nextPair: string | null;
}

const names = (keys: Iterable<string>) => [...keys].map(keyName).join(" and ");
const isSolid = (progress: KeyProgress) => progress.needs === null;

const whole = (value: number) => Math.round(value).toString();
const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);
const named = (target: Target) => `the ${target.id} ${target.kind}`;

/** The evidence behind a recommendation, in plain numbers. */
function evidence(target: Target): string {
  const errors = Math.max(1, Math.round(target.errors));
  const attempts = Math.max(errors, Math.round(target.attempts));
  return `${errors} first try ${errors === 1 ? "error" : "errors"} in your last ${attempts} attempts`;
}

const BEAT_KEY = "peckless.beat.v1";
const PACE_KEY = "peckless.pace.v1";

function loadFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

function loadPace(): number | null {
  try {
    const stored = Number(window.localStorage.getItem(PACE_KEY));
    return stored > 0 ? stored : null;
  } catch {
    return null;
  }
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
  const [learn, setLearn] = useState<LearnState>(loadLearn);
  const [placing, setPlacing] = useState(false);
  const [beat, setBeat] = useState(() => loadFlag(BEAT_KEY));
  const beatRef = useRef(beat);
  beatRef.current = beat;
  // Read through a ref when a run finishes, so saving the placement result
  // never rebuilds the controller under a finished run.
  const learnRef = useRef(learn);
  learnRef.current = learn;

  // The profile lives in a ref so that learning from a finished session
  // never rebuilds the text that is on screen.
  const profileRef = useRef<SkillProfile | null>(null);
  profileRef.current ??= loadProfile();

  // Data can arrive from the account at any time: after sign in, or from
  // another device. It is taken up between runs, never during one.
  const vault = useSyncExternalStore(subscribe, getState);
  const seenRevision = useRef(vault.revision);
  useEffect(() => {
    if (vault.revision === seenRevision.current || phase === "running") return;
    seenRevision.current = vault.revision;
    profileRef.current = loadProfile();
    setHistory(loadHistory());
    setLearn(loadLearn());
    if (phase === "ready") setRound(Date.now());
  }, [vault.revision, phase]);

  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLOutputElement>(null);
  const keyboardRef = useRef<HTMLDivElement>(null);
  const fingerRef = useRef<HTMLSpanElement>(null);
  const streakRef = useRef<HTMLSpanElement>(null);
  const streakBarRef = useRef<HTMLSpanElement>(null);

  const plan = useMemo(() => {
    const profile = profileRef.current;
    return mode === "drill" && profile ? buildDrill(profile, Date.now(), DRILL_WORDS, round) : null;
  }, [mode, round]);
  const lesson = useMemo(() => {
    const profile = profileRef.current;
    if (mode !== "learn" || placing || !profile) return null;
    return planLesson(profile, Date.now(), new Set(learn.placed), round);
  }, [mode, placing, learn, round]);
  const solidCount = useMemo(() => {
    const profile = profileRef.current;
    if (!lesson || !profile) return 0;
    const placed = new Set(learn.placed);
    const now = Date.now();
    return [...PATH_KEYS].filter((key) => isSolid(keyProgress(profile, key, now, placed))).length;
  }, [lesson, learn]);
  const target = useMemo(() => {
    if (mode === "learn") return lesson?.text ?? buildPlacement();
    return plan?.text ?? generateWords(FLOW_WORDS, round);
  }, [mode, plan, lesson, round]);

  const start = useCallback((next: Mode, placement = false) => {
    setPlacing(placement);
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
      {
        input,
        text,
        caret,
        timer,
        keyboard: keyboardRef.current,
        finger: fingerRef.current,
        streak: streakRef.current,
        streakBar: streakBarRef.current,
      },
      {
        target,
        durationMs: mode === "flow" ? FLOW_MS : null,
        classes: {
          correct: styles.correct ?? "",
          incorrect: styles.incorrect ?? "",
          fixed: styles.fixed ?? "",
          nextKey: styles.nextKey ?? "",
          miss: styles.miss ?? "",
        },
        stopOnError: lesson !== null,
        guideOnMiss: lesson?.guide === "onMiss",
        onStart: () => {
          setPhase("running");
          if (mode === "learn" && lesson && beatRef.current) startBeat(beatInterval(loadPace()));
        },
        onFinish: (state) => {
          const now = Date.now();
          stopBeat();
          const summary = summarizeSession(state);
          const rhythm = rhythmOf(state);
          if (rhythm.medianMs !== null) {
            try {
              window.localStorage.setItem(PACE_KEY, String(rhythm.medianMs));
            } catch {
              // The beat falls back to its default pace.
            }
          }
          const learned = applySession(loadProfile(), state, now);
          profileRef.current = learned;
          let saved = saveProfile(learned);
          let previousBest: number | null = null;
          if (mode === "flow") {
            previousBest = bestWpm(loadHistory(), FLOW_MS);
            const recorded = recordSession(summary, FLOW_MS);
            setHistory(recorded.history);
            saved = saved && recorded.saved;
          }
          recordRun({ finishedAt: new Date(now).toISOString(), mode, summary });
          let learnResult: LearnResult | null = null;
          if (mode === "learn") {
            let learnState = learnRef.current;
            if (!lesson) {
              learnState = { placed: placeKeys(state), checked: true };
              setLearn(learnState);
              saveLearn(learnState);
            }
            const placed = new Set(learnState.placed);
            const focus = (lesson?.focus ?? []).map((key) =>
              keyProgress(learned, key, now, placed),
            );
            learnResult = {
              focus,
              kinds: summarizeErrors(state),
              placed: lesson ? null : learnState.placed.length,
              nextPair: lesson && focus.every(isSolid) ? (PATH[lesson.unit + 1] ?? null) : null,
            };
          }
          const next = rankTargets(learned, now)[0] ?? null;
          setResult({ mode, summary, saved, previousBest, next, learn: learnResult, rhythm });
          setPhase("done");
        },
      },
    );
    controller.focus();
    return () => {
      stopBeat();
      controller.destroy();
    };
  }, [target, mode, lesson]);

  /** What Enter and the main button do once a run is finished. */
  const proceed = () => start(mode);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      start(mode);
    } else if (event.key === "Enter" && phase === "done") {
      event.preventDefault();
      proceed();
    }
  };

  const toggleBeat = () => {
    const next = !beat;
    setBeat(next);
    if (!next) stopBeat();
    try {
      window.localStorage.setItem(BEAT_KEY, next ? "on" : "off");
    } catch {
      // The beat still works for this visit.
    }
    inputRef.current?.focus();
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
        <nav className={styles.modes} aria-label="Practice mode">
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
            hidden={mode !== "learn"}
            className={beat ? styles.guideOn : styles.guide}
            aria-pressed={beat}
            onClick={toggleBeat}
          >
            Beat {beat ? "on" : "off"}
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
        </nav>
        <AccountPanel onClose={() => inputRef.current?.focus()} />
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

        {mode === "learn" && !lesson && (
          <div className={styles.lesson}>
            <div className={styles.lessonHead}>
              <strong className={styles.whyTitle}>Placement check</strong>
              <button type="button" className={styles.mode} onClick={() => start("learn")}>
                Skip it
              </button>
            </div>
            <p className={styles.teach}>
              Type this once at your normal pace. Keys you hit cleanly and without hunting are
              skipped, and Learn starts at the first key that needs work.
            </p>
            <p className={styles.note}>
              A keyboard can not tell which finger you used. If you are fast but use the wrong
              fingers, skip this and start from the beginning.
            </p>
          </div>
        )}

        {mode === "learn" && lesson && (
          <div className={styles.lesson}>
            <div className={styles.lessonHead}>
              <strong className={styles.whyTitle}>
                {lesson.done ? "Every key is solid" : `Now learning: ${names(lesson.focus)}`}
              </strong>
              <button type="button" className={styles.mode} onClick={() => start("learn", true)}>
                {learn.checked
                  ? "Retake placement check"
                  : "Already type? Take the placement check"}
              </button>
            </div>
            {lesson.done ? (
              <p className={styles.teach}>
                Nothing is due for review. Use Drill for your weakest pairs and Flow to measure
                speed. Keys come back here on their own when they have not been practiced lately.
              </p>
            ) : (
              lesson.focus.map((key) => (
                <p key={key} className={styles.teach}>
                  {teachKey(key)}
                </p>
              ))
            )}
            <div className={styles.progress}>
              <div
                className={styles.track}
                role="img"
                aria-label={`Step ${Math.min(lesson.unit + 1, PATH.length)} of ${PATH.length}`}
              >
                {PATH.map((pair, index) => (
                  <span
                    key={pair}
                    title={pair === "LR" ? "Shift" : [...pair].map(keyName).join(" and ")}
                    className={
                      index < lesson.unit
                        ? styles.segDone
                        : index === lesson.unit
                          ? styles.segNow
                          : styles.seg
                    }
                  />
                ))}
              </div>
              <span className={styles.count}>
                {solidCount} of {PATH_KEYS.length} solid
              </span>
            </div>
          </div>
        )}

        <div className={styles.topline}>
          <div className={styles.meter} hidden={mode === "learn"}>
            <output ref={timerRef} className={styles.timer} aria-label="Seconds" />
            <span className={styles.meterLabel}>
              {mode === "flow" ? "seconds left" : "seconds"}
            </span>
          </div>
          <div className={styles.streak} aria-hidden="true">
            <span ref={streakRef} className={styles.streakCount}>
              0
            </span>
            <span className={styles.streakLabel}>clean in a row</span>
            <span className={styles.streakTrack}>
              <span ref={streakBarRef} className={styles.streakBar} />
            </span>
          </div>
        </div>
        <div className={styles.viewport}>
          <div className={styles.scroller}>
            <span ref={caretRef} className={styles.caret}>
              <Mascot className={styles.rider} />
              <span
                className={phase === "running" ? styles.bar : `${styles.bar} ${styles.blink}`}
              />
            </span>
            <div ref={textRef} className={styles.text} />
          </div>
        </div>
        <p className={styles.hint} hidden={lesson ? lesson.guide === "onMiss" : !guide}>
          Next: <span ref={fingerRef} className={styles.finger} />
        </p>
        <Keyboard ref={keyboardRef} hidden={lesson ? lesson.guide === "onMiss" : !guide} />
        <p className={styles.hint}>
          {phase !== "ready"
            ? " "
            : lesson?.guide === "onMiss"
              ? "The guide is hidden now. It comes back if you miss a key."
              : lesson
                ? "No clock. A wrong key will not move you forward: find the right one, then go on."
                : mode === "learn"
                  ? "No clock here. Type at your normal pace."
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
                  {result.learn?.placed != null
                    ? `${result.learn.placed} of ${ALL_KEYS.length} keys skipped`
                    : result.learn?.focus.every(isSolid)
                      ? "solid"
                      : "keep going"}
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
            <div>
              <dt>evenness</dt>
              <dd>{percent(result.rhythm.evenness)}</dd>
            </div>
          </dl>

          {result.learn && (
            <div className={styles.next}>
              <div>
                <strong className={styles.whyTitle}>
                  {result.learn.placed != null
                    ? "Placement done"
                    : result.learn.nextPair
                      ? `Next: ${names(result.learn.nextPair)}`
                      : result.learn.focus.length === 0 || result.learn.focus.every(isSolid)
                        ? "Every key is solid"
                        : "Same keys, new words"}
                </strong>
                {result.learn.placed != null && (
                  <p className={styles.note}>
                    Learn now starts at the first key that needs work. Skipped keys still come back
                    if you start missing them.
                  </p>
                )}
                {result.learn.focus.map((progress) => (
                  <p key={progress.key} className={styles.note}>
                    <span className={styles.chip}>{keyName(progress.key)}</span>{" "}
                    {progress.needs === null ? "is solid." : `needs ${progress.needs}.`}
                  </p>
                ))}
                {result.learn.kinds[0] && (
                  <p className={styles.note}>
                    <strong>
                      Most common miss: {ERROR_HELP[result.learn.kinds[0].kind].title} (
                      {result.learn.kinds[0].count})
                    </strong>
                    . {ERROR_HELP[result.learn.kinds[0].kind].fix}
                  </p>
                )}
              </div>
              <button type="button" className={styles.again} onClick={proceed}>
                Continue <kbd>Enter</kbd>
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

          {result.rhythm.evenness !== null && (
            <p className={styles.note}>
              <strong>Rhythm: {percent(result.rhythm.evenness)} even.</strong>{" "}
              {result.rhythm.hesitations.length > 0
                ? `You paused longest before ${result.rhythm.hesitations
                    .map((item) => keyName(item.key))
                    .join(", ")}. Even beats fast: slow down until no key makes you wait.`
                : "No key made you wait. That steadiness is what speed is built on."}
            </p>
          )}
          {!result.summary.comparable && (
            <p className={styles.note}>
              This run was interrupted or used paste, so it is not counted toward your best.
            </p>
          )}
          <p className={styles.note}>
            {result.saved
              ? "Saved to your account."
              : "Not saved. Sign in to keep your progress and sync it across devices."}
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
