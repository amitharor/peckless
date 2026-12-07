import {
  applySession,
  buildDrill,
  buildWordDrill,
  CODE_LANGUAGES,
  COMMON_WORDS,
  type CodeLanguage,
  forecast,
  generateCode,
  generateWords,
  keyName,
  missedWords,
  msFromWpm,
  type Rhythm,
  rankTargets,
  rhythmOf,
  type SessionEvent,
  type SessionSummary,
  type SkillProfile,
  summarizeSession,
  type Target,
  wpmFromMs,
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
import { HeaderMenu } from "../menu/HeaderMenu.js";
import { savedSummary } from "./clock.js";
import { PracticeController } from "./controller.js";
import { bestWpm, type HistoryEntry, loadHistory, recordSession } from "./history.js";
import { GuideDock } from "./Keyboard.js";
import { LearnView } from "./LearnView.js";
import { Mascot } from "./Mascot.js";
import styles from "./PracticeView.module.css";
import { loadProfile, saveProfile } from "./profile.js";
import { TypingField } from "./TypingField.js";
import { targetWpm } from "./target.js";

const FLOW_MS = 30_000;
/** Enough text that a 200 WPM typist does not run out in 30 seconds. */
const FLOW_WORDS = 120;
const DRILL_WORDS = 36;
const GUIDE_KEY = "peckless.guide.v1";
const CODE_KEY = "peckless.code.v1";
/** Enough code that a 150 WPM typist does not run out in 30 seconds. */
const CODE_CHARS = 450;
const LANGUAGE_NAMES: Readonly<Record<CodeLanguage, string>> = {
  typescript: "TypeScript",
  python: "Python",
  rust: "Rust",
};

type Mode = "flow" | "code" | "drill" | "learn";
type Phase = "ready" | "running" | "done";

interface Result {
  readonly mode: Exclude<Mode, "learn">;
  readonly summary: SessionSummary;
  readonly saved: boolean;
  readonly previousBest: number | null;
  readonly next: Target | null;
  /** Words with a first try error in this run, to practice on their own. */
  readonly missed: ReadonlyArray<string>;
  readonly rhythm: Rhythm;
}

const whole = (value: number) => Math.round(value).toString();
const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);
const named = (target: Target) => `the ${target.id} ${target.kind}`;

/** The evidence behind a recommendation, in plain numbers. */
function evidence(target: Target, profile: SkillProfile | null): string {
  if (target.reason === "speed" && target.cleanMs !== null) {
    const goal = targetWpm();
    const now = Math.round(wpmFromMs(target.cleanMs));
    const trend = target.kind === "key" ? profile?.keys[target.id]?.trend : undefined;
    const outlook = trend ? forecast(trend, msFromWpm(goal)) : null;
    const when =
      outlook && outlook.sessions > 0
        ? ` At your current rate it gets there in about ${outlook.sessions} more ${outlook.sessions === 1 ? "session" : "sessions"}.`
        : "";
    return `clean but slow, about ${now} WPM against your target of ${goal}.${when}`;
  }
  const errors = Math.max(1, Math.round(target.errors));
  const attempts = Math.max(errors, Math.round(target.attempts));
  return `${errors} first try ${errors === 1 ? "error" : "errors"} in your last ${attempts} attempts.`;
}

const PACE_KEY = "peckless.pace.v1";

function loadLanguage(): CodeLanguage {
  try {
    const stored = window.localStorage.getItem(CODE_KEY);
    return CODE_LANGUAGES.find((language) => language === stored) ?? "typescript";
  } catch {
    return "typescript";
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
  const [language, setLanguage] = useState(loadLanguage);
  /** Words to drill on their own, such as the ones just missed. */
  const [custom, setCustom] = useState<ReadonlyArray<string> | null>(null);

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
    if (phase === "ready") setRound(Date.now());
  }, [vault.revision, phase]);

  // While a run is in progress the page steps back: only the text stays loud.
  useEffect(() => {
    if (mode === "learn") return;
    if (phase === "running") document.documentElement.dataset.typing = "true";
    else delete document.documentElement.dataset.typing;
  }, [phase, mode]);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLOutputElement>(null);
  const keyboardRef = useRef<HTMLDivElement>(null);
  const fingerRef = useRef<HTMLSpanElement>(null);
  const streakRef = useRef<HTMLSpanElement>(null);
  const streakBarRef = useRef<HTMLSpanElement>(null);

  const plan = useMemo(() => {
    const profile = profileRef.current;
    if (mode !== "drill" || !profile) return null;
    if (custom)
      return { text: buildWordDrill(custom, DRILL_WORDS, round), focus: null, review: [] };
    return buildDrill(profile, Date.now(), DRILL_WORDS, round, undefined, msFromWpm(targetWpm()));
  }, [mode, round, custom]);
  const target = useMemo(() => {
    if (plan) return plan.text;
    if (mode === "code") return generateCode(language, CODE_CHARS, round);
    return generateWords(FLOW_WORDS, round, COMMON_WORDS);
  }, [plan, mode, language, round]);

  const chooseLanguage = (next: CodeLanguage) => {
    setLanguage(next);
    try {
      window.localStorage.setItem(CODE_KEY, next);
    } catch {
      // The choice still holds for this visit.
    }
    start("code");
  };

  const start = useCallback((next: Mode, words: ReadonlyArray<string> | null = null) => {
    setCustom(words);
    setMode(next);
    setPhase("ready");
    setResult(null);
    setRound(Date.now());
  }, []);

  useEffect(() => {
    // Learn has its own screen and its own typing surface.
    if (mode === "learn") return;
    const input = inputRef.current;
    const text = textRef.current;
    const caret = caretRef.current;
    const timer = timerRef.current;
    if (!input || !text || !caret || !timer) return;

    const trace: SessionEvent[] | null = new URLSearchParams(window.location.search).has("trace")
      ? []
      : null;
    const controller = new PracticeController(
      {
        input,
        text,
        caret,
        timer,
        keyboard: keyboardRef.current,
        finger: fingerRef.current,
        notice: noticeRef.current,
        streak: streakRef.current,
        streakBar: streakBarRef.current,
      },
      {
        target,
        durationMs: mode === "drill" ? null : FLOW_MS,
        classes: {
          correct: styles.correct ?? "",
          incorrect: styles.incorrect ?? "",
          fixed: styles.fixed ?? "",
          nextKey: styles.nextKey ?? "",
          miss: styles.miss ?? "",
          missed: styles.missed ?? "",
          extra: styles.extra ?? "",
        },
        onStart: () => setPhase("running"),
        ...(trace ? { onEvent: (event) => trace.push(event) } : {}),
        onFinish: (state) => {
          const now = Date.now();
          const summary = summarizeSession(state);
          if (trace) {
            // Open the app with ?trace to capture a run that replays exactly.
            const options = {
              target,
              durationMs: state.durationMs,
              stopOnError: state.stopOnError,
            };
            Object.assign(window, { pecklessTrace: { options, events: trace, summary } });
          }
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
          recordRun({
            finishedAt: new Date(now).toISOString(),
            mode,
            summary: savedSummary(summary, state),
          });
          const next = rankTargets(learned, now, 1, msFromWpm(targetWpm()))[0] ?? null;
          const missed = missedWords(state);
          setResult({ mode, summary, saved, previousBest, next, missed, rhythm });
          setPhase("done");
        },
      },
    );
    controller.focus();
    return () => controller.destroy();
  }, [target, mode]);

  /** What Enter and the main button do once a run is finished. */
  const proceed = () => start(mode, custom);

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      start(mode, custom);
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
            className={mode === "code" ? styles.modeOn : styles.mode}
            aria-pressed={mode === "code"}
            onClick={() => start("code")}
          >
            Code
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
            aria-label="Finger guide"
            title={guide ? "Hide the finger guide" : "Show the finger guide"}
            onClick={toggleGuide}
          >
            Guide
          </button>
        </nav>
        <HeaderMenu onClose={() => inputRef.current?.focus()} />
        <AccountPanel onClose={() => inputRef.current?.focus()} />
      </header>

      <TypingField ref={inputRef} onKeyDown={onKeyDown} />
      <p ref={noticeRef} className={styles.notice} role="status" hidden />

      {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking the text only moves focus to the real input */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the input itself handles every key */}
      <section
        className={styles.stage}
        hidden={phase === "done" || mode === "learn"}
        onClick={() => inputRef.current?.focus()}
      >
        {mode === "code" && (
          <div className={styles.why}>
            <strong className={styles.whyTitle}>Code</strong>
            <div className={styles.languages} role="radiogroup" aria-label="Language">
              {CODE_LANGUAGES.map((option) => (
                // biome-ignore lint/a11y/useSemanticElements: a button group reads better here than native radios
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={language === option}
                  className={language === option ? styles.modeOn : styles.mode}
                  onClick={() => chooseLanguage(option)}
                >
                  {LANGUAGE_NAMES[option]}
                </button>
              ))}
            </div>
            <span>
              Brackets, symbols and Shift, the keys prose never trains. Line breaks are typed as
              spaces.
            </span>
          </div>
        )}

        {mode === "drill" && (
          <div className={styles.why}>
            {custom ? (
              <>
                <strong className={styles.whyTitle}>Your missed words</strong>
                <span>
                  The {custom.length} words you got wrong on the first try, each several times.
                </span>
              </>
            ) : plan?.focus ? (
              <>
                <strong className={styles.whyTitle}>
                  Today: <span className={styles.chip}>{plan.focus.id}</span>
                </strong>
                <span>
                  Why: {evidence(plan.focus, profileRef.current)}
                  {plan.focus.reason === "errors" &&
                    " An estimate from few attempts, not a mastery score."}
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

        <div className={styles.topline}>
          <div className={styles.meter}>
            <output ref={timerRef} className={styles.timer} aria-label="Seconds" />
            <span className={styles.meterLabel}>
              {mode === "drill" ? "seconds" : "seconds left"}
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
              <span
                className={phase === "running" ? styles.bar : `${styles.bar} ${styles.blink}`}
              />
            </span>
            <div ref={textRef} className={styles.text} data-practice-text />
          </div>
        </div>
        <GuideDock keyboardRef={keyboardRef} fingerRef={fingerRef} hidden={!guide} />
        <p className={styles.hint}>
          {phase === "ready" ? "Just start typing. The clock starts on your first key." : " "}
          <span className={styles.focusHint}> Click here to focus.</span>
        </p>
      </section>

      {mode === "learn" && <LearnView revision={vault.revision} />}

      {mode !== "learn" && phase === "done" && result && (
        <section className={styles.results} aria-live="polite">
          <div className={styles.headline}>
            <span className={styles.bigNumber}>{whole(result.summary.wpm)}</span>
            <span className={styles.bigLabel}>
              words per minute
              {isBest && <strong className={styles.badge}>new best</strong>}
              {result.mode === "drill" && <strong className={styles.badge}>drill done</strong>}
              {result.mode === "code" && (
                <strong className={styles.badge}>{LANGUAGE_NAMES[language]}</strong>
              )}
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

          <div className={styles.next}>
            {result.next ? (
              <>
                <div>
                  <strong className={styles.whyTitle}>
                    Next: drill <span className={styles.chip}>{result.next.id}</span>
                  </strong>
                  <p className={styles.note}>
                    Why {named(result.next)}: {evidence(result.next, profileRef.current)}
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
                  Nothing is missed often and no key is slower than your target. Peckless calls a
                  key or pair weak after 8 tries with 2 first try misses, or when it is slower than
                  your target speed.
                </p>
              </div>
            )}
          </div>

          {result.missed.length >= 2 && (
            <div className={styles.next}>
              <div>
                <strong className={styles.whyTitle}>
                  {result.missed.length} words tripped you up
                </strong>
                <p className={styles.note}>
                  {result.missed.slice(0, 8).join(", ")}
                  {result.missed.length > 8 && " and more"}
                </p>
              </div>
              <button
                type="button"
                className={styles.again}
                onClick={() => start("drill", result.missed)}
              >
                Practice them
              </button>
            </div>
          )}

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
              This run was interrupted, or text arrived without being typed, so it is not counted
              toward your best.
            </p>
          )}
          <p className={styles.note}>
            {result.saved
              ? "Saved to your account."
              : "Not saved. Sign in to keep your progress and sync it across devices."}
          </p>
          <button
            type="button"
            className={result.next ? styles.againQuiet : styles.again}
            onClick={() => start(result.mode, custom)}
          >
            Go again <kbd>Enter</kbd>
          </button>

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
