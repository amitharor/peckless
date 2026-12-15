import {
  ARM_LABELS,
  COMMON_WORDS,
  DRILL_ARMS,
  type DrillArm,
  emptyModel,
  factors,
  generateWords,
  hardestWords,
  keyPredictions,
  MODEL_READY,
  MODEL_READY_WITH_PRIOR,
  makeTypist,
  modelQuality,
  plantedEffects,
  type SessionSummary,
  simulateDrills,
  summarizeSession,
  type TypistModel,
  trainModel,
  typeRun,
  wordDifficulty,
} from "@peckless/core";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Page, Section } from "../page/Page.js";
import { Segmented } from "../page/Segmented.js";
import { PracticeController } from "../practice/controller.js";
import { cachedPrior, loadModel } from "../practice/model.js";
import practice from "../practice/PracticeView.module.css";
import results from "../practice/Results.module.css";
import { playKey, playMiss, playThock } from "../practice/sound.js";
import { TypingField } from "../practice/TypingField.js";
import { usePrefs } from "../settings/prefs.js";
import page from "../settings/Settings.module.css";
import { Columns } from "../stats/charts.js";
import {
  Empty,
  HabitBars,
  type HabitMark,
  Needs,
  notableHabits,
  Strip,
  Toward,
} from "../stats/pieces.js";
import stats from "../stats/Stats.module.css";
import styles from "./Lab.module.css";

/**
 * The Lab: the typing model and the drill picker, out in the open. Every
 * model here lives in memory and is gone when you leave; nothing is saved
 * to your progress, your records or your account. The simulated typists
 * are the same ones the experiment uses (docs/experiment.md).
 */

const SECTIONS = [
  { id: "train", title: "Train a model" },
  { id: "word", title: "Inside a word" },
  { id: "planted", title: "Planted habits" },
  { id: "drills", title: "Picking drills" },
] as const;

const at = (id: (typeof SECTIONS)[number]["id"]) => SECTIONS.findIndex((s) => s.id === id);
const signed = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value * 100).toFixed(0)}%`;
const ROUND_WORDS = 20;
const SIM_RUNS = 20;
const DRILL_ROUNDS = 150;
const ARM_NAMES: Record<DrillArm, string> = {
  weak: "Weak key",
  model: "Model",
  broad: "Mix",
};

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How many keys a model needs before it says anything, as in the app. */
const needed = (model: TypistModel) => (model.anchor ? MODEL_READY_WITH_PRIOR : MODEL_READY);

/** The model's two scores against the typist's own averages, as strip cells. */
function liftCells(model: TypistModel) {
  const quality = modelQuality(model);
  return [
    {
      label: "keys learned",
      value: quality.keystrokes.toLocaleString(),
      note:
        quality.keystrokes >= needed(model)
          ? `past the ${needed(model).toLocaleString()} it needs`
          : `of ${needed(model).toLocaleString()} before it speaks`,
    },
    {
      label: "slips",
      value: quality.slipsTrusted ? signed(quality.slipLift) : "quiet",
      note: quality.slipsTrusted ? "better than the averages" : "not better than the averages yet",
    },
    {
      label: "timing",
      value: quality.timingTrusted ? signed(quality.timeLift) : "quiet",
      note: quality.timingTrusted ? "better than the averages" : "not better than the averages yet",
    },
  ];
}

export function LabPage({ onPractice }: { onPractice: (words: ReadonlyArray<string>) => void }) {
  // The model you train in section 1 is also one of the two you can look
  // inside in section 2.
  const [model, setModel] = useState<TypistModel>(() => emptyModel());
  return (
    <Page
      title="Lab"
      subtitle="Watch Peckless learn. Every model here lives on this page and is gone when you leave: nothing touches your progress, records or account."
      sections={SECTIONS}
    >
      <Train model={model} setModel={setModel} onPractice={onPractice} />
      <Word labModel={model} />
      <Planted />
      <Drills />
    </Page>
  );
}

type Start = "empty" | "prior" | "yours";

interface Round {
  readonly summary: SessionSummary;
  /** The habits as they stood before this round, to show what it moved. */
  readonly before: ReadonlyArray<ReturnType<typeof factors>[number]>;
}

function startModel(start: Start): TypistModel {
  if (start === "yours") return loadModel();
  if (start === "prior") return emptyModel(cachedPrior());
  return emptyModel();
}

function Train({
  model,
  setModel,
  onPractice,
}: {
  model: TypistModel;
  setModel: (model: TypistModel) => void;
  onPractice: (words: ReadonlyArray<string>) => void;
}) {
  const typing = usePrefs();
  const [start, setStart] = useState<Start>("empty");
  const [rounds, setRounds] = useState<ReadonlyArray<Round>>([]);
  const [seed, setSeed] = useState(() => Date.now());
  const [running, setRunning] = useState(false);
  const hasPrior = cachedPrior() !== null;
  const hasOwn = loadModel().score.keys > 0;

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLOutputElement>(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const typingRef = useRef(typing);
  typingRef.current = typing;

  const target = useMemo(() => generateWords(ROUND_WORDS, seed, COMMON_WORDS), [seed]);

  const choose = (next: Start) => {
    setStart(next);
    setModel(startModel(next));
    setRounds([]);
    setSeed(Date.now());
  };

  useEffect(() => {
    const input = inputRef.current;
    const text = textRef.current;
    const caret = caretRef.current;
    const timer = timerRef.current;
    if (!input || !text || !caret || !timer) return;
    const controller = new PracticeController(
      { input, text, caret, timer, keyboard: null, finger: null },
      {
        target,
        durationMs: null,
        stopOnError: typingRef.current.stopOnError,
        backspace: typingRef.current.backspace,
        smoothCaret: typingRef.current.smoothCaret,
        onKey: (clean) => {
          const { keySound, errorSound } = typingRef.current;
          if (!clean && errorSound) playMiss();
          else if (keySound === "click") playKey();
          else if (keySound === "thock") playThock();
        },
        classes: {
          correct: practice.correct ?? "",
          incorrect: practice.incorrect ?? "",
          fixed: practice.fixed ?? "",
          nextKey: practice.nextKey ?? "",
          miss: practice.miss ?? "",
          missed: practice.missed ?? "",
          extra: practice.extra ?? "",
        },
        onStart: () => {
          setRunning(true);
          document.documentElement.dataset.typing = "true";
        },
        onFinish: (state) => {
          delete document.documentElement.dataset.typing;
          const before = modelRef.current;
          // Trained here only: never saved, never synced.
          const after = trainModel(before, state);
          setRounds((done) => [
            ...done,
            { summary: summarizeSession(state), before: factors(before) },
          ]);
          setModel(after);
          setRunning(false);
          setSeed(Date.now());
        },
      },
    );
    return () => {
      controller.destroy();
      delete document.documentElement.dataset.typing;
    };
  }, [target, setModel]);

  const quality = modelQuality(model);
  const last = rounds.at(-1);
  const found = notableHabits(factors(model)).slice(0, 6);
  const marks: Record<string, HabitMark> = {};
  for (const habit of last?.before ?? []) marks[habit.id] = habit;

  let statement: ReactNode = null;
  if (last) {
    statement = quality.ready ? (
      <>
        After <b>{rounds.length}</b> {rounds.length === 1 ? "round" : "rounds"} it predicts your
        keys better than your own averages, so it's ready to say what it found.
      </>
    ) : (
      <>
        <b>{quality.keystrokes.toLocaleString()}</b> keys learned. It stays quiet until it beats
        your averages on keys it hasn't seen, which takes about{" "}
        <b>{needed(model).toLocaleString()}</b>.
      </>
    );
  }

  return (
    <Section
      index={at("train")}
      id="train"
      wide
      title="Train a model"
      lead={
        <>
          {statement && <p className={page.statement}>{statement}</p>}
          <p className={page.lead}>
            Type a round of {ROUND_WORDS} words and a model learns from every key, the same way
            yours does after a run. Start it from nothing, from the average of other typists, or
            from a copy of yours to see what one more round changes.
          </p>
        </>
      }
      control={
        <Segmented
          label="Start the model from"
          options={[
            ["empty", "Nothing"],
            ["prior", "Other typists"],
            ["yours", "Yours"],
          ]}
          value={start}
          disabled={[
            ...(hasPrior ? [] : (["prior"] as const)),
            ...(hasOwn ? [] : (["yours"] as const)),
          ]}
          onChange={choose}
        />
      }
      preview={
        <div className={stats.stack}>
          <TypingField
            ref={inputRef}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setSeed(Date.now());
              }
            }}
          />
          {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking the text only moves focus to the real input */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: the input itself handles every key */}
          <div
            className={`${practice.stage} ${styles.stage}`}
            data-caret={typing.caret}
            data-font="s"
            data-smooth={typing.smoothCaret ? undefined : "off"}
            data-lab-stage
            onClick={() => inputRef.current?.focus()}
          >
            <div className={practice.meter}>
              <output
                ref={timerRef}
                className={`${practice.timer} ${styles.timer}`}
                aria-label="Seconds"
              />
              <span className={practice.meterLabel}>seconds</span>
            </div>
            <div className={practice.viewport}>
              <div className={practice.scroller}>
                <span ref={caretRef} className={practice.caret}>
                  <span className={running ? practice.bar : `${practice.bar} ${practice.blink}`} />
                </span>
                <div ref={textRef} className={practice.text} data-lab-text />
              </div>
            </div>
            <p className={practice.hint}>
              {running ? " " : "Click here and start typing. Esc gives new words."}
            </p>
          </div>

          {last ? (
            <>
              <Strip
                cells={[
                  {
                    label: "this round",
                    value: `${Math.round(last.summary.wpm)} wpm`,
                    note:
                      last.summary.firstAttemptAccuracy === null
                        ? "no keys"
                        : `${Math.round(last.summary.firstAttemptAccuracy * 100)}% first try`,
                  },
                  ...liftCells(model),
                ]}
              />
              {quality.ready ? (
                <figure className={stats.surface}>
                  <figcaption className={page.previewLabel}>
                    <span>what it found, with each tick where it stood before this round</span>
                  </figcaption>
                  {found.length ? (
                    <HabitBars
                      habits={found}
                      slips={quality.slipsTrusted}
                      timing={quality.timingTrusted}
                      marks={marks}
                      markName="was"
                    />
                  ) : (
                    <p className={stats.caption}>
                      No habit changes slips or speed by more than 10%.
                    </p>
                  )}
                  {quality.slipsTrusted && (
                    <button
                      type="button"
                      className={results.quiet}
                      onClick={() => onPractice(hardestWords(model, 12, seed))}
                    >
                      Drill the words it picked
                    </button>
                  )}
                  <p className={stats.caption}>
                    The drill is real practice and counts like any other.
                  </p>
                </figure>
              ) : (
                <Empty>
                  <Toward done={quality.keystrokes / needed(model)} />
                  {Math.round(Math.min(1, quality.keystrokes / needed(model)) * 100)}% of the way to
                  saying anything
                </Empty>
              )}
            </>
          ) : (
            <Empty>Your rounds show up here, with what the model learned from each one.</Empty>
          )}
        </div>
      }
    />
  );
}

const MAX_WORD = 16;

function Word({ labModel }: { labModel: TypistModel }) {
  const [which, setWhich] = useState<"lab" | "yours">("lab");
  const [text, setText] = useState("between");
  const own = loadModel();
  const model = which === "lab" ? labModel : own;
  const quality = modelQuality(model);
  const word = text
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .slice(0, MAX_WORD);
  const keys = word ? keyPredictions(model, word) : [];
  const whole = word ? wordDifficulty(model, word) : null;
  const riskiest = [...keys].sort((a, b) => b.slipChance - a.slipChance)[0];
  const riskiestAt = riskiest ? keys.indexOf(riskiest) : -1;
  const maxSlip = Math.max(0.0001, ...keys.map((key) => key.slipChance));
  const maxMs = Math.max(1, ...keys.map((key) => key.ms ?? 0));
  const name = which === "lab" ? "the model from section 1" : "your model";

  let statement: ReactNode = null;
  if (whole && riskiest && quality.ready) {
    statement = (
      <>
        {quality.slipsTrusted && (
          <>
            The riskiest key in <b>{word}</b> is <b>{riskiest.char}</b>
            {riskiestAt > 0 && (
              <>
                {" "}
                after <b>{keys[riskiestAt - 1]?.char}</b>
              </>
            )}
            , at <b>{(riskiest.slipChance * 100).toFixed(1)}%</b>.{" "}
          </>
        )}
        {quality.timingTrusted && (
          <>
            Typing it takes about <b>{Math.round(whole.ms)} ms</b> after the first letter.
          </>
        )}
      </>
    );
  }

  return (
    <Section
      index={at("word")}
      id="word"
      wide
      title="Inside a word"
      lead={
        <>
          {statement && <p className={page.statement}>{statement}</p>}
          <p className={page.lead}>
            Type any word to see what a model expects for each key: the chance of a slip, and the
            typical time since the key before. It's how Drill finds the words you find hard.
          </p>
        </>
      }
      control={
        <div className={styles.controls}>
          <Segmented
            label="Which model"
            options={[
              ["lab", "The one you trained"],
              ["yours", "Yours"],
            ]}
            value={which}
            onChange={setWhich}
          />
          <label className={page.search}>
            <span className={styles.visuallyHidden}>A word</span>
            <input
              value={text}
              maxLength={MAX_WORD}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              data-1p-ignore="true"
              data-lpignore="true"
              data-bwignore="true"
              data-form-type="other"
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        </div>
      }
      preview={
        !word ? (
          <Empty>Letters only, up to {MAX_WORD}.</Empty>
        ) : !quality.ready ? (
          <Empty>
            <Needs>
              {cap(name)} has learned from {quality.keystrokes.toLocaleString()} of the{" "}
              {needed(model).toLocaleString()} keys it needs before it predicts anything.
            </Needs>
          </Empty>
        ) : (
          <div className={stats.stack}>
            {quality.slipsTrusted && (
              <figure className={stats.surface}>
                <figcaption className={page.previewLabel}>
                  <span>chance of a slip on each key</span>
                  <b>{((whole?.slipChance ?? 0) * 100).toFixed(1)}% for the word</b>
                </figcaption>
                <Columns
                  key={`slip-${word}-${which}`}
                  label={`Chance of a slip on each key of ${word}`}
                  columns={keys.map((key, index) => ({
                    key: `${index}`,
                    name: <span className={styles.letter}>{key.char}</span>,
                    share: key.slipChance / maxSlip,
                    value: `${(key.slipChance * 100).toFixed(1)}%`,
                    marked: index === riskiestAt,
                  }))}
                />
              </figure>
            )}
            {quality.timingTrusted && (
              <figure className={stats.surface}>
                <figcaption className={page.previewLabel}>
                  <span>typical time since the key before</span>
                  <b>{Math.round(whole?.ms ?? 0)} ms in all</b>
                </figcaption>
                <Columns
                  key={`time-${word}-${which}`}
                  tone="ink"
                  label={`Typical time for each key of ${word}`}
                  columns={keys.map((key, index) => ({
                    key: `${index}`,
                    name: <span className={styles.letter}>{key.char}</span>,
                    share: (key.ms ?? 0) / maxMs,
                    value: key.ms === null ? "first" : `${Math.round(key.ms)}`,
                  }))}
                />
                <p className={stats.caption}>
                  Milliseconds, typed mid run. The first letter has no key before it.
                </p>
              </figure>
            )}
          </div>
        )
      }
    />
  );
}

const cap = (text: string) => (text[0]?.toUpperCase() ?? "") + text.slice(1);

const HANDS = {
  touch: "touch types",
  "no-pinky": "uses ring fingers for the outer keys",
  "two-finger": "types with two fingers a hand",
} as const;

/** Plays `total` steps one after another, or all at once with reduced motion. */
function usePlayback(total: number, stepMs: number, reset: unknown) {
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new subject starts again from zero
  useEffect(() => {
    setShown(0);
    setPlaying(false);
  }, [reset]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setShown((now) => Math.min(total, now + 1)), stepMs);
    return () => window.clearInterval(timer);
  }, [playing, total, stepMs]);
  useEffect(() => {
    if (shown >= total) setPlaying(false);
  }, [shown, total]);
  const play = () => {
    if (reducedMotion()) {
      setShown(total);
      return;
    }
    setShown(0);
    setPlaying(true);
  };
  return { shown, playing, play };
}

function Planted() {
  const [id, setId] = useState(0);
  const typist = useMemo(() => makeTypist(id), [id]);
  const models = useMemo(() => {
    const out: TypistModel[] = [emptyModel()];
    for (let run = 1; run <= SIM_RUNS; run++) {
      out.push(trainModel(out[run - 1] ?? emptyModel(), typeRun(typist, run)));
    }
    return out;
  }, [typist]);
  const { shown, playing, play } = usePlayback(SIM_RUNS, 350, id);
  const model = models[shown] ?? emptyModel();
  const quality = modelQuality(model);
  const planted = plantedEffects(typist);
  const plantedById: Record<string, HabitMark> = {};
  for (const habit of planted) plantedById[habit.id] = habit;
  const learned = factors(model);
  // Only the sides the model speaks for are compared: a quiet side has
  // found nothing yet, which is not the same as missing a habit.
  const notableIds = (list: ReadonlyArray<{ id: string; slipTimes: number; timeFactor: number }>) =>
    new Set(
      notableHabits(
        list.map((habit) => ({
          ...habit,
          slipTimes: quality.slipsTrusted ? habit.slipTimes : 1,
          timeFactor: quality.timingTrusted ? habit.timeFactor : 1,
        })),
      ).map((habit) => habit.id),
    );
  const plantedSet = notableIds(planted);
  const learnedSet = notableIds(learned);
  // Every habit that was planted or found, so a miss shows as well as a hit.
  const rows = learned
    .filter((habit) => plantedSet.has(habit.id) || learnedSet.has(habit.id))
    .sort(
      (a, b) => Math.max(b.slipTimes, b.timeFactor ** 3) - Math.max(a.slipTimes, a.timeFactor ** 3),
    )
    .slice(0, 8);
  const hits = [...plantedSet].filter((habit) => learnedSet.has(habit)).length;
  const extra = [...learnedSet].filter((habit) => !plantedSet.has(habit)).length;
  const done = shown === SIM_RUNS;

  return (
    <Section
      index={at("planted")}
      id="planted"
      wide
      title="Planted habits"
      lead={
        <>
          {done && quality.ready && (
            <p className={page.statement}>
              Of the <b>{plantedSet.size}</b> habits planted in this typist
              {quality.slipsTrusted && quality.timingTrusted
                ? ""
                : quality.slipsTrusted
                  ? " that change slips"
                  : " that change speed"}
              , the model found <b>{hits}</b>
              {extra > 0 ? (
                <>
                  {" "}
                  and flagged <b>{extra}</b> that {extra === 1 ? "wasn't" : "weren't"}
                </>
              ) : null}
              .
            </p>
          )}
          <p className={page.lead}>
            A made up typist, about {Math.round(typist.wpm)} wpm, who {HANDS[typist.hands]}. We
            planted their habits, so we know the answer. Watch a fresh model type {SIM_RUNS} runs
            with them and see how close it gets.
          </p>
        </>
      }
      control={
        <div className={styles.controls}>
          <button type="button" className={results.primary} onClick={play} disabled={playing}>
            {shown === 0 ? "Watch it learn" : "Watch again"}
          </button>
          <button type="button" className={results.quiet} onClick={() => setId((n) => n + 1)}>
            Another typist
          </button>
        </div>
      }
      preview={
        <div className={stats.stack}>
          <Strip
            cells={[
              { label: "runs", value: `${shown} of ${SIM_RUNS}`, note: "30 seconds each" },
              ...liftCells(model),
            ]}
          />
          {quality.ready ? (
            <figure className={stats.surface}>
              <figcaption className={page.previewLabel}>
                <span>found, with each tick where the habit was planted</span>
              </figcaption>
              <HabitBars
                habits={rows}
                slips={quality.slipsTrusted}
                timing={quality.timingTrusted}
                marks={plantedById}
                markName="planted"
              />
              <p className={stats.caption}>
                Pairs like ed are planted through this typist's real fingers, which no model can
                see, so that tick is an estimate. Habits within 10% of no effect count as none.
              </p>
            </figure>
          ) : (
            <Empty>
              <Toward done={quality.keystrokes / needed(model)} />
              {shown === 0
                ? "Press watch it learn."
                : `${quality.keystrokes.toLocaleString()} keys in, still quiet`}
            </Empty>
          )}
        </div>
      }
    />
  );
}

function Drills() {
  const [seed, setSeed] = useState(1);
  const trial = useMemo(() => simulateDrills("thompson", seed, DRILL_ROUNDS), [seed]);
  const random = useMemo(() => simulateDrills("random", seed, DRILL_ROUNDS), [seed]);
  const { shown, playing, play } = usePlayback(DRILL_ROUNDS / 5, 70, seed);
  const rounds = shown * 5;
  const done = rounds === DRILL_ROUNDS;
  const picks = trial.picks.slice(0, rounds);
  const counts = (list: ReadonlyArray<DrillArm>) =>
    Object.fromEntries(
      DRILL_ARMS.map((arm) => [arm, list.filter((p) => p === arm).length]),
    ) as Record<DrillArm, number>;
  const all = counts(picks);
  const bestArm = DRILL_ARMS.find((arm) => trial.truth[arm] === trial.best) ?? "broad";
  const lateBest = (list: ReadonlyArray<DrillArm>) =>
    list.slice(-50).filter((arm) => arm === bestArm).length;

  return (
    <Section
      index={at("drills")}
      id="drills"
      wide
      title="Picking drills"
      lead={
        <>
          {done && (
            <p className={page.statement}>
              The best kind here was <b>{ARM_LABELS[bestArm]}</b>. Thompson sampling chose it in{" "}
              <b>{lateBest(trial.picks)} of the last 50</b> drills; picking at random managed{" "}
              <b>{lateBest(random.picks)}</b>.
            </p>
          )}
          <p className={page.lead}>
            Drill has three kinds of practice, and which helps most differs from typist to typist.
            Here each kind has a hidden effect on the next Flow run, and every result is noisy.
            Watch the picker try all three, then settle on what works.
          </p>
        </>
      }
      control={
        <div className={styles.controls}>
          <button type="button" className={results.primary} onClick={play} disabled={playing}>
            {rounds === 0 ? `Play ${DRILL_ROUNDS} drills` : "Play again"}
          </button>
          <button type="button" className={results.quiet} onClick={() => setSeed((n) => n + 1)}>
            Another typist
          </button>
        </div>
      }
      preview={
        <div className={stats.stack}>
          <Strip
            cells={[
              { label: "drills", value: `${rounds} of ${DRILL_ROUNDS}` },
              {
                label: "best kind, last 50",
                value: done ? `${lateBest(trial.picks)}` : "…",
                note: done ? `random: ${lateBest(random.picks)}` : "after the last drill",
              },
              {
                label: "cost of learning",
                value: done ? trial.lost.toFixed(1) : "…",
                note: done ? `random: ${random.lost.toFixed(1)}` : "lower is better",
              },
            ]}
          />
          <figure className={stats.surface}>
            <figcaption className={page.previewLabel}>
              <span>how often each kind was picked</span>
            </figcaption>
            <Columns
              key={`drills-${seed}-${done}`}
              label="How often each kind of drill was picked"
              columns={DRILL_ARMS.map((arm) => ({
                key: arm,
                name: ARM_NAMES[arm],
                share: rounds ? (all[arm] ?? 0) / rounds : 0,
                value: `${all[arm] ?? 0}`,
                marked: done && arm === bestArm,
              }))}
            />
            {done && (
              <p className={stats.caption}>
                Hidden effects:{" "}
                {DRILL_ARMS.map(
                  (arm) =>
                    `${ARM_LABELS[arm]} ${trial.truth[arm] >= 0 ? "+" : "−"}${Math.abs(trial.truth[arm]).toFixed(2)}${arm === bestArm ? " (the best)" : ""}`,
                ).join(", ")}
                .
              </p>
            )}
            <p className={stats.caption}>
              Effects are in the units of the real reward: how far the next Flow run lands from your
              usual pace, in typical spreads. The cost of learning adds up how much worse each pick
              was than the best.
            </p>
          </figure>
        </div>
      }
    />
  );
}
