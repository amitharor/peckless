import {
  ARM_LABELS,
  applySession,
  armEstimate,
  buildDrill,
  buildWordDrill,
  CODE_LANGUAGES,
  COMMON_WORDS,
  type CodeLanguage,
  chooseArm,
  type DrillArm,
  factors,
  flowReward,
  forecast,
  generateCode,
  generateWords,
  hardestWords,
  median,
  missedWords,
  modelQuality,
  msFromWpm,
  playArm,
  type Rhythm,
  type RunDetail,
  rankTargets,
  rewardArm,
  rhythmOf,
  runDetail,
  type SessionEvent,
  type SessionSummary,
  type SkillProfile,
  speedTimeline,
  summarizeSession,
  type Target,
  type Timeline,
  type TypedLetter,
  thirdsOf,
  typedWords,
  WORDS,
  wpmFromMs,
} from "@peckless/core";
import {
  type KeyboardEvent,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AccountPanel } from "../account/AccountPanel.js";
import { allRuns } from "../account/allRuns.js";
import { getState, type Run, recordRun, subscribe } from "../account/vault.js";
import {
  type InputMode,
  isTouchScreen,
  loadInputMode,
  saveInputMode,
} from "../layout/inputMode.js";
import { HeaderMenu } from "../menu/HeaderMenu.js";
import { FLOW_LENGTHS, type Prefs, setPref, usePrefs } from "../settings/prefs.js";
import { ConfirmButton } from "./ConfirmButton.js";
import { savedSummary } from "./clock.js";
import { PracticeController } from "./controller.js";
import { curveFromSpeeds, fastest, type Ghost } from "./ghost.js";
import { bestWpm, loadHistory, recordSession } from "./history.js";
import { GuideDock } from "./Keyboard.js";
import { LearnView } from "./LearnView.js";
import { Mascot } from "./Mascot.js";
import { learnFrom, loadBandit, loadModel, primePrior, saveBandit } from "./model.js";
import styles from "./PracticeView.module.css";
import { loadProfile, saveProfile } from "./profile.js";
import { Results } from "./Results.js";
import { playKey, playMiss, playThock } from "./sound.js";
import { TypingField } from "./TypingField.js";
import { targetWpm } from "./target.js";

// Stats, Film, Settings and Account load when first opened, so typing starts sooner.
const StatsPage = lazy(() =>
  import("../stats/StatsPage.js").then((m) => ({ default: m.StatsPage })),
);
const SettingsPage = lazy(() =>
  import("../settings/SettingsPage.js").then((m) => ({ default: m.SettingsPage })),
);
const FilmPage = lazy(() => import("../film/FilmPage.js").then((m) => ({ default: m.FilmPage })));
const AccountPage = lazy(() =>
  import("../account/AccountPage.js").then((m) => ({ default: m.AccountPage })),
);

/** Enough text that a 200 WPM typist does not run out before the clock. */
const flowWords = (seconds: number) => Math.ceil((seconds * 200) / 60) + 20;
const DRILL_WORDS = 36;
const CODE_KEY = "peckless.code.v1";
/** Enough code that a 150 WPM typist does not run out before the clock. */
const codeChars = (seconds: number) => seconds * 15;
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
  readonly preview?: boolean;
  readonly previousBest: number | null;
  readonly next: Target | null;
  /** Words with a first try error in this run, to practice on their own. */
  readonly missed: ReadonlyArray<string>;
  readonly timeline: Timeline;
  readonly rhythm: Rhythm;
  readonly detail: RunDetail | null;
  readonly words: ReadonlyArray<ReadonlyArray<TypedLetter>>;
  readonly lengthMs: number | null;
  /** The run as it was saved, to check it against your records. */
  readonly run: Run;
}

/**
 * Your fastest run at this length that has a second by second record: from
 * this device's history, or from every run on the account.
 */
function useGhost(flowMs: number, wanted: boolean): () => Ghost | null {
  const remote = useRef<Ghost | null>(null);
  useEffect(() => {
    remote.current = null;
    if (!wanted) return;
    let live = true;
    void allRuns().then((runs) => {
      if (!live) return;
      remote.current = fastest(
        runs
          .filter((run) => run.mode === "flow")
          .map((run) => {
            const summary = run.summary as {
              wpm?: number;
              comparable?: boolean;
              durationMs?: number | null;
              perSecond?: { wpm: ReadonlyArray<number> } | null;
            };
            return summary.comparable !== false &&
              (summary.durationMs ?? 30_000) === flowMs &&
              summary.perSecond?.wpm.length
              ? { wpm: summary.wpm ?? 0, curve: curveFromSpeeds(summary.perSecond.wpm, flowMs) }
              : null;
          }),
      );
    });
    return () => {
      live = false;
    };
  }, [flowMs, wanted]);
  return useCallback(() => {
    if (!wanted) return null;
    const local = loadHistory()
      .filter((entry) => entry.comparable && entry.durationMs === flowMs && entry.chars?.length)
      .map((entry) => ({ wpm: entry.wpm, curve: entry.chars ?? [] }));
    return fastest([...local, remote.current]);
  }, [flowMs, wanted]);
}

/** The pace caret's speed for the chosen kind, or null for none yet. */
function paceFor(choice: Pick<Prefs, "pace" | "paceWpm">, flowMs: number): number | null {
  if (choice.pace === "off") return null;
  if (choice.pace === "custom") return choice.paceWpm;
  if (choice.pace === "target") return targetWpm();
  const history = loadHistory().filter((entry) => entry.comparable && entry.durationMs === flowMs);
  if (choice.pace === "best") return bestWpm(history, flowMs);
  const recent = history.slice(0, 10).map((entry) => entry.wpm);
  return recent.length ? (median(recent) ?? null) : null;
}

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

type Screen = "practice" | "stats" | "film" | "settings" | "account";

const PAGES: ReadonlyArray<Screen> = ["stats", "film", "settings", "account"];

/** Stats, Film, Settings and Account are pages with their own address. */
function screenFromPath(): Screen {
  const path = window.location.pathname.replace(/\/+$/, "").slice(1);
  // History was the old name for Stats; old links still land there.
  if (path === "history") return "stats";
  // The film took the Lab's place; old links to the Lab land on it.
  if (path === "lab") {
    window.history.replaceState(null, "", "/film");
    return "film";
  }
  return PAGES.find((page) => page === path) ?? "practice";
}

function showScreen(next: Screen): void {
  const path = next === "practice" ? "/" : `/${next}`;
  if (window.location.pathname !== path) window.history.pushState(null, "", path);
}

export function PracticeView() {
  const [touchDevice] = useState(isTouchScreen);
  const [inputMode, setInputModeState] = useState<InputMode>(() => loadInputMode(touchDevice));
  const setInputMode = (next: InputMode) => {
    setInputModeState(next);
    saveInputMode(next);
  };
  const [mode, setMode] = useState<Mode>("flow");
  const [round, setRound] = useState(() => Date.now());
  const [phase, setPhase] = useState<Phase>("ready");
  const [result, setResult] = useState<Result | null>(null);
  const typing = usePrefs();
  const { guide, flowSeconds } = typing;
  const flowMs = flowSeconds * 1000;
  const ghost = useGhost(flowMs, typing.pace === "best");
  const guideOnMiss = guide === "miss";
  const [screen, setScreen] = useState<Screen>(screenFromPath);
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
    if (phase === "ready") setRound(Date.now());
  }, [vault.revision, phase]);

  // A new typist's model starts from what typists in general look like.
  // Learn's word list is fetched right after the first screen, off the
  // first route's budget, so Learn still works if the connection drops.
  useEffect(() => {
    void primePrior();
    void import("@peckless/core/words").catch(() => {});
  }, []);

  // While a run is in progress the page steps back: only the text stays loud.
  useEffect(() => {
    if (mode === "learn") return;
    if (phase === "running" && screen === "practice")
      document.documentElement.dataset.typing = "true";
    else delete document.documentElement.dataset.typing;
    return () => {
      delete document.documentElement.dataset.typing;
    };
  }, [phase, mode, screen]);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLOutputElement>(null);
  const keyboardRef = useRef<HTMLDivElement>(null);
  const fingerRef = useRef<HTMLSpanElement>(null);
  const streakRef = useRef<HTMLSpanElement>(null);
  const streakBarRef = useRef<HTMLSpanElement>(null);
  const paceRef = useRef<HTMLSpanElement>(null);
  const liveWpmRef = useRef<HTMLSpanElement>(null);
  const liveAccuracyRef = useRef<HTMLSpanElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  // Typing choices are read when a run is set up, so a change in Settings
  // never reaches into a run that is under way.
  const typingRef = useRef(typing);
  typingRef.current = typing;

  const plan = useMemo(() => {
    const profile = profileRef.current;
    if (mode !== "drill" || !profile) return null;
    if (custom)
      return { text: buildWordDrill(custom, DRILL_WORDS, round), focus: null, review: [] };
    const drill = buildDrill(
      profile,
      Date.now(),
      DRILL_WORDS,
      round,
      undefined,
      msFromWpm(targetWpm()),
    );
    // A bandit picks the kind of drill that has helped this typist
    // most, judged by the Flow run that follows it (core/bandit.ts).
    const model = loadModel();
    const available: DrillArm[] = [
      ...(drill.focus ? (["weak"] as const) : []),
      ...(modelQuality(model).ready ? (["model"] as const) : []),
      "broad",
    ];
    const bandit = loadBandit();
    const arm = chooseArm(bandit, available, round);
    const why = { arm, bandit };
    if (arm === "weak") return { ...drill, ...why };
    if (arm === "model") {
      // The words the model expects this typist to slip on, and the habit that makes them hard.
      const habit = factors(model).sort((a, b) => b.slipTimes - a.slipTimes)[0];
      return {
        ...drill,
        ...why,
        focus: null,
        text: hardestWords(model, DRILL_WORDS, round).join(" "),
        habit: habit && habit.slipTimes > 1.2 ? habit : undefined,
      };
    }
    return drill.focus
      ? { ...drill, ...why, focus: null, text: buildWordDrill(WORDS, DRILL_WORDS, round) }
      : { ...drill, ...why };
  }, [mode, round, custom]);
  const armRef = useRef<DrillArm | null>(null);
  armRef.current = plan && "arm" in plan ? (plan.arm ?? null) : null;
  const target = useMemo(() => {
    if (plan) return plan.text;
    if (mode === "code") return generateCode(language, codeChars(flowSeconds), round);
    return generateWords(flowWords(flowSeconds), round, COMMON_WORDS);
  }, [plan, mode, language, round, flowSeconds]);

  const chooseLanguage = (next: CodeLanguage) => {
    setLanguage(next);
    try {
      window.localStorage.setItem(CODE_KEY, next);
    } catch {
      // The choice still holds for this visit.
    }
    start("code");
  };

  const go = useCallback((next: Screen) => {
    showScreen(next);
    setScreen(next);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const back = () => setScreen(screenFromPath());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const start = useCallback((next: Mode, words: ReadonlyArray<string> | null = null) => {
    showScreen("practice");
    setScreen("practice");
    setCustom(words);
    setMode(next);
    setPhase("ready");
    setResult(null);
    setRound(Date.now());
  }, []);

  useEffect(() => {
    // Learn has its own screen and its own typing surface; pages have none.
    if (mode === "learn" || screen !== "practice") return;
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
        pace: paceRef.current,
        liveWpm: liveWpmRef.current,
        liveAccuracy: liveAccuracyRef.current,
        progress: progressRef.current,
      },
      {
        target,
        durationMs: mode === "drill" ? null : flowMs,
        stopOnError: typing.stopOnError,
        backspace: typing.backspace,
        smoothCaret: typing.smoothCaret,
        paceWpm: paceFor({ pace: typing.pace, paceWpm: typing.paceWpm }, flowMs),
        // Best replays your best run second by second when there's a record of it.
        paceCurve: () => ghost()?.curve ?? null,
        onKey: (clean) => {
          const { keySound, errorSound } = typingRef.current;
          if (!clean && errorSound) playMiss();
          else if (keySound === "click") playKey();
          else if (keySound === "thock") playThock();
        },
        classes: {
          correct: styles.correct ?? "",
          incorrect: styles.incorrect ?? "",
          fixed: styles.fixed ?? "",
          nextKey: styles.nextKey ?? "",
          miss: styles.miss ?? "",
          missed: styles.missed ?? "",
          extra: styles.extra ?? "",
        },
        guideOnMiss,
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
          // An explicitly unranked touchscreen preview never reaches persistence,
          // learning, bandit rewards, bests, or account synchronization.
          if (inputMode === "preview") {
            setResult({
              mode,
              summary,
              saved: false,
              preview: true,
              previousBest: null,
              next: null,
              missed: [],
              rhythm,
              timeline: speedTimeline(state),
              detail: runDetail(state),
              words: typedWords(state),
              lengthMs: state.durationMs,
              run: {
                finishedAt: new Date(now).toISOString(),
                mode,
                summary: savedSummary(summary, state),
              },
            });
            inputRef.current?.blur();
            setPhase("done");
            return;
          }
          if (rhythm.medianMs !== null) {
            try {
              window.localStorage.setItem(PACE_KEY, String(rhythm.medianMs));
            } catch {
              // The beat falls back to its default pace.
            }
          }
          const timeline = speedTimeline(state);
          learnFrom(state);
          const learned = applySession(loadProfile(), state, now);
          profileRef.current = learned;
          let saved = saveProfile(learned);
          let previousBest: number | null = null;
          if (mode === "drill" && armRef.current) {
            saveBandit(playArm(loadBandit(), armRef.current));
          }
          if (mode === "flow") {
            const history = loadHistory();
            if (summary.comparable) {
              const recent = history
                .filter((entry) => entry.comparable && entry.durationMs === flowMs)
                .map((entry) => entry.wpm);
              const reward = flowReward(recent, summary.wpm);
              if (reward !== null) saveBandit(rewardArm(loadBandit(), reward));
            }
            previousBest = bestWpm(history, flowMs);
            const detail = runDetail(state);
            const recorded = recordSession(
              summary,
              flowMs,
              thirdsOf(timeline),
              detail ? curveFromSpeeds(detail.wpm, flowMs) : null,
            );
            saved = saved && recorded.saved;
          }
          const run: Run = {
            finishedAt: new Date(now).toISOString(),
            mode,
            summary: savedSummary(summary, state),
          };
          recordRun(run);
          const next = rankTargets(learned, now, 1, msFromWpm(targetWpm()))[0] ?? null;
          const missed = missedWords(state);
          setResult({
            mode,
            summary,
            saved,
            previousBest,
            next,
            missed,
            rhythm,
            timeline,
            detail: runDetail(state),
            words: typedWords(state),
            lengthMs: state.durationMs,
            run,
          });
          setPhase("done");
        },
      },
    );
    if (!touchDevice || inputMode === "physical") controller.focus();
    return () => controller.destroy();
  }, [
    target,
    mode,
    screen,
    inputMode,
    touchDevice,
    guideOnMiss,
    flowMs,
    typing.stopOnError,
    typing.backspace,
    typing.smoothCaret,
    typing.pace,
    typing.paceWpm,
    ghost,
  ]);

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

  // The header switch turns the guide off, or back on in full; Settings
  // also offers showing it only after a miss.
  const toggleGuide = () => {
    setPref("guide", guide === "never" ? "always" : "never");
    if (!touchDevice) inputRef.current?.focus();
  };

  // On Settings or Account no mode is lit: you are not in one.
  const isLit = (option: Mode) => screen === "practice" && mode === option;

  const isBest =
    result?.mode === "flow" &&
    !result.preview &&
    result.summary.comparable &&
    (result.previousBest === null || result.summary.wpm > result.previousBest);
  // How this run sits against the best, for a Flow run that counts.
  const against =
    result?.mode === "flow" && result.summary.comparable && result.previousBest !== null && !isBest
      ? `best ${Math.round(result.previousBest)} · ${Math.round(result.previousBest - result.summary.wpm)} under`
      : null;

  return (
    <main
      className={styles.page}
      data-screen={screen}
      data-phase={phase}
      data-input-mode={inputMode}
      data-mode={mode}
    >
      <header className={styles.header}>
        <Mascot className={phase === "done" ? `${styles.mascot} ${styles.hop}` : styles.mascot} />
        <span className={styles.wordmark}>peckless</span>
        <nav className={styles.modes} aria-label="Practice mode">
          <button
            type="button"
            className={isLit("flow") ? styles.modeOn : styles.mode}
            aria-pressed={isLit("flow")}
            onClick={() => start("flow")}
          >
            Flow
          </button>
          <button
            type="button"
            className={isLit("code") ? styles.modeOn : styles.mode}
            aria-pressed={isLit("code")}
            onClick={() => start("code")}
          >
            Code
          </button>
          <button
            type="button"
            className={isLit("drill") ? styles.modeOn : styles.mode}
            aria-pressed={isLit("drill")}
            onClick={() => start("drill")}
          >
            Drill
          </button>
          <button
            type="button"
            className={isLit("learn") ? styles.modeOn : styles.mode}
            aria-pressed={isLit("learn")}
            onClick={() => start("learn")}
          >
            Learn
          </button>
          <button
            type="button"
            hidden={mode === "learn"}
            className={guide !== "never" ? styles.guideOn : styles.guide}
            aria-pressed={guide !== "never"}
            aria-label="Finger guide"
            title={guide !== "never" ? "Hide the finger guide" : "Show the finger guide"}
            onClick={toggleGuide}
          >
            Guide
          </button>
        </nav>
        <HeaderMenu screen={screen} onPage={go} />
        <AccountPanel
          onClose={() => {
            if (screen === "practice" && mode !== "learn" && !touchDevice)
              inputRef.current?.focus();
          }}
          onAccount={() => go("account")}
          current={screen === "account"}
        />
      </header>

      <TypingField
        ref={inputRef}
        onKeyDown={onKeyDown}
        inactive={screen !== "practice" || mode === "learn"}
        physical={inputMode === "physical" && touchDevice}
      />
      <p ref={noticeRef} className={styles.notice} role="status" hidden />

      {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking the text only moves focus to the real input */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the input itself handles every key */}
      <section
        className={styles.stage}
        hidden={phase === "done" || mode === "learn" || screen !== "practice"}
        data-caret={typing.caret}
        data-timer={typing.timer}
        data-font={typing.fontSize}
        data-smooth={typing.smoothCaret ? undefined : "off"}
        onClick={() => inputRef.current?.focus()}
      >
        <button
          type="button"
          className={styles.hideKeyboard}
          onClick={(event) => {
            event.stopPropagation();
            inputRef.current?.blur();
          }}
        >
          Hide keyboard
        </button>
        {touchDevice && (
          <div className={styles.mobileControls}>
            {phase === "ready" && (
              <>
                <fieldset className={styles.inputChoice} aria-label="Input method">
                  <button
                    type="button"
                    aria-pressed={inputMode === "physical"}
                    onClick={(event) => {
                      event.stopPropagation();
                      setInputMode("physical");
                    }}
                  >
                    Physical keyboard
                  </button>
                  <button
                    type="button"
                    aria-pressed={inputMode === "preview"}
                    onClick={(event) => {
                      event.stopPropagation();
                      setInputMode("preview");
                    }}
                  >
                    Touch preview
                  </button>
                </fieldset>
                {inputMode === "preview" && (
                  <p className={styles.previewNote}>
                    Touch preview is not saved or used to train your typing model.
                  </p>
                )}
                <button
                  type="button"
                  className={styles.mobileStart}
                  onClick={() => inputRef.current?.focus({ preventScroll: true })}
                >
                  Start typing
                </button>
              </>
            )}
            {phase === "running" && (
              <ConfirmButton
                label="Restart run"
                confirm="Tap again to restart"
                onConfirm={() => start(mode, custom)}
              />
            )}
          </div>
        )}
        {(mode === "flow" || mode === "code") && (
          <div
            className={styles.lengths}
            role="radiogroup"
            aria-label="Run length"
            // Out of the way once the clock is running.
            data-hidden={phase === "running" || undefined}
          >
            {FLOW_LENGTHS.map((seconds) => (
              // biome-ignore lint/a11y/useSemanticElements: a button group reads better here than native radios
              <button
                key={seconds}
                type="button"
                role="radio"
                aria-checked={flowSeconds === seconds}
                className={flowSeconds === seconds ? styles.lengthOn : styles.length}
                onClick={(event) => {
                  event.stopPropagation();
                  setPref("flowSeconds", seconds);
                  if (!touchDevice) inputRef.current?.focus();
                }}
              >
                {seconds}
                <small>s</small>
              </button>
            ))}
          </div>
        )}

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
            ) : plan && "habit" in plan ? (
              <>
                <strong className={styles.whyTitle}>Words your hands find hard</strong>
                <span>
                  Your typing model picked the words you are most likely to slip on.
                  {plan.habit &&
                    ` Most of them have ${plan.habit.label}, where a slip is ${plan.habit.slipTimes.toFixed(1)} times as likely for you.`}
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
            {plan && "arm" in plan && plan.arm && plan.bandit.arms[plan.arm].n >= 3 && (
              <span>
                Picked by what has helped you: after drills on {ARM_LABELS[plan.arm]}, your next
                Flow run lands{" "}
                {armEstimate(plan.bandit.arms[plan.arm]).mean >= 0 ? "above" : "below"} your usual
                pace ({plan.bandit.arms[plan.arm].n} tries).
              </span>
            )}
            {!custom && plan?.review.some((item) => item.reason === "review") && (
              <span>
                Back before it fades:{" "}
                {plan.review
                  .filter((item) => item.reason === "review")
                  .map((item) => item.id)
                  .join(", ")}
                , learned once but not practised for a while.
              </span>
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
          <div className={styles.live} aria-hidden="true">
            <span className={styles.liveItem} data-show={typing.liveWpm || undefined}>
              <span ref={liveWpmRef} className={styles.liveValue}>
                0
              </span>
              <span className={styles.liveLabel}>wpm</span>
            </span>
            <span className={styles.liveItem} data-show={typing.liveAccuracy || undefined}>
              <span ref={liveAccuracyRef} className={styles.liveValue}>
                100%
              </span>
              <span className={styles.liveLabel}>first try</span>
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
        <span className={styles.progress} aria-hidden="true">
          <span ref={progressRef} className={styles.progressFill} />
        </span>
        <div className={styles.viewport}>
          <div className={styles.scroller}>
            <span
              ref={paceRef}
              className={styles.pace}
              hidden={typing.pace === "off"}
              aria-hidden="true"
            />
            <span ref={caretRef} className={styles.caret}>
              <span
                className={phase === "running" ? styles.bar : `${styles.bar} ${styles.blink}`}
              />
            </span>
            <div ref={textRef} className={styles.text} data-practice-text />
          </div>
        </div>
        <GuideDock
          keyboardRef={keyboardRef}
          fingerRef={fingerRef}
          hidden={guide !== "always" || screen !== "practice"}
        />
        <p className={styles.hint}>
          {phase !== "ready"
            ? " "
            : touchDevice && inputMode === "preview"
              ? "The clock starts on your first key."
              : "Just start typing. The clock starts on your first key."}
          {!touchDevice && <span className={styles.focusHint}> Click here to focus.</span>}
        </p>
      </section>

      <Suspense fallback={<p className={styles.loadingPage}>Loading…</p>}>
        {screen === "stats" && <StatsPage onPractice={(words) => start("drill", words)} />}
        {screen === "film" && <FilmPage onFlow={() => start("flow")} />}
        {screen === "settings" && <SettingsPage saved={vault.account !== null} />}
        {screen === "account" &&
          (vault.account ? (
            <AccountPage />
          ) : (
            <section className={styles.accountGuest}>
              <h1>Account</h1>
              <p>Sign in using the account button to keep and sync your progress.</p>
            </section>
          ))}
      </Suspense>

      {screen === "practice" &&
        mode === "learn" &&
        (inputMode === "preview" ? (
          <section className={styles.accountGuest} aria-label="Learn preview">
            <h1>Learn touch typing.</h1>
            <p>
              Learn teaches finger placement on a physical keyboard. Connect one to begin or
              continue your lessons.
            </p>
            <button
              type="button"
              className={styles.mobileStart}
              onClick={() => setInputMode("physical")}
            >
              I have a physical keyboard
            </button>
            <button type="button" className={styles.mobileRestart} onClick={() => go("stats")}>
              View learned keys in Stats
            </button>
          </section>
        ) : (
          <LearnView revision={vault.revision} touch={touchDevice} onExit={() => start("flow")} />
        ))}

      {screen === "practice" && mode !== "learn" && phase === "done" && result && (
        <Results
          summary={result.summary}
          rhythm={result.rhythm}
          detail={result.detail}
          words={result.words}
          lengthMs={result.lengthMs}
          best={result.mode === "flow" ? result.previousBest : null}
          tag={
            isBest
              ? "new best"
              : result.preview
                ? "touch preview"
                : result.mode === "drill"
                  ? "drill done"
                  : result.mode === "code"
                    ? LANGUAGE_NAMES[language]
                    : null
          }
          against={against}
          next={
            result.next
              ? { id: result.next.id, why: evidence(result.next, profileRef.current) }
              : null
          }
          missed={result.missed}
          {...(!result.preview ? { run: result.run } : {})}
          preview={result.preview ?? false}
          saved={result.saved}
          onDrill={() => start("drill")}
          onMissed={() => start("drill", result.missed)}
          onAgain={() => start(result.mode, custom)}
        />
      )}

      {screen === "practice" && inputMode === "physical" && (
        <footer className={styles.footer}>
          <kbd>Esc</kbd> restarts at any time
        </footer>
      )}
    </main>
  );
}
