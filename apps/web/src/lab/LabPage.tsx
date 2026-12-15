import {
  applySession,
  emptyModel,
  emptyProfile,
  factors,
  hardestWords,
  MODEL_READY,
  MODEL_READY_WITH_PRIOR,
  makeTypist,
  modelQuality,
  plantedEffects,
  type SessionState,
  type SkillProfile,
  type TypistModel,
  trainModel,
  typeRun,
} from "@peckless/core";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { loadModel } from "../practice/model.js";
import results from "../practice/Results.module.css";
import page from "../settings/Settings.module.css";
import { KeySpeeds, keySpeeds } from "../stats/KeySpeeds.js";
import { reducedMotion } from "../stats/motion.js";
import { Empty, HabitBars, type HabitMark, notableHabits, Toward } from "../stats/pieces.js";
import stats from "../stats/Stats.module.css";
import styles from "./Lab.module.css";

/**
 * The Lab: how Peckless learns, told in one minute on a typist we made up,
 * so anyone can follow it without typing a key. Their habits were planted,
 * which is the point: the page can check the model's answer against the
 * truth. The typist and the model are the same code the app and the
 * experiment use, and nothing here is saved.
 */

/** A made up typist the model reads well, so the story starts clear; any can be picked. */
const FIRST_TYPIST = 30;
const RUNS = 20;
const DAY = 86_400_000;

const HANDS = {
  touch: "touch types",
  "no-pinky": "uses ring fingers for the outer keys",
  "two-finger": "types with two fingers a hand",
} as const;

const notable = (value: number) => Math.abs(Math.log(value)) > Math.log(1.1);

interface Demo {
  readonly runs: ReadonlyArray<SessionState>;
  readonly model: TypistModel;
  readonly profile: SkillProfile;
  readonly wpm: number;
  readonly hands: keyof typeof HANDS;
  readonly planted: ReturnType<typeof plantedEffects>;
}

/** Twenty 30 second runs by one simulated typist, and what they teach. */
function useDemo(id: number): Demo {
  return useMemo(() => {
    const typist = makeTypist(id);
    const start = Date.now() - RUNS * DAY;
    let model = emptyModel();
    let profile = emptyProfile();
    const runs: SessionState[] = [];
    for (let run = 1; run <= RUNS; run++) {
      const session = typeRun(typist, run);
      runs.push(session);
      model = trainModel(model, session);
      profile = applySession(profile, session, start + run * DAY);
    }
    return {
      runs,
      model,
      profile,
      wpm: typist.wpm,
      hands: typist.hands,
      planted: plantedEffects(typist),
    };
  }, [id]);
}

export function LabPage({
  onPractice,
  onFlow,
}: {
  onPractice: (words: ReadonlyArray<string>) => void;
  onFlow: () => void;
}) {
  const [id, setId] = useState(FIRST_TYPIST);
  const demo = useDemo(id);
  return (
    <div className={styles.page}>
      <header className={styles.intro}>
        <h1 className={page.title}>Lab</h1>
        <p className={page.subtitle}>
          How Peckless learns the way you type, shown on a typist we made up. It takes a minute, and
          you don't need to type anything.
        </p>
      </header>
      <Replay key={id} run={demo.runs[RUNS - 1]} wpm={demo.wpm} hands={demo.hands} />
      <Keys demo={demo} />
      <Habits demo={demo} onAnother={() => setId((now) => (now + 7) % 40)} />
      <Drill model={demo.model} onPractice={onPractice} />
      <Yours onPractice={onPractice} onFlow={onFlow} />
      <p className={styles.more}>
        The full method, every choice behind it and an experiment on 40 made up typists are in{" "}
        <a href="https://github.com/amitharor/peckless/blob/main/docs/ml.md">
          the model's write up
        </a>
        .
      </p>
    </div>
  );
}

function Step({
  number,
  id,
  title,
  statement,
  children,
}: {
  number: number;
  id: string;
  title: string;
  statement: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={styles.step} id={id} aria-labelledby={`${id}-title`}>
      <span className={styles.number} aria-hidden="true">
        {number}
      </span>
      <div className={styles.stepBody}>
        <h2 id={`${id}-title`} className={styles.stepTitle}>
          {title}
        </h2>
        <p className={styles.statement}>{statement}</p>
        {children}
      </div>
    </section>
  );
}

/** Characters on screen at once: about three lines. */
const SHOWN = 120;

/**
 * The typist's last run, replayed at its real speed from its own
 * timestamps. Slips and the slowest tenth of keys are marked as they land.
 */
function Replay({
  run,
  wpm,
  hands,
}: {
  run: SessionState | undefined;
  wpm: number;
  hands: keyof typeof HANDS;
}) {
  const attempts = useMemo(
    () => (run?.attempts ?? []).filter((attempt) => attempt.position < SHOWN),
    [run],
  );
  const slow = useMemo(() => {
    // Letters only: a pause before a space is a pause between words.
    const gaps = attempts
      .map((attempt, index) => ({
        index,
        letter: attempt.expected !== " ",
        gap: index > 0 ? attempt.atMs - (attempts[index - 1]?.atMs ?? 0) : 0,
      }))
      .filter((item) => item.letter);
    const sorted = [...gaps].sort((a, b) => b.gap - a.gap);
    return new Set(sorted.slice(0, Math.ceil(gaps.length / 10)).map((item) => item.index));
  }, [attempts]);
  const [typed, setTyped] = useState(() => (reducedMotion() ? attempts.length : 0));

  useEffect(() => {
    if (reducedMotion()) {
      setTyped(attempts.length);
      return;
    }
    let frame = 0;
    let begun = performance.now();
    const last = attempts.at(-1)?.atMs ?? 0;
    const first = attempts[0]?.atMs ?? 0;
    const tick = (now: number) => {
      const elapsed = now - begun + first;
      let count = 0;
      while (count < attempts.length && (attempts[count]?.atMs ?? 0) <= elapsed) count += 1;
      setTyped(count);
      // A short rest on the finished lines, then the run plays again.
      if (elapsed > last + 3000) begun = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [attempts]);

  const text = (run?.target ?? "").slice(0, SHOWN);
  const slips = attempts.slice(0, typed).filter((attempt) => attempt.actual !== attempt.expected);

  return (
    <section className={styles.replay} aria-labelledby="replay-title">
      <div className={styles.replayHead}>
        <span id="replay-title">
          About <b>{Math.round(wpm)} wpm</b>, {HANDS[hands]}, with habits we planted
        </span>
        <span className={styles.slipCount}>
          {slips.length} {slips.length === 1 ? "slip" : "slips"}
        </span>
      </div>
      <div className={styles.replayText} aria-hidden="true">
        {[...text].map((char, index) => {
          const attempt = attempts[index];
          const kind =
            index >= typed || attempt === undefined
              ? "pending"
              : attempt.actual !== attempt.expected
                ? "slip"
                : slow.has(index)
                  ? "slow"
                  : "typed";
          return (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: each character's place is its identity
              key={index}
              data-kind={kind}
              data-caret={index === typed || undefined}
            >
              {char}
            </span>
          );
        })}
      </div>
      <p className={styles.legend}>
        <span>
          <i className={styles.legendSlip} aria-hidden="true">
            a
          </i>
          a slip, fixed straight after
        </span>
        <span>
          <i className={styles.legendSlow} aria-hidden="true">
            a
          </i>
          one of the slowest keys
        </span>
      </p>
    </section>
  );
}

function Keys({ demo }: { demo: Demo }) {
  const target = Math.round(demo.wpm);
  const slowest = [...keySpeeds(demo.profile, target, Date.now()).values()]
    .sort((a, b) => a.wpm - b.wpm)
    .slice(0, 3);
  return (
    <Step
      number={1}
      id="keys"
      title="Every key is timed"
      statement={
        <>
          After {RUNS} runs like the one above, every letter has a speed. This typist's slowest are{" "}
          {slowest.map((key, index) => (
            <span key={key.key}>
              {index > 0 && (index === slowest.length - 1 ? " and " : ", ")}
              <kbd className={styles.key}>{key.key}</kbd>
            </span>
          ))}
          .
        </>
      }
    >
      <figure className={stats.surface}>
        <KeySpeeds profile={demo.profile} targetWpm={target} />
        <figcaption className={stats.caption}>
          Words per minute on each letter. A full key is as fast as this typist's usual speed.
        </figcaption>
      </figure>
    </Step>
  );
}

function Habits({ demo, onAnother }: { demo: Demo; onAnother: () => void }) {
  const quality = modelQuality(demo.model);
  // Only the sides the model speaks for are compared: a quiet side has found
  // nothing yet, which is not the same as missing a habit.
  const shows = (habit: { slipTimes: number; timeFactor: number }) =>
    (quality.slipsTrusted && notable(habit.slipTimes)) ||
    (quality.timingTrusted && notable(habit.timeFactor));
  const planted = new Set(demo.planted.filter(shows).map((habit) => habit.id));
  const learned = factors(demo.model);
  const found = new Set(learned.filter(shows).map((habit) => habit.id));
  const hits = [...planted].filter((habit) => found.has(habit)).length;
  const wrong = [...found].filter((habit) => !planted.has(habit)).length;
  // Pairs like ed are planted through the typist's own finger movements,
  // which the model only sees through key positions, so they get no tick.
  const marks: Record<string, HabitMark> = {};
  for (const habit of demo.planted) if (habit.id !== "sameFinger") marks[habit.id] = habit;
  const top = notableHabits(learned.filter(shows)).slice(0, 4);

  return (
    <Step
      number={2}
      id="habits"
      title="It finds the habits behind them"
      statement={
        quality.ready ? (
          <>
            A letter is rarely slow everywhere, only in certain moves, so the model weighs 15 kinds
            of move at once. We planted <b>{planted.size}</b> habits in this typist, and it found{" "}
            <b>{hits}</b>
            {wrong > 0 && (
              <>
                {" "}
                and wrongly flagged <b>{wrong}</b>
              </>
            )}
            .
          </>
        ) : (
          <>
            {RUNS} runs aren't enough for the model to do better than a plain average for this
            typist, so it says nothing rather than guess.
          </>
        )
      }
    >
      {quality.ready && (
        <figure className={stats.surface}>
          <figcaption className={styles.swatches}>
            {quality.slipsTrusted && (
              <span>
                <i className={stats.swatchSlip} aria-hidden="true" /> more slips
              </span>
            )}
            {quality.timingTrusted && (
              <span>
                <i className={stats.swatchTime} aria-hidden="true" /> slower
              </span>
            )}
            <span>
              <i className={styles.swatchTick} aria-hidden="true" /> what we planted
            </span>
          </figcaption>
          <HabitBars
            habits={top}
            slips={quality.slipsTrusted}
            timing={quality.timingTrusted}
            marks={marks}
            markName="planted"
          />
          <p className={stats.caption}>
            2× means twice as likely, or twice as long, as the same key without that habit. Pairs
            like ed have no tick: we planted them through the typist's finger movements, which the
            model can't see.
          </p>
        </figure>
      )}
      <button type="button" className={`${results.quiet} ${styles.another}`} onClick={onAnother}>
        Try another typist
      </button>
    </Step>
  );
}

const DRILL_WORDS = 10;

function Drill({
  model,
  onPractice,
}: {
  model: TypistModel;
  onPractice: (words: ReadonlyArray<string>) => void;
}) {
  const quality = modelQuality(model);
  const words = quality.slipsTrusted ? hardestWords(model, DRILL_WORDS, 7) : [];
  return (
    <Step
      number={3}
      id="drill"
      title="It picks the next drill"
      statement={
        words.length ? (
          <>Practice goes where the habits are: the words this typist is most likely to slip on.</>
        ) : (
          <>
            With no clear slip habits, Drill practises this typist's weakest keys instead of
            guessing at words.
          </>
        )
      }
    >
      {words.length > 0 && (
        <div className={styles.drill}>
          <ul className={styles.words} aria-label="Words picked for this typist">
            {[...new Set(words)].map((word) => (
              <li key={word}>{word}</li>
            ))}
          </ul>
          <button type="button" className={results.primary} onClick={() => onPractice(words)}>
            Type this drill yourself
          </button>
        </div>
      )}
    </Step>
  );
}

function Yours({
  onPractice,
  onFlow,
}: {
  onPractice: (words: ReadonlyArray<string>) => void;
  onFlow: () => void;
}) {
  const model = loadModel();
  const quality = modelQuality(model);
  const needed = model.anchor ? MODEL_READY_WITH_PRIOR : MODEL_READY;
  const top = notableHabits(factors(model)).slice(0, 3);
  return (
    <Step
      number={4}
      id="you"
      title="Then it does the same for you"
      statement={
        quality.ready ? (
          <>The same model has been learning from your own runs. This is what it found.</>
        ) : (
          <>
            Your model has learned from <b>{quality.keystrokes.toLocaleString()}</b> of the{" "}
            <b>{needed.toLocaleString()}</b> keys it needs before it says anything. Type a few Flow
            runs and your own habits show up here and on Stats.
          </>
        )
      }
    >
      {quality.ready ? (
        <figure className={stats.surface}>
          {top.length ? (
            <HabitBars habits={top} slips={quality.slipsTrusted} timing={quality.timingTrusted} />
          ) : (
            <p className={stats.caption}>No habit changes your slips or speed by more than 10%.</p>
          )}
          {quality.slipsTrusted && (
            <button
              type="button"
              className={results.primary}
              onClick={() => onPractice(hardestWords(model, DRILL_WORDS, Date.now()))}
            >
              Drill your words
            </button>
          )}
        </figure>
      ) : (
        <Empty>
          <Toward done={quality.keystrokes / needed} />
          <button type="button" className={results.primary} onClick={onFlow}>
            Start a Flow run
          </button>
        </Empty>
      )}
    </Step>
  );
}
