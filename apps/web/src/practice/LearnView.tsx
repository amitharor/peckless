import {
  applySession,
  BADGES,
  buildPlacement,
  buildScreen,
  DAILY_GOAL_MS,
  dayStreak,
  ERROR_HELP,
  type ErrorKind,
  earnedBadges,
  fingerFor,
  keyName,
  keyProgress,
  lessonScreens,
  lessonTitle,
  levelFor,
  MAX_STARS,
  PATH,
  placeKeys,
  rhythmOf,
  type SessionState,
  starsFor,
  summarizeErrors,
  summarizeSession,
  teachKey,
  UNITS,
  XP_PER_LEVEL,
  xpFor,
} from "@peckless/core";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordRun } from "../account/vault.js";
import { beatInterval, startBeat, stopBeat } from "./beat.js";
import { timedSummary } from "./clock.js";
import { PracticeController } from "./controller.js";
import { Game } from "./Game.js";
import { GuideDock } from "./Keyboard.js";
import styles from "./Learn.module.css";
import { type LearnState, loadLearn, today, updateLearn } from "./learn.js";
import { PlayerBar } from "./PlayerBar.js";
import practice from "./PracticeView.module.css";
import { loadProfile, saveProfile } from "./profile.js";
import { playKey, playMiss, playWin, setSound, soundOn } from "./sound.js";

const BEAT_KEY = "peckless.beat.v1";
const PACE_KEY = "peckless.pace.v1";

type View =
  | { name: "map" }
  | { name: "intro"; lesson: number }
  | { name: "typing"; lesson: number; screen: number; seed: number }
  | { name: "found"; lesson: number; screen: number }
  | { name: "reward"; lesson: number; screen: number; reward: Reward }
  | { name: "placement"; seed: number }
  | { name: "game"; round: number }
  | { name: "done"; lesson: number; outcome: Outcome };

interface Outcome {
  readonly accuracy: number;
  readonly stars: number;
  readonly evenness: number | null;
  readonly miss: { kind: ErrorKind; count: number } | null;
  readonly newBadges: ReadonlyArray<string>;
  /** Placement only: how many lessons were skipped. */
  readonly skipped: number | null;
}

/** What one finished screen earned. */
interface Reward {
  readonly stars: number;
  readonly gained: number;
  readonly wpm: number;
  readonly accuracy: number;
}

const CHEERS = [
  "Rough one. Give it another go.",
  "Good. Slower now is faster later.",
  "Nearly spotless.",
  "Spot on.",
];

/** What a lesson has added up to across its screens. */
interface Tally {
  attempts: number;
  errors: number;
  ms: number;
  bestStreak: number;
  bestEvenness: number | null;
  kinds: Map<ErrorKind, number>;
}

const emptyTally = (): Tally => ({
  attempts: 0,
  errors: 0,
  ms: 0,
  bestStreak: 0,
  bestEvenness: null,
  kinds: new Map(),
});

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

function Stars({ count, big = false }: { count: number; big?: boolean }) {
  return (
    <span
      className={big ? styles.starsBig : styles.stars}
      role="img"
      aria-label={`${count} of 3 stars`}
    >
      {[0, 1, 2].map((index) => (
        <svg
          key={index}
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={index < count ? styles.starOn : styles.star}
        >
          <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9z" />
        </svg>
      ))}
    </span>
  );
}

const shortTitle = (index: number) =>
  PATH[index] === "LR"
    ? "Shift"
    : [...(PATH[index] ?? "")].map((key) => key.toUpperCase()).join(" ");

/** Learn: a course map, guided lessons and a finish screen. */
export function LearnView({ revision }: { revision: number }) {
  const [view, setView] = useState<View>({ name: "map" });
  const [learn, setLearn] = useState<LearnState>(loadLearn);
  const [beat, setBeat] = useState(() => readFlag(BEAT_KEY));
  const tally = useRef<Tally>(emptyTally());
  const keyboardRef = useRef<HTMLDivElement>(null);
  const fingerRef = useRef<HTMLSpanElement>(null);

  // Progress can arrive from the account or another device; take it up
  // whenever the typist is not in the middle of a lesson.
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision is the signal to reload
  useEffect(() => {
    if (view.name === "map") setLearn(loadLearn());
  }, [revision, view.name]);

  const placed = useMemo(() => new Set(learn.placed), [learn.placed]);
  const passed = useCallback(
    (index: number) =>
      learn.stars[String(index)] !== undefined ||
      [...(PATH[index] ?? "")].every((key) => placed.has(key)),
    [learn.stars, placed],
  );
  const unlocked = (index: number) => index === 0 || passed(index - 1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: recomputed when the map is shown again
  const due = useMemo(() => {
    const profile = loadProfile();
    const now = Date.now();
    return PATH.map(
      (pair, index) =>
        learn.stars[String(index)] !== undefined &&
        [...pair].some((key) => keyProgress(profile, key, now, placed).needs !== null),
    );
  }, [learn, placed, view.name]);
  const firstOpen = PATH.findIndex((_, index) => !passed(index));
  const next = firstOpen >= 0 ? firstOpen : due.indexOf(true);
  const totalStars = Object.values(learn.stars).reduce((sum, value) => sum + value, 0);
  const _streak = dayStreak(learn.days, today());

  const begin = (lesson: number) => {
    tally.current = emptyTally();
    setView({ name: "intro", lesson });
  };

  const finishScreen = (state: SessionState) => {
    stopBeat();
    const now = Date.now();
    saveProfile(applySession(loadProfile(), state, now));
    const summary = summarizeSession(state);
    recordRun({
      finishedAt: new Date(now).toISOString(),
      mode: "learn",
      summary: timedSummary(summary),
    });
    const rhythm = rhythmOf(state);
    if (rhythm.medianMs !== null) {
      try {
        window.localStorage.setItem(PACE_KEY, String(rhythm.medianMs));
      } catch {
        // The beat falls back to its default pace.
      }
    }

    if (view.name === "placement") {
      const keys = placeKeys(state);
      setLearn(
        updateLearn(() => ({
          placed: keys,
          checked: true,
        })),
      );
      const skipped = PATH.filter((pair) => [...pair].every((key) => keys.includes(key))).length;
      const accuracy = summary.firstAttemptAccuracy ?? 0;
      setView({
        name: "done",
        lesson: -1,
        outcome: {
          accuracy,
          stars: 0,
          evenness: rhythm.evenness,
          miss: null,
          newBadges: [],
          skipped,
        },
      });
      return;
    }
    if (view.name !== "typing") return;

    const total = tally.current;
    total.attempts += summary.positionsAttempted;
    total.errors += summary.firstAttemptErrors;
    let run = 0;
    for (const attempt of state.attempts) {
      run = attempt.actual === attempt.expected ? run + 1 : 0;
      total.bestStreak = Math.max(total.bestStreak, run);
    }
    if (rhythm.evenness !== null) {
      total.bestEvenness = Math.max(total.bestEvenness ?? 0, rhythm.evenness);
    }
    for (const { kind, count } of summarizeErrors(state)) {
      total.kinds.set(kind, (total.kinds.get(kind) ?? 0) + count);
    }

    // Every screen pays out on its own: experience, and time toward today's goal.
    const kind = lessonScreens(view.lesson)[view.screen]?.kind;
    const accuracyNow = summary.firstAttemptAccuracy ?? 0;
    const stars = kind === "find" ? 3 : starsFor(accuracyNow);
    const gained = xpFor(stars);
    total.ms += summary.elapsedMs;
    setLearn(
      updateLearn(() => ({}), {
        date: today(),
        xp: gained,
        practiceMs: summary.elapsedMs,
        lesson: {
          ms: summary.elapsedMs,
          keys: summary.positionsAttempted,
          errors: summary.firstAttemptErrors,
        },
      }),
    );
    if (kind === "find") {
      if (soundOn()) playKey();
      setView({ name: "found", lesson: view.lesson, screen: view.screen });
      return;
    }
    if (soundOn()) playWin(stars);
    setView({
      name: "reward",
      lesson: view.lesson,
      screen: view.screen,
      reward: { stars, gained, wpm: summary.wpm, accuracy: accuracyNow },
    });
  };

  /** Closes a lesson after its last screen: stars, badges and the finish screen. */
  const completeLesson = (lessonIndex: number) => {
    const total = tally.current;
    const view = { lesson: lessonIndex };
    const accuracy = total.attempts === 0 ? 0 : 1 - total.errors / total.attempts;
    const stars = starsFor(accuracy);
    let newBadges: string[] = [];
    if (stars > 0) {
      setLearn(
        updateLearn((current) => {
          const date = today();
          const id = String(view.lesson);
          const progress = {
            stars: { ...current.stars, [id]: Math.max(current.stars[id] ?? 0, stars) },
            days: [...new Set([...current.days, date])],
          };
          const earned = earnedBadges(progress, {
            bestStreak: total.bestStreak,
            bestEvenness: total.bestEvenness,
            today: date,
          });
          newBadges = earned.filter((badge) => !current.badges.includes(badge));
          const wpm = total.ms > 0 ? total.attempts / 5 / (total.ms / 60_000) : 0;
          return {
            ...progress,
            badges: [...current.badges, ...newBadges],
            results: { ...current.results, [id]: { wpm, accuracy } },
          };
        }),
      );
    }
    const worst = [...total.kinds].sort((a, b) => b[1] - a[1])[0];
    setView({
      name: "done",
      lesson: view.lesson,
      outcome: {
        accuracy,
        stars,
        evenness: total.bestEvenness,
        miss: worst ? { kind: worst[0], count: worst[1] } : null,
        newBadges,
        skipped: null,
      },
    });
  };

  // Enter moves forward on every screen that is not typing.
  const forward = () => {
    if (view.name === "map" && next >= 0) begin(next);
    else if (view.name === "intro")
      setView({ name: "typing", lesson: view.lesson, screen: 0, seed: Date.now() });
    else if (view.name === "found" || view.name === "reward") {
      const after = view.screen + 1;
      if (after < lessonScreens(view.lesson).length) {
        setView({ name: "typing", lesson: view.lesson, screen: after, seed: Date.now() });
      } else completeLesson(view.lesson);
    } else if (view.name === "done") {
      const after = view.lesson + 1;
      if (view.outcome.stars > 0 && after < PATH.length) begin(after);
      else if (view.lesson >= 0 && view.outcome.stars === 0) begin(view.lesson);
      else setView({ name: "map" });
    }
  };
  const forwardRef = useRef(forward);
  forwardRef.current = forward;
  const isTyping = view.name === "typing" || view.name === "placement" || view.name === "game";

  // The arcade game uses every letter from the lessons already passed.
  const learnedKeys =
    PATH.filter((_, index) => passed(index))
      .join("")
      .replace(/[^a-z]/g, "") || "fj";
  const finishGame = (result: { score: number; ms: number }) => {
    setLearn(
      updateLearn((current) => ({ gameBest: Math.max(current.gameBest, result.score) }), {
        date: today(),
        xp: Math.min(600, Math.round(result.score / 2)),
        practiceMs: result.ms,
      }),
    );
  };
  useEffect(() => {
    if (isTyping) return;
    const onKey = (event: KeyboardEvent) => {
      // A focused button inside Learn handles Enter itself; the mode switch
      // in the header must not swallow it.
      const ownButton =
        event.target instanceof HTMLButtonElement && event.target.closest("[data-learn]") !== null;
      if (event.key === "Enter" && !ownButton) {
        event.preventDefault();
        forwardRef.current();
      } else if (event.key === "Escape") setView({ name: "map" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isTyping]);

  const toggleBeat = (on: boolean) => {
    setBeat(on);
    try {
      window.localStorage.setItem(BEAT_KEY, on ? "on" : "off");
    } catch {
      // The setting still holds for this visit.
    }
  };

  // The guide lives outside the screens, so it slides instead of popping:
  // up for a lesson's intro and its typing screens, down everywhere else.
  // The checkpoint starts with it down; the controller raises it on a miss.
  const checkpoint =
    view.name === "typing" && lessonScreens(view.lesson)[view.screen]?.kind === "checkpoint";
  const guideUp = view.name === "intro" || (view.name === "typing" && !checkpoint);
  const dock = (
    <GuideDock
      keyboardRef={keyboardRef}
      fingerRef={fingerRef}
      hidden={!guideUp}
      lit={view.name === "intro" ? (PATH[view.lesson] ?? "") : ""}
    />
  );
  const screen = (() => {
    if (view.name === "typing" || view.name === "placement") {
      const lesson = view.name === "typing" ? view.lesson : -1;
      const screens = lesson >= 0 ? lessonScreens(lesson) : [];
      const screen = view.name === "typing" ? screens[view.screen] : undefined;
      return (
        <TypingScreen
          key={`${view.name}.${lesson}.${view.name === "typing" ? view.screen : 0}.${view.seed}`}
          target={
            view.name === "typing"
              ? buildScreen(view.lesson, view.screen, view.seed)
              : buildPlacement()
          }
          label={
            screen
              ? `Lesson ${lesson + 1} · ${screen.title}`
              : "Placement check · type this once at your normal pace"
          }
          tip={screen?.tip ?? "Keys you hit cleanly and without hunting are skipped."}
          strip={view.name === "typing"}
          find={screen?.kind === "find" ? (screen.focus[0] ?? null) : null}
          step={view.name === "typing" ? view.screen : 0}
          steps={screens.length}
          stopOnError={view.name === "typing"}
          guideOnMiss={screen?.kind === "checkpoint"}
          showGuide={view.name === "typing"}
          keyboardRef={keyboardRef}
          fingerRef={fingerRef}
          beat={beat && view.name === "typing"}
          onFinish={finishScreen}
          onExit={() => {
            stopBeat();
            setView({ name: "map" });
          }}
        />
      );
    }

    if (view.name === "game") {
      return (
        <Game
          key={view.round}
          keys={learnedKeys}
          best={learn.gameBest}
          onDone={finishGame}
          onAgain={() => setView({ name: "game", round: Date.now() })}
          onExit={() => setView({ name: "map" })}
        />
      );
    }

    if (view.name === "found") {
      const key = lessonScreens(view.lesson)[view.screen]?.focus[0] ?? "";
      return (
        <section data-learn className={styles.done}>
          <p className={styles.kicker}>Lesson {view.lesson + 1}</p>
          <h1 className={styles.title}>You found it.</h1>
          <p className={styles.teach}>
            Remember where <span className={styles.keycap}>{keyName(key)}</span> is. You are about
            to use it a lot.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={forward}>
              Continue <kbd>Enter</kbd>
            </button>
          </div>
        </section>
      );
    }

    if (view.name === "reward") {
      const { reward } = view;
      const total = lessonScreens(view.lesson).length;
      const _level = levelFor(learn.xp);
      const _toGo = XP_PER_LEVEL - (learn.xp % XP_PER_LEVEL);
      const dayMs = learn.daily.date === today() ? learn.daily.ms : 0;
      const _dayShare = Math.min(1, dayMs / DAILY_GOAL_MS);
      const _clock = (ms: number) =>
        `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")}`;
      return (
        <section data-learn className={styles.reward} aria-live="polite">
          <h1 className={styles.title}>{CHEERS[reward.stars]}</h1>
          <div className={styles.payout}>
            <Stars count={reward.stars} big />
            <strong className={styles.xp}>+{reward.gained} XP</strong>
          </div>
          <p className={styles.teach}>
            <strong>{Math.round(reward.wpm)} wpm</strong> at{" "}
            <strong>{Math.round(reward.accuracy * 100)}%</strong> accuracy.
            {reward.stars < 3 && " Stars are for accuracy: redo it for all three."}
          </p>
          <PlayerBar learn={learn} />
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={forward}>
              Continue <kbd>Enter</kbd>
            </button>
            <button
              type="button"
              className={styles.quiet}
              onClick={() =>
                setView({
                  name: "typing",
                  lesson: view.lesson,
                  screen: view.screen,
                  seed: Date.now(),
                })
              }
            >
              Redo
            </button>
            <button type="button" className={styles.quiet} onClick={() => setView({ name: "map" })}>
              Back to the course
            </button>
          </div>
          <div className={styles.screens}>
            <span>
              {view.screen + 1} of {total} screens
            </span>
            <div className={styles.track}>
              {Array.from({ length: total }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed positional segments
                <i key={index} className={index <= view.screen ? styles.segOn : styles.seg} />
              ))}
            </div>
          </div>
        </section>
      );
    }

    if (view.name === "intro") {
      const pair = PATH[view.lesson] ?? "";
      return (
        <section data-learn className={styles.intro}>
          <p className={styles.kicker}>
            Lesson {view.lesson + 1} of {PATH.length}
          </p>
          <h1 className={styles.title}>{lessonTitle(view.lesson)}</h1>
          {[...pair].map((key) => (
            <p key={key} className={styles.teach}>
              {teachKey(key)}
            </p>
          ))}
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={forward}>
              Start <kbd>Enter</kbd>
            </button>
            <button type="button" className={styles.quiet} onClick={() => setView({ name: "map" })}>
              Back to the course
            </button>
          </div>
        </section>
      );
    }

    if (view.name === "done") {
      const { outcome } = view;
      const placement = outcome.skipped !== null;
      const passedNow = outcome.stars > 0;
      const pair = PATH[view.lesson] ?? "";
      const profile = loadProfile();
      return (
        <section data-learn className={styles.done} aria-live="polite">
          <p className={styles.kicker}>
            {placement
              ? "Placement check"
              : `Lesson ${view.lesson + 1} · ${lessonTitle(view.lesson)}`}
          </p>
          <h1 className={styles.title}>
            {placement
              ? `${outcome.skipped} of ${PATH.length} lessons skipped`
              : passedNow
                ? "Lesson complete"
                : "Not yet"}
          </h1>
          {!placement && <Stars count={outcome.stars} big />}
          <dl className={styles.figures}>
            <div>
              <dt>first try accuracy</dt>
              <dd>{Math.round(outcome.accuracy * 100)}%</dd>
            </div>
            {outcome.evenness !== null && (
              <div>
                <dt>evenness</dt>
                <dd>{Math.round(outcome.evenness * 100)}%</dd>
              </div>
            )}
          </dl>
          {placement && (
            <p className={styles.teach}>
              The course now starts at the first lesson that needs work. A keyboard can not see
              which finger you used, so if you are fast with the wrong fingers, start from lesson 1
              anyway.
            </p>
          )}
          {!placement && !passedNow && (
            <p className={styles.teach}>
              A lesson needs 88% on the first try. Go slower than feels natural; speed comes later.
            </p>
          )}
          {!placement &&
            [...pair].map((key) => {
              const needs = keyProgress(profile, key, Date.now(), placed).needs;
              return (
                <p key={key} className={styles.line}>
                  <strong>{keyName(key)}</strong> {needs === null ? "is solid." : `needs ${needs}.`}
                </p>
              );
            })}
          {outcome.miss && (
            <p className={styles.line}>
              <strong>Most common miss: {ERROR_HELP[outcome.miss.kind].title}.</strong>{" "}
              {ERROR_HELP[outcome.miss.kind].fix}
            </p>
          )}
          {outcome.newBadges.map((id) => {
            const badge = BADGES.find((item) => item.id === id);
            return badge ? (
              <p key={id} className={styles.earned}>
                New badge: <strong>{badge.title}</strong>
              </p>
            ) : null;
          })}
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={forward}>
              {placement || (passedNow && view.lesson + 1 >= PATH.length)
                ? "See the course"
                : passedNow
                  ? "Next lesson"
                  : "Try again"}{" "}
              <kbd>Enter</kbd>
            </button>
            {!placement && passedNow && (
              <button type="button" className={styles.quiet} onClick={() => begin(view.lesson)}>
                Repeat for more stars
              </button>
            )}
            <button type="button" className={styles.quiet} onClick={() => setView({ name: "map" })}>
              Back to the course
            </button>
          </div>
        </section>
      );
    }

    return (
      <section data-learn className={styles.map}>
        <div className={styles.hero}>
          <div>
            <p className={styles.kicker}>
              {next < 0 ? "Course complete" : passed(next) ? "Due for review" : "Up next"}
            </p>
            <h1 className={styles.title}>
              {next < 0 ? "Every lesson is done" : `Lesson ${next + 1}: ${lessonTitle(next)}`}
            </h1>
            {next >= 0 && (
              <button type="button" className={styles.primary} onClick={() => begin(next)}>
                {Object.keys(learn.stars).length === 0 ? "Start" : "Continue"} <kbd>Enter</kbd>
              </button>
            )}
          </div>
          <ul className={styles.tally}>
            <li>
              <strong>{totalStars}</strong> of {MAX_STARS} stars
            </li>
            <li>
              <strong>{learn.badges.length}</strong> of {BADGES.length} badges
            </li>
          </ul>
        </div>
        <PlayerBar learn={learn} />

        <div className={styles.arcade}>
          <div>
            <h2 className={styles.unitTitle}>Peck Drop</h2>
            <p className={styles.unitBlurb}>
              Keys fall. Catch each one before it lands. It only uses the {learnedKeys.length}{" "}
              letters you have learned, and it keeps speeding up.
              {learn.gameBest > 0 && ` Your best: ${learn.gameBest}.`}
            </p>
          </div>
          <button
            type="button"
            className={styles.primary}
            onClick={() => setView({ name: "game", round: Date.now() })}
          >
            Play
          </button>
        </div>

        {UNITS.map((unit, unitIndex) => (
          <div key={unit.title} className={styles.unit}>
            <h2 className={styles.unitTitle}>
              <span>{unitIndex + 1}</span> {unit.title}
            </h2>
            <p className={styles.unitBlurb}>{unit.blurb}</p>
            <div className={styles.tiles}>
              {unit.lessons.map((index) => {
                const open = unlocked(index);
                const stars = learn.stars[String(index)];
                const skipped = stars === undefined && passed(index);
                return (
                  <button
                    key={index}
                    type="button"
                    className={
                      index === next ? styles.tileNext : open ? styles.tile : styles.tileLocked
                    }
                    disabled={!open}
                    onClick={() => begin(index)}
                  >
                    <span className={styles.tileNumber}>{index + 1}</span>
                    <span className={styles.tileKeys}>{shortTitle(index)}</span>
                    {stars !== undefined ? (
                      <>
                        <Stars count={stars} />
                        {learn.results[String(index)] && (
                          <span className={styles.tileNote}>
                            {Math.round(learn.results[String(index)]?.wpm ?? 0)} wpm ·{" "}
                            {Math.round((learn.results[String(index)]?.accuracy ?? 0) * 100)}%
                          </span>
                        )}
                      </>
                    ) : (
                      <span className={styles.tileNote}>
                        {skipped ? "skipped" : open ? "new" : "locked"}
                      </span>
                    )}
                    {due[index] && <span className={styles.tileDue}>review</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <div className={styles.unit}>
          <h2 className={styles.unitTitle}>Badges</h2>
          <ul className={styles.badges}>
            {BADGES.map((badge) => (
              <li
                key={badge.id}
                className={learn.badges.includes(badge.id) ? styles.badgeOn : styles.badge}
              >
                <strong>{badge.title}</strong>
                <span>{badge.how}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.unit}>
          <h2 className={styles.unitTitle}>Options</h2>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.quiet}
              onClick={() => setView({ name: "placement", seed: Date.now() })}
            >
              {learn.checked
                ? "Retake the placement check"
                : "Already type? Take the placement check"}
            </button>
          </div>
          <label className={styles.option}>
            <input
              type="checkbox"
              checked={beat}
              onChange={(event) => toggleBeat(event.target.checked)}
            />
            <span>
              Metronome
              <small>
                Plays a soft tick for each key during lessons, a little slower than your own pace,
                to train an even rhythm. Off by default.
              </small>
            </span>
          </label>
        </div>
      </section>
    );
  })();
  return (
    <>
      {screen}
      {dock}
    </>
  );
}

interface TypingProps {
  readonly target: string;
  readonly label: string;
  readonly tip: string;
  readonly step: number;
  readonly steps: number;
  readonly stopOnError: boolean;
  readonly guideOnMiss: boolean;
  readonly showGuide: boolean;
  /** Show the text as a sliding row of tiles. */
  readonly strip: boolean;
  /** The key a "find it" screen asks for, or null on other screens. */
  readonly find: string | null;
  readonly keyboardRef: RefObject<HTMLDivElement | null>;
  readonly fingerRef: RefObject<HTMLSpanElement | null>;
  readonly beat: boolean;
  readonly onFinish: (state: SessionState) => void;
  readonly onExit: () => void;
}

/** One quiet screen: a line to type and, in lessons, the keyboard with hands. */
function TypingScreen(props: TypingProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const { keyboardRef, fingerRef } = props;
  const [sound, setSoundState] = useState(soundOn);
  const propsRef = useRef(props);
  propsRef.current = props;

  // biome-ignore lint/correctness/useExhaustiveDependencies: one controller per mounted screen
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
        notice: noticeRef.current,
        keyboard: propsRef.current.showGuide ? keyboardRef.current : null,
        finger: propsRef.current.showGuide ? fingerRef.current : null,
      },
      {
        target: props.target,
        durationMs: null,
        stopOnError: props.stopOnError,
        guideOnMiss: props.guideOnMiss,
        classes: {
          correct: practice.correct ?? "",
          incorrect: practice.incorrect ?? "",
          fixed: practice.fixed ?? "",
          nextKey: practice.nextKey ?? "",
          miss: practice.miss ?? "",
          current: styles.tileNow ?? "",
          missed: practice.missed ?? "",
          extra: practice.extra ?? "",
        },
        onStart: () => {
          document.documentElement.dataset.typing = "true";
          if (propsRef.current.beat) {
            let pace: number | null = null;
            try {
              pace = Number(window.localStorage.getItem(PACE_KEY)) || null;
            } catch {
              // Default pace.
            }
            startBeat(beatInterval(pace));
          }
        },
        strip: props.strip,
        onKey: (clean) => {
          if (!soundOn()) return;
          if (clean) playKey();
          else playMiss();
        },
        onFinish: (state) => propsRef.current.onFinish(state),
      },
    );
    controller.focus();
    return () => {
      delete document.documentElement.dataset.typing;
      stopBeat();
      controller.destroy();
    };
  }, []);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking only returns focus to the real input
    // biome-ignore lint/a11y/useKeyWithClickEvents: the input itself handles every key
    <section className={styles.typing} onClick={() => inputRef.current?.focus()}>
      <input
        ref={inputRef}
        className={practice.input}
        type="text"
        aria-label="Typing input"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-gramm="false"
        data-1p-ignore="true"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            props.onExit();
          }
        }}
      />
      <div className={styles.quietHead}>
        <span>{props.label}</span>
        <button
          type="button"
          className={styles.mute}
          onClick={(event) => {
            event.stopPropagation();
            setSound(!sound);
            setSoundState(!sound);
            inputRef.current?.focus();
          }}
        >
          Sound {sound ? "on" : "off"}
        </button>
        {props.steps > 0 && (
          <span
            className={styles.dots}
            role="img"
            aria-label={`Screen ${props.step + 1} of ${props.steps}`}
          >
            {Array.from({ length: props.steps }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed length list of identical dots
              <i key={index} className={index <= props.step ? styles.dotOn : styles.dot} />
            ))}
          </span>
        )}
      </div>
      <span ref={timerRef} hidden />
      <p ref={noticeRef} className={practice.notice} role="status" hidden />
      {props.find && (
        <div className={styles.findCard}>
          <span>Use your {fingerFor(props.find)} to</span>
          <strong>
            Type the <span className={styles.keycap}>{keyName(props.find)}</span> key
          </strong>
        </div>
      )}
      <div
        className={
          props.find
            ? styles.offstage
            : props.strip
              ? `${practice.viewport} ${styles.strip}`
              : `${practice.viewport} ${styles.lines}`
        }
      >
        <div className={practice.scroller}>
          <span ref={caretRef} className={practice.caret}>
            <span className={practice.bar} />
          </span>
          <div ref={textRef} className={practice.text} data-practice-text />
        </div>
      </div>
      <p className={styles.tip}>{props.tip}</p>
      <p className={styles.esc}>
        <kbd>Esc</kbd> back to the course
      </p>
    </section>
  );
}
