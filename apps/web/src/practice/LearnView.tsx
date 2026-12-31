import {
  applyLesson,
  createRandom,
  fingerFor,
  isMeasurable,
  keyName,
  type LessonPlan,
  type LessonWords,
  lessonText,
  msForWpm,
  practiceToday,
  readyKeys,
  type SessionState,
  START_KEYS,
  standing,
  summarizeSession,
  TOUCH_ORDER,
  type TouchState,
  teachKey,
} from "@peckless/core";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordRun } from "../account/vault.js";
import { usePrefs } from "../settings/prefs.js";
import { savedSummary } from "./clock.js";
import { PracticeController } from "./controller.js";
import { GuideDock } from "./Keyboard.js";
import styles from "./Learn.module.css";
import { loadLearn, today, updateLearn } from "./learn.js";
import practice from "./PracticeView.module.css";
import { playKey, playMiss, playThock } from "./sound.js";
import { TypingField } from "./TypingField.js";

/**
 * Learn: touch typing taught one key at a time. Lessons follow each other
 * with no map and no menus; above the text, every key's progress, the key
 * being worked on and why. See docs/learn.md.
 */

/** Minutes a day that are worth it; past twice this, Learn suggests a break. */
const DAILY_GOAL_MIN = 15;
/** The guide shows only after this long without a key. */
const HESITATION_MS = 1200;
/** A guest's progress isn't kept, but the hands screen needn't repeat on this device. */
const HANDS_KEY = "peckless.hands.v1";

function handsSeenHere(): boolean {
  try {
    return window.localStorage.getItem(HANDS_KEY) === "1";
  } catch {
    return false;
  }
}

type View =
  | { readonly name: "hands" }
  | { readonly name: "meet"; readonly key: string }
  | { readonly name: "lesson" };

interface Last {
  readonly wpm: number;
  readonly accuracy: number;
  readonly focus: string | null;
  /** How far the focus key moved toward learned, in percentage points. */
  readonly gain: number | null;
  readonly learned: ReadonlyArray<string>;
}

function useWords(): LessonWords | null {
  const [words, setWords] = useState<LessonWords | null>(null);
  useEffect(() => {
    let live = true;
    // The word list is a separate download, fetched only when Learn opens.
    void import("@peckless/core/words").then((module) => {
      if (live) setWords({ common: module.COMMON, familiar: module.FAMILIAR });
    });
    return () => {
      live = false;
    };
  }, []);
  return words;
}

export function LearnView({
  revision,
  physical = false,
  onExit,
}: {
  revision: number;
  physical?: boolean;
  onExit: () => void;
}) {
  const words = useWords();
  const prefs = usePrefs();
  const target = prefs.learnWpm;
  const [course, setCourse] = useState<TouchState>(() => loadLearn().touch);
  const [view, setView] = useState<View>(() =>
    loadLearn().handsShown || handsSeenHere() ? { name: "lesson" } : { name: "hands" },
  );
  const [round, setRound] = useState(() => Date.now());
  const [last, setLast] = useState<Last | null>(null);
  const [running, setRunning] = useState(false);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.typing;
    },
    [],
  );

  // Another device may have moved the course on; take it up between lessons.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new revision is the signal to reload
  useEffect(() => {
    if (!running) setCourse(loadLearn().touch);
  }, [revision, running]);

  const plan: LessonPlan | null = useMemo(
    () => (words ? lessonText(course, words, createRandom(round), { targetWpm: target }) : null),
    [course, words, round, target],
  );

  const handsDone = useCallback(() => {
    updateLearn(() => ({ handsShown: true }));
    try {
      window.localStorage.setItem(HANDS_KEY, "1");
    } catch {
      // Shown again next visit; no harm.
    }
    setView({ name: "lesson" });
  }, []);
  const toLesson = useCallback(() => setView({ name: "lesson" }), []);

  const finish = (session: SessionState) => {
    if (!words || !plan) return;
    const now = Date.now();
    const before = plan.focus ? standing(plan.focus, course.stats[plan.focus], target).progress : 0;
    const outcome = applyLesson(course, session, now, words, target);
    const summary = summarizeSession(session);
    const after = plan.focus
      ? standing(plan.focus, outcome.state.stats[plan.focus], target).progress
      : null;
    updateLearn(() => ({ touch: outcome.state }), {
      date: today(),
      xp: 0,
      practiceMs: summary.elapsedMs,
      lesson: {
        ms: summary.elapsedMs,
        keys: summary.positionsAttempted,
        errors: summary.firstAttemptErrors,
      },
    });
    const saved = savedSummary(summary, session);
    if (isMeasurable(saved)) {
      recordRun({ finishedAt: new Date(now).toISOString(), mode: "learn", summary: saved });
    }
    setCourse(outcome.state);
    setLast({
      wpm: summary.wpm,
      accuracy: summary.firstAttemptAccuracy ?? 0,
      focus: plan.focus,
      gain: after === null ? null : Math.round((after - before) * 100),
      learned: outcome.learned,
    });
    delete document.documentElement.dataset.typing;
    setRunning(false);
    setRound(now);
    if (outcome.added) setView({ name: "meet", key: outcome.added });
  };

  if (view.name === "hands") return <Hands onReady={handsDone} />;
  if (view.name === "meet") return <Meet letter={view.key} onReady={toLesson} />;
  const ready = words ? readyKeys(course.keys, words) : new Set<string>();
  const learnedKeys = new Set(
    course.keys.filter((key) => standing(key, course.stats[key], target).learned),
  );
  return (
    <section className={styles.learn} aria-label="Learn">
      {running && (
        <div className={practice.mobileControls}>
          <button
            type="button"
            className={practice.mobileRestart}
            onClick={() => {
              if (window.confirm("Leave this lesson?")) onExit();
            }}
          >
            Leave lesson
          </button>
        </div>
      )}
      <KeyStrip course={course} target={target} ready={ready} />
      <Focus course={course} focus={plan?.focus ?? null} target={target} />
      {plan ? (
        <Lesson
          key={`${round}`}
          text={plan.text}
          learned={learnedKeys}
          prefs={prefs}
          physical={physical}
          onStart={() => {
            // While a lesson runs the page steps back, as it does in Flow.
            document.documentElement.dataset.typing = "true";
            setRunning(true);
          }}
          onFinish={finish}
        />
      ) : (
        <p className={styles.loading}>Getting the words ready…</p>
      )}
      <Footer course={course} last={last} />
    </section>
  );
}

/** Every letter in the order it is taught: how far along each key in play is. */
function KeyStrip({
  course,
  target,
  ready,
}: {
  course: TouchState;
  target: number;
  ready: ReadonlySet<string>;
}) {
  const learned = course.keys.filter((key) => standing(key, course.stats[key], target).learned);
  return (
    <figure className={styles.strip}>
      <figcaption className={styles.stripHead}>
        <span>
          <b>{learned.length}</b> of 26 keys learned
        </span>
        <span>
          {course.keys.length} in play · target {target} wpm and 96%
        </span>
      </figcaption>
      <ol className={styles.keys}>
        {[...TOUCH_ORDER].map((key) => {
          const inPlay = course.keys.includes(key);
          const state = standing(key, course.stats[key], target);
          const status = !inPlay
            ? "later"
            : state.learned
              ? "learned"
              : course.focus?.key === key
                ? "focus"
                : course.behind.includes(key)
                  ? "behind"
                  : !ready.has(key)
                    ? "waiting"
                    : "learning";
          return (
            <li
              key={key}
              className={styles.keyTile}
              data-status={status}
              style={{ "--progress": inPlay ? state.progress : 0 } as CSSProperties}
              title={
                !inPlay
                  ? `${key.toUpperCase()}: comes later`
                  : status === "waiting"
                    ? `${key.toUpperCase()}: waits until there are words for it`
                    : `${key.toUpperCase()}: ${Math.round(state.progress * 100)}% of the way to learned`
              }
            >
              <span className={styles.keyCap}>{key}</span>
              <span className={styles.keyFill} aria-hidden="true" />
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

/** The key this lesson is about, its numbers, and how far each is from learned. */
function Focus({
  course,
  focus,
  target,
}: {
  course: TouchState;
  focus: string | null;
  target: number;
}) {
  if (!focus) {
    return (
      <p className={styles.focusNone}>
        Every key in play is learned. Keep going to unlock the next one.
      </p>
    );
  }
  const state = standing(focus, course.stats[focus], target);
  const goalMs = Math.round(msForWpm(target));
  return (
    <div className={styles.focus}>
      <span className={styles.focusKey}>{focus}</span>
      <div className={styles.focusText}>
        <span className={styles.focusWhy}>
          {course.behind.includes(focus)
            ? "In review: it was let through while still slow."
            : state.tries === 0 && course.keys.indexOf(focus) < START_KEYS.length
              ? "Your first keys take turns: this lesson, every word has this one."
              : state.tries === 0
                ? "New. It's in every word until it's learned."
                : "Your weakest key right now, so it's in every word."}{" "}
          <span className={styles.focusFinger}>{fingerFor(focus)}</span>
        </span>
        <dl className={styles.focusNumbers}>
          <div>
            <dt>speed</dt>
            <dd>
              {state.ms === null ? "–" : `${Math.round(state.ms)} ms`}
              <small> / {goalMs}</small>
            </dd>
          </div>
          <div>
            <dt>first try</dt>
            <dd>
              {state.accuracy === null ? "–" : `${Math.round(state.accuracy * 100)}%`}
              <small> / 96%</small>
            </dd>
          </div>
          <div>
            <dt>tries</dt>
            <dd>
              {state.tries}
              <small> / 25</small>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function Lesson({
  text,
  learned,
  prefs,
  physical,
  onStart,
  onFinish,
}: {
  text: string;
  learned: ReadonlySet<string>;
  prefs: ReturnType<typeof usePrefs>;
  physical: boolean;
  onStart: () => void;
  onFinish: (session: SessionState) => void;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLOutputElement>(null);
  const keyboardRef = useRef<HTMLDivElement>(null);
  const fingerRef = useRef<HTMLSpanElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const handlers = useRef({ onStart, onFinish, prefs });
  handlers.current = { onStart, onFinish, prefs };

  // One controller per lesson: the text and the learned keys are fixed for it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new lesson remounts this component
  useEffect(() => {
    const input = inputRef.current;
    const textElement = textRef.current;
    const caret = caretRef.current;
    const timer = timerRef.current;
    if (!input || !textElement || !caret || !timer) return;
    const controller = new PracticeController(
      {
        input,
        text: textElement,
        caret,
        timer,
        keyboard: keyboardRef.current,
        finger: fingerRef.current,
        notice: noticeRef.current,
      },
      {
        target: text,
        durationMs: null,
        stopOnError: handlers.current.prefs.stopOnError,
        backspace: handlers.current.prefs.backspace,
        smoothCaret: handlers.current.prefs.smoothCaret,
        guideAfterMs: HESITATION_MS,
        guideSkip: learned,
        classes: {
          correct: practice.correct ?? "",
          incorrect: practice.incorrect ?? "",
          fixed: practice.fixed ?? "",
          nextKey: practice.nextKey ?? "",
          miss: practice.miss ?? "",
          missed: practice.missed ?? "",
          extra: practice.extra ?? "",
        },
        onStart: () => handlers.current.onStart(),
        onKey: (clean) => {
          const { keySound, errorSound } = handlers.current.prefs;
          if (!clean && errorSound) playMiss();
          else if (keySound === "click") playKey();
          else if (keySound === "thock") playThock();
        },
        onFinish: (state) => handlers.current.onFinish(state),
      },
    );
    controller.focus();
    return () => controller.destroy();
  }, []);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the text only moves focus to the real input
    // biome-ignore lint/a11y/useKeyWithClickEvents: the input itself handles every key
    <div
      className={`${practice.stage} ${styles.lesson}`}
      data-caret={prefs.caret}
      data-font={prefs.fontSize}
      data-smooth={prefs.smoothCaret ? undefined : "off"}
      onClick={() => inputRef.current?.focus()}
    >
      <TypingField ref={inputRef} physical={physical} />
      <p ref={noticeRef} className={practice.notice} role="status" hidden />
      <output ref={timerRef} className={styles.hiddenTimer} aria-hidden="true" />
      <div className={practice.viewport}>
        <div className={practice.scroller}>
          <span ref={caretRef} className={practice.caret}>
            <span className={practice.bar} />
          </span>
          <div ref={textRef} className={practice.text} data-practice-text data-learn-text />
        </div>
      </div>
      <GuideDock keyboardRef={keyboardRef} fingerRef={fingerRef} hidden />
    </div>
  );
}

function Footer({ course, last }: { course: TouchState; last: Last | null }) {
  const { minutes, streak } = practiceToday(course, Date.now());
  const goal = Math.min(1, minutes / DAILY_GOAL_MIN);
  return (
    <div className={styles.footer}>
      <div className={styles.today}>
        <span className={styles.todayLabel}>
          <b>{Math.floor(minutes)}</b> of {DAILY_GOAL_MIN} min today
          {streak > 1 && <> · {streak} days in a row</>}
        </span>
        <span className={styles.todayTrack} aria-hidden="true">
          <span className={styles.todayFill} style={{ transform: `scaleX(${goal})` }} />
        </span>
        {minutes >= DAILY_GOAL_MIN * 2 ? (
          <span className={styles.todayNote}>
            Good place to stop: practice spread over days sticks better than one long session.
          </span>
        ) : minutes >= DAILY_GOAL_MIN ? (
          <span className={styles.todayNote}>Today's goal is done.</span>
        ) : null}
      </div>
      {last && (
        <p className={styles.last} role="status">
          Last lesson: <b>{Math.round(last.wpm)}</b> wpm, <b>{Math.round(last.accuracy * 100)}%</b>{" "}
          first try
          {last.focus && last.gain !== null && last.gain !== 0 && (
            <>
              {" "}
              · {keyName(last.focus)} {last.gain > 0 ? "+" : "−"}
              {Math.abs(last.gain)}%
            </>
          )}
          {last.learned.length > 0 && (
            <>
              {" "}
              · <b className={styles.learnedNote}>learned {last.learned.map(keyName).join(", ")}</b>
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** The one screen before the first lesson: where the hands go. */
function Hands({ onReady }: { onReady: () => void }) {
  const [found, setFound] = useState("");
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === "f" && !found.includes("f")) setFound((now) => `${now}f`);
      if (key === "j" && found.includes("f") && !found.includes("j")) setFound((now) => `${now}j`);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [found]);
  useEffect(() => {
    if (found.includes("f") && found.includes("j")) {
      const timer = window.setTimeout(onReady, 500);
      return () => window.clearTimeout(timer);
    }
  }, [found, onReady]);
  return (
    <section className={styles.intro} aria-label="Where your hands go">
      <h2 className={styles.introTitle}>Hands first.</h2>
      <ol className={styles.introSteps}>
        <li>
          Left fingers on <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> <kbd>F</kbd>, right fingers on{" "}
          <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> <kbd>;</kbd>, thumbs on Space.
        </li>
        <li>
          Feel the small bumps on <kbd>F</kbd> and <kbd>J</kbd>. That's how you find home without
          looking.
        </li>
        <li>Every key has one finger. Reach for it, then come straight back home.</li>
        <li>
          Eyes stay on the screen. If they drift down, cover your hands with a cloth for a few days:
          it's the fastest way to break the habit.
        </li>
      </ol>
      <GuideDock hidden={false} lit="fj" />
      <p className={styles.introPrompt}>
        Without looking, press <kbd data-done={found.includes("f") || undefined}>F</kbd> then{" "}
        <kbd data-done={found.includes("j") || undefined}>J</kbd>.
      </p>
    </section>
  );
}

/** A new key: its finger and its reach, then the first press, found by feel. */
function Meet({ letter, onReady }: { letter: string; onReady: () => void }) {
  const [wrong, setWrong] = useState(0);
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.key.length !== 1) return;
      if (event.key.toLowerCase() === letter) onReady();
      else setWrong((count) => count + 1);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [letter, onReady]);
  return (
    <section className={styles.intro} aria-label={`New key: ${letter.toUpperCase()}`}>
      <p className={styles.introEyebrow}>New key</p>
      <div className={styles.meet}>
        <span className={styles.meetKey}>{letter}</span>
        <p className={styles.meetHow}>{teachKey(letter)}</p>
      </div>
      <GuideDock hidden={false} lit={letter} />
      <p className={styles.introPrompt}>
        {wrong > 0 ? "Not that one. " : ""}Keep your eyes here, and press{" "}
        <kbd>{letter.toUpperCase()}</kbd> by feel.
      </p>
    </section>
  );
}
