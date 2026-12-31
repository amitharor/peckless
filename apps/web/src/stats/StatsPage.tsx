import {
  autoTargetWpm,
  calibration,
  calibrationError,
  correlationIsClear,
  dayOf,
  ERROR_HELP,
  type ErrorKind,
  estimate,
  factors,
  isMeasurable,
  LEARNED_ACCURACY,
  learningCurve,
  linearFit,
  MIN_STAMINA_RUNS,
  MODEL_READY,
  MODEL_READY_WITH_PRIOR,
  median,
  modelQuality,
  quantile,
  type SkillProfile,
  stamina,
  standing,
  streaks,
  TOUCH_ORDER,
  timeOfDay,
  warmUp,
} from "@peckless/core";
import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import { fetchRuns, getState, type Run, runsThisVisit, settings } from "../account/vault.js";
import menu from "../menu/Menu.module.css";
import { Page, Section } from "../page/Page.js";
import { GAP_BIN_MS, GAP_BINS } from "../practice/clock.js";
import { loadLearn } from "../practice/learn.js";
import { loadModel } from "../practice/model.js";
import { loadProfile } from "../practice/profile.js";
import { RunChart } from "../practice/RunChart.js";
import { usePrefs } from "../settings/prefs.js";
import page from "../settings/Settings.module.css";
import { Daily, Histogram } from "./Activity.js";
import { Clock } from "./Clock.js";
import { type Bar, Bars, Calendar, CalibrationPlot, Columns, PairGrid, Scatter } from "./charts.js";
import {
  inRange,
  isFlow,
  lengthOf,
  problemWords,
  RANGES,
  type RangeId,
  records,
  usualLength,
  wpmOfMs,
} from "./filters.js";
import { Hands, handSpeed, zones } from "./Hands.js";
import { KeySpeeds, keySpeeds } from "./KeySpeeds.js";
import { motion, nth, Stage } from "./motion.js";
import { Numbers } from "./Numbers.js";
import { Empty, HabitBars, Needs, notableHabits, Strip, Toward } from "./pieces.js";
import { Race } from "./Race.js";
import { Recap } from "./Recap.js";
import { Records } from "./Records.js";
import { RunsChart } from "./RunsChart.js";
import styles from "./Stats.module.css";
import { Course, Journey } from "./Touch.js";
import touchStyles from "./Touch.module.css";
import type { Summary, Typed } from "./types.js";
import { Words } from "./Words.js";

/**
 * Stats: a report on how you type. Every section opens with what the data
 * says as one sentence with its numbers, then what to do about it, then
 * the evidence. Findings that could be noise come with how sure they are,
 * and sections without enough data say how much more they need.
 * See docs/ml.md for the model, the curve and the statistics.
 */

const SECTIONS = [
  { id: "overview", title: "Overview", group: "Summary" },
  { id: "week", title: "This week", group: "Summary" },
  { id: "touch", title: "Touch typing", group: "Summary" },
  { id: "progress", title: "Progress", group: "Progress" },
  { id: "race", title: "Then and now", group: "Progress" },
  { id: "records", title: "Records", group: "Progress" },
  { id: "spread", title: "Spread", group: "Progress" },
  { id: "activity", title: "Activity", group: "Progress" },
  { id: "tradeoff", title: "Speed and accuracy", group: "Technique" },
  { id: "rhythm", title: "Rhythm", group: "Technique" },
  { id: "habits", title: "What slows you", group: "Technique" },
  { id: "pairs", title: "Letter pairs", group: "Technique" },
  { id: "slips", title: "Slips", group: "Technique" },
  { id: "words", title: "Problem words", group: "Technique" },
  { id: "timing", title: "When you're fastest", group: "Performance" },
  { id: "stamina", title: "Stamina", group: "Performance" },
  { id: "keys", title: "Key speeds", group: "Performance" },
  { id: "runs", title: "Every run", group: "History" },
] as const;

type Id = (typeof SECTIONS)[number]["id"];
const at = (id: Id) => SECTIONS.findIndex((section) => section.id === id);

const PAGE = 25;
/** A forecast needs a curve that explains at least half the spread. */
const MIN_CURVE_FIT = 0.5;
const percent = (value: number, places = 0) => `${(value * 100).toFixed(places)}%`;
const round = (value: number) => Math.round(value);
const signed = (value: number, digits = 0) =>
  `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;
const cap = (text: string) => (text[0]?.toUpperCase() ?? "") + text.slice(1);

function duration(minutes: number): string {
  const whole = Math.round(minutes);
  if (whole < 60) return `${whole} min`;
  return `${Math.floor(whole / 60)} h ${whole % 60} min`;
}

/** Every run on record, oldest first: the account's when signed in. */
function useRuns() {
  const account = getState().account;
  const [runs, setRuns] = useState<ReadonlyArray<Run> | null>(account ? null : runsThisVisit());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!account) return;
    fetchRuns()
      .then((stored) => {
        // Runs from this visit may not have reached the server yet.
        const known = new Set(stored.map((run) => new Date(run.finishedAt).getTime()));
        const fresh = runsThisVisit().filter(
          (run) => !known.has(new Date(run.finishedAt).getTime()),
        );
        setRuns([...stored, ...fresh]);
      })
      .catch(() => setFailed(true));
  }, [account]);
  return { runs, failed, account };
}

/** Adds up each run's gap histogram (see clock.ts) over the last runs. */
function gapCounts(typed: Typed[], runs = 30) {
  const counts = new Array<number>(GAP_BINS).fill(0);
  const recent = typed.filter((item) => Array.isArray(item.s.gaps)).slice(-runs);
  for (const item of recent) {
    item.s.gaps?.forEach((count, index) => {
      counts[index] = (counts[index] ?? 0) + count;
    });
  }
  return { counts, runs: recent.length };
}

/** The middle of a gap bin; the last bin holds everything slower. */
const gapMid = (index: number) => (index === GAP_BINS - 1 ? 800 : (index + 0.5) * GAP_BIN_MS);
const SLOW_GAP_MS = 400;

/**
 * Where the next few wpm are: each fix as the speed you would have if that
 * one thing changed and nothing else did. Speed scales with the time per
 * key, so each is your speed times the old time over the new.
 */
function nextGains(typed: Typed[], profile: SkillProfile, now: number, wpm: number) {
  const gains: { what: string; gain: number; how: string }[] = [];
  const { counts } = gapCounts(typed);
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total >= 300) {
    const time = counts.reduce((sum, count, index) => sum + count * gapMid(index), 0);
    const slowFrom = Math.round(SLOW_GAP_MS / GAP_BIN_MS);
    let seen = 0;
    let typical = gapMid(0);
    for (const [index, count] of counts.entries()) {
      seen += count;
      if (seen >= total / 2) {
        typical = gapMid(index);
        break;
      }
    }
    const capped = counts.reduce(
      (sum, count, index) => sum + count * (index >= slowFrom ? typical * 1.5 : gapMid(index)),
      0,
    );
    gains.push({
      what: `No pauses over ${SLOW_GAP_MS} ms`,
      gain: wpm * (time / capped) - wpm,
      how: "Read a word ahead; turn on the beat.",
    });
  }
  // Your slowest letters brought up to your average letter.
  const letters = Object.entries(profile.keys)
    .filter(([key]) => /^[a-z]$/.test(key))
    .map(([key, stat]) => ({ key, ...estimate(stat, now) }))
    .filter((item) => item.cleanMs !== null && item.attempts >= 20);
  const keys = letters.reduce((sum, item) => sum + item.attempts, 0);
  if (letters.length >= 10 && keys > 0) {
    const time = letters.reduce((sum, item) => sum + item.attempts * (item.cleanMs ?? 0), 0);
    const average = time / keys;
    const slowest = [...letters]
      .sort((a, b) => (b.cleanMs ?? 0) - (a.cleanMs ?? 0))
      .slice(0, 5)
      .filter((item) => (item.cleanMs ?? 0) > average);
    if (slowest.length > 0) {
      const better =
        time -
        slowest.reduce((sum, item) => sum + item.attempts * ((item.cleanMs ?? 0) - average), 0);
      gains.push({
        what: `Your slowest keys (${slowest.map((item) => item.key).join(", ")}) at your average`,
        gain: wpm * (time / better) - wpm,
        how: "Drill picks them once your accuracy holds.",
      });
    }
  }
  const flow = typed.filter((item) => item.run.mode === "flow").slice(-20);
  const accuracy = median(
    flow
      .map((item) => item.s.firstAttemptAccuracy)
      .filter((value): value is number => typeof value === "number"),
  );
  if (accuracy !== null && accuracy < 1 && wpm > 0) {
    // A slip costs the wrong key, a Backspace, a pause to notice, and the retype.
    const msPerKey = 12_000 / wpm;
    const slipCost = 3 * msPerKey + 250;
    const slips = 1 - accuracy;
    const time = msPerKey;
    const better = msPerKey - slips * slipCost;
    if (better > 0) {
      gains.push({
        what: "Half as many slips",
        gain: wpm * (time / (time - (slips / 2) * slipCost)) - wpm,
        how: "Slow down until slips are rare.",
      });
    }
  }
  return gains.filter((item) => item.gain >= 0.5).sort((a, b) => b.gain - a.gain);
}

function NextGains({ gains, wpm }: { gains: ReturnType<typeof nextGains>; wpm: number }) {
  if (gains.length === 0) return null;
  const top = Math.max(...gains.map((item) => item.gain));
  return (
    <figure className={styles.gains}>
      <figcaption className={page.previewLabel}>
        <span>rough estimates: where your next wpm are, one change at a time</span>
        <span>from {round(wpm)} wpm</span>
      </figcaption>
      <Stage as="ol" className={styles.gainList}>
        {gains.map((item, index) => (
          <li key={item.what} className={styles.gain}>
            <b className={styles.gainValue}>+{item.gain.toFixed(1)}</b>
            <span className={styles.gainWhat}>{item.what}</span>
            <i
              className={`${styles.gainBar} ${motion.grow}`}
              style={nth(index, { "--share": item.gain / top, "--step": "160ms" })}
            />
            <small className={styles.gainHow}>{item.how}</small>
          </li>
        ))}
      </Stage>
    </figure>
  );
}

function Progress({ flow, target, length }: { flow: Typed[]; target: number; length: number }) {
  const points = flow.map((item) => ({ minutes: item.practiced, wpm: item.s.wpm ?? 0 }));
  const curve = learningCurve(points, target);
  const days = new Set(flow.map((item) => dayOf(item.at))).size;
  const usable = curve && curve.fit >= MIN_CURVE_FIT && days >= 3 ? curve : null;
  // Speed against hours of practice: the straight line through every run.
  const hours = linearFit(
    points.map((point) => point.minutes / 60),
    points.map((point) => point.wpm),
  );
  const rate = hours && correlationIsClear(hours.r, hours.n) ? hours.slope : null;

  let forecast: ReactNode = null;
  if (usable?.minutesTo === 0) {
    forecast = <>Past your {target} wpm target.</>;
  } else if (usable?.minutesTo === null) {
    forecast = <>Levelled off: drill slow keys and pairs, not more of the same.</>;
  } else if (usable && usable.minutesTo !== null) {
    forecast = (
      <>
        <b>{target} wpm</b> in about{" "}
        <b>{usable.minutesTo < 10 ? "a few runs" : duration(usable.minutesTo)}</b> of practice.
      </>
    );
  }
  return (
    <Section
      index={at("progress")}
      id="progress"
      title="Progress"
      wide
      lead={
        points.length < 8 ? (
          <Needs>
            Trends need {8 - points.length} more {length} s Flow runs.
          </Needs>
        ) : (
          <>
            <p className={page.statement}>
              {rate !== null ? (
                <>
                  <b>{signed(rate, 1)} wpm</b> per hour of typing.
                </>
              ) : (
                <>No clear change per hour of typing yet.</>
              )}{" "}
              {forecast}
            </p>
            <p className={page.lead}>
              {usable
                ? `Forecast from the power law of practice, fit ${percent(usable.fit)}.`
                : curve
                  ? `No forecast: the curve explains ${percent(curve.fit)} of the spread${days < 3 ? ` over ${days} ${days === 1 ? "day" : "days"}` : ""}; it needs 50% over 3 days.`
                  : null}
            </p>
          </>
        )
      }
      preview={
        flow.length >= 2 ? (
          <figure className={styles.surface}>
            <RunsChart runs={flow} />
          </figure>
        ) : (
          <Empty>Your runs appear here after two {length} s Flow runs.</Empty>
        )
      }
    />
  );
}

/**
 * Learn's own record: which keys you can touch type, how fast on them, and
 * which key the course is working on. All time, whatever the range.
 */
function Touch({ typed, flow, length }: { typed: Typed[]; flow: Typed[]; length: number }) {
  const learnTarget = usePrefs().learnWpm;
  const course = loadLearn().touch;
  const standings = new Map(
    [...TOUCH_ORDER].map((key) => [key, standing(key, course.stats[key], learnTarget)] as const),
  );
  const learned = [...standings.values()].filter((item) => item.learned).length;
  const lessons = typed.filter((item) => item.run.mode === "learn");
  const touchWpm = median(lessons.slice(-10).map((item) => item.s.wpm ?? 0));
  const flowWpm = median(flow.slice(-10).map((item) => item.s.wpm ?? 0));
  const focus = course.focus && !standings.get(course.focus.key)?.learned ? course.focus.key : null;
  const working = focus ? standings.get(focus) : undefined;
  const behind = course.behind.filter((key) => !standings.get(key)?.learned);
  return (
    <Section
      index={at("touch")}
      id="touch"
      title="Touch typing"
      wide
      lead={
        course.keys.length === 0 ? (
          <Needs>Start Learn and your touch typing shows here, key by key.</Needs>
        ) : (
          <p className={page.statement}>
            <b>
              {learned} of {TOUCH_ORDER.length}
            </b>{" "}
            keys learned at {learnTarget} wpm.
            {touchWpm !== null && lessons.length >= 3 && (
              <>
                {" "}
                Your last {Math.min(10, lessons.length)} lessons: <b>{round(touchWpm)} wpm</b> on
                the keys you have so far
                {flowWpm !== null && (
                  <>
                    , against <b>{round(flowWpm)} wpm</b> in {length} s Flow, typed any way
                  </>
                )}
                .
              </>
            )}
            {working && working.ms !== null && (
              <>
                {" "}
                Working on <b>{working.key.toUpperCase()}</b>:{" "}
                {wpmOfMs(working.ms) >= learnTarget ? (
                  <>
                    fast enough at {round(wpmOfMs(working.ms))} wpm;{" "}
                    {Math.round((working.accuracy ?? 0) * 100)}% first try,{" "}
                    {(working.accuracy ?? 0) >= LEARNED_ACCURACY
                      ? `with more tries needed to be sure it holds at ${Math.round(LEARNED_ACCURACY * 100)}%.`
                      : `and it needs ${Math.round(LEARNED_ACCURACY * 100)}%.`}
                  </>
                ) : (
                  <>
                    {round(wpmOfMs(working.ms))} of {learnTarget} wpm,{" "}
                    {Math.round((working.accuracy ?? 0) * 100)}% first try.
                  </>
                )}
              </>
            )}
            {behind.length > 0 && (
              <> Still catching up: {behind.map((key) => key.toUpperCase()).join(", ")}.</>
            )}
          </p>
        )
      }
      preview={
        course.keys.length === 0 ? (
          <Empty>Your keys appear after your first Learn lesson.</Empty>
        ) : (
          <div className={touchStyles.stack}>
            <figure className={touchStyles.panel}>
              <Course course={course} standings={standings} target={learnTarget} />
              <figcaption className={touchStyles.legend}>
                <span>
                  <i className={touchStyles.legendLearned} aria-hidden="true" />
                  learned
                </span>
                <span>
                  <i className={touchStyles.legendLearning} aria-hidden="true" />
                  learning, filled as far as it has come
                </span>
                <span>
                  <i className={touchStyles.legendFocus} aria-hidden="true" />
                  working on now
                </span>
                {behind.length > 0 && (
                  <span>
                    <i className={touchStyles.legendBehind} aria-hidden="true" />
                    let in while still weak
                  </span>
                )}
                <span>
                  <i className={touchStyles.legendLater} aria-hidden="true" />
                  still to come
                </span>
              </figcaption>
            </figure>
            {lessons.length >= 2 && <Journey lessons={lessons} target={learnTarget} />}
          </div>
        )
      }
    />
  );
}

/** The last seven days, whatever the range: one card to keep or share. */
function Week({ typed, now, length }: { typed: Typed[]; now: number; length: number }) {
  const any = typed.some((item) => item.at > now - 7 * 86_400_000);
  return (
    <Section
      index={at("week")}
      id="week"
      title="This week"
      wide
      lead={
        any ? (
          <p className={page.lead}>
            The last seven days against the seven before, on one card. Save it as an image to keep
            or share.
          </p>
        ) : (
          <Needs>Type this week and your week shows here.</Needs>
        )
      }
      preview={
        any ? (
          <Recap typed={typed} now={now} length={length} />
        ) : (
          <Empty>Nothing typed in the last seven days yet.</Empty>
        )
      }
    />
  );
}

function ProblemWords({
  typed,
  onPractice,
}: {
  typed: Typed[];
  onPractice?: ((words: ReadonlyArray<string>) => void) | undefined;
}) {
  const found = problemWords(typed);
  return (
    <Section
      index={at("words")}
      id="words"
      title="Problem words"
      wide
      lead={
        found.words.length > 0 ? (
          <p className={page.statement}>
            <b>{found.words[0]?.word}</b> costs you most
            {found.words.length > 1 && (
              <>
                , then <b>{found.words[1]?.word}</b>
              </>
            )}
            . From {found.runs} {found.runs === 1 ? "run" : "runs"} and{" "}
            {found.counted.toLocaleString()} different words.
          </p>
        ) : (
          <Needs>
            {found.runs === 0
              ? "Flow, Drill and Code runs from now on keep every word you type; problem words show once a word has come up three times."
              : `No word stands out yet across ${found.runs} ${found.runs === 1 ? "run" : "runs"}: a word needs three tries and a fifth of them missed, or to be a quarter slower than usual.`}
          </Needs>
        )
      }
      preview={
        found.words.length > 0 ? (
          <Words words={found.words} onPractice={onPractice} />
        ) : (
          <Empty>Your problem words appear here.</Empty>
        )
      }
    />
  );
}

function ThenAndNow({ flow, length }: { flow: Typed[]; length: number }) {
  const enough = flow.length >= 20;
  return (
    <Section
      index={at("race")}
      id="race"
      title="Then and now"
      wide
      lead={
        enough ? (
          <p className={page.lead}>
            Your first ten {length} s Flow runs against your last ten, typing the same words for ten
            seconds in real time. Each lane moves at that median speed.
          </p>
        ) : (
          <Needs>
            The race needs {20 - flow.length} more {length} s Flow runs: ten to start from and ten
            to race them.
          </Needs>
        )
      }
      preview={enough ? <Race flow={flow} /> : <Empty>Your race appears after 20 runs.</Empty>}
    />
  );
}

function RecordsSection({
  flow,
  ranged,
  length,
  now,
}: {
  flow: Typed[];
  ranged: Typed[];
  length: number;
  now: number;
}) {
  const list = records(flow, ranged);
  const fastest = list.find((record) => record.id === "fastest");
  const { current } = streaks(
    ranged.map((item) => item.at),
    now,
  );
  const fresh = list.filter((record) => now - (record.until ?? record.at) < 7 * 86_400_000).length;
  const when = (time: number) =>
    new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <Section
      index={at("records")}
      id="records"
      title="Records"
      wide
      lead={
        fastest ? (
          <p className={page.statement}>
            Your fastest {length} s run is <b>{round(fastest.value)} wpm</b>, set {when(fastest.at)}
            .
            {current >= 2 && (
              <>
                {" "}
                You're on a <b>{current} day</b> streak.
              </>
            )}
            {fresh > 0 && (
              <>
                {" "}
                <b>{fresh}</b> {fresh === 1 ? "record was" : "records were"} set in the last 7 days.
              </>
            )}
          </p>
        ) : (
          <Needs>Records start with your first {length} s Flow run.</Needs>
        )
      }
      preview={
        list.length > 0 ? (
          <Records list={list} from={ranged[0]?.at ?? now} now={now} length={length} />
        ) : (
          <Empty>Your records appear after your first run.</Empty>
        )
      }
    />
  );
}

function Spread({ flow, length }: { flow: Typed[]; length: number }) {
  const speeds = flow.map((item) => item.s.wpm ?? 0);
  const low = quantile(speeds, 0.25);
  const high = quantile(speeds, 0.75);
  return (
    <Section
      index={at("spread")}
      id="spread"
      title="Spread"
      wide
      lead={
        speeds.length < 3 || low === null || high === null ? (
          <Needs>
            The spread needs {3 - speeds.length} more {length} s Flow runs.
          </Needs>
        ) : (
          <p className={page.statement}>
            Half your runs land between <b>{round(low)}</b> and <b>{round(high)} wpm</b>.
          </p>
        )
      }
      preview={
        speeds.length >= 3 ? (
          <figure className={styles.surface}>
            <Histogram runs={flow} />
          </figure>
        ) : (
          <Empty>A histogram of your speeds appears after three runs.</Empty>
        )
      }
    />
  );
}

function Activity({
  all,
  ranged,
  flow,
  days,
  now,
}: {
  all: Typed[];
  ranged: Typed[];
  flow: Typed[];
  days: number;
  now: number;
}) {
  const byDay = new Map<string, number>();
  for (const item of all) {
    byDay.set(dayOf(item.at), (byDay.get(dayOf(item.at)) ?? 0) + (item.s.elapsedMs ?? 0) / 60_000);
  }
  const since = now - days * 86_400_000;
  const active = [...byDay].filter(([day]) => new Date(`${day}T12:00`).getTime() >= since);
  const minutes = active.reduce((sum, [, value]) => sum + value, 0);
  const busiest = [...byDay].sort((a, b) => b[1] - a[1])[0];
  return (
    <Section
      index={at("activity")}
      id="activity"
      title="Activity"
      wide
      lead={
        <p className={page.statement}>
          <b>{active.length}</b> of the last {days} days, <b>{duration(minutes)}</b> in all.
          {busiest && (
            <>
              {" "}
              Biggest day <b>{duration(busiest[1])}</b>.
            </>
          )}
        </p>
      }
      preview={
        <div className={styles.stack}>
          <figure className={styles.surface}>
            <figcaption className={page.previewLabel}>
              <span>practice, last 12 months</span>
              <span className={styles.legend}>
                less
                {[0, 1, 2, 3, 4].map((level) => (
                  <i key={level} className={styles.legendBox} data-level={level} />
                ))}
                more
              </span>
            </figcaption>
            <Calendar minutesByDay={byDay} now={now} weeks={53} />
          </figure>
          <figure className={styles.surface}>
            <Daily typed={ranged} speedRuns={flow} days={days} now={now} />
          </figure>
        </div>
      }
    />
  );
}

function Tradeoff({ flow }: { flow: Typed[] }) {
  const points = flow
    .filter((item) => typeof item.s.firstAttemptAccuracy === "number")
    .map((item) => ({ wpm: item.s.wpm ?? 0, accuracy: item.s.firstAttemptAccuracy ?? 0 }));
  const fit = linearFit(
    points.map((point) => point.wpm),
    points.map((point) => point.accuracy),
  );
  const speeds = points.map((point) => point.wpm);
  const floor = quantile(speeds, 0.1);
  const typical = quantile(speeds, 0.5);
  const ceiling = quantile(speeds, 0.9);
  const peak = Math.max(0, ...flow.map((item) => item.s.peakWpm ?? 0));
  const enough = points.length >= 8 && fit;
  // A correlation only counts when it's more than noise for this many runs.
  const clear = enough ? correlationIsClear(fit.r, fit.n) : false;
  const costs = enough && clear && fit.r < 0;
  const helps = enough && clear && fit.r > 0;
  return (
    <Section
      index={at("tradeoff")}
      id="tradeoff"
      title="Speed and accuracy"
      lead={
        enough ? (
          <>
            <p className={page.statement}>
              {costs ? (
                <>
                  Every <b>10 wpm</b> faster costs you{" "}
                  <b>{Math.abs(fit.slope * 1000).toFixed(1)}</b> points of first try accuracy.
                </>
              ) : helps ? (
                <>
                  Your faster runs are also your <b>cleaner</b> ones (r = {fit.r.toFixed(2)}): speed
                  comes from flow, not from rushing.
                </>
              ) : (
                <>
                  Speed and accuracy <b>don't clearly move together</b> yet (r = {fit.r.toFixed(2)}{" "}
                  over {fit.n} runs, within the noise).
                </>
              )}
            </p>
            <p className={page.lead}>
              {costs
                ? "Slow down until slips are rare; a slip costs more than careful typing."
                : "Room to push the pace."}{" "}
              Floor {round(floor ?? 0)}, ceiling {round(ceiling ?? 0)} wpm.
            </p>
          </>
        ) : (
          <Needs>
            This needs 8 Flow runs to say whether speed costs you accuracy. You have {points.length}
            .
          </Needs>
        )
      }
      preview={
        points.length >= 3 ? (
          <div className={styles.stack}>
            <figure className={styles.surface}>
              <Scatter points={points} fit={enough ? fit : null} />
            </figure>
            <Strip
              cells={[
                { label: "floor", value: round(floor ?? 0), note: "slowest 10%" },
                { label: "typical", value: round(typical ?? 0), note: "median run" },
                { label: "ceiling", value: round(ceiling ?? 0), note: "fastest 10%" },
                { label: "peak", value: peak ? round(peak) : "n/a", note: "best 5 seconds" },
              ]}
            />
          </div>
        ) : (
          <Empty>Every Flow run lands here as a dot.</Empty>
        )
      }
    />
  );
}

function Rhythm({ typed }: { typed: Typed[] }) {
  const { counts, runs: recentRuns } = gapCounts(typed);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const mid = gapMid;
  const SLOW_BIN = Math.round(SLOW_GAP_MS / GAP_BIN_MS);
  const slowKeys = counts.slice(SLOW_BIN).reduce((sum, count) => sum + count, 0);
  const slowTime = counts
    .slice(SLOW_BIN)
    .reduce((sum, count, index) => sum + count * mid(index + SLOW_BIN), 0);
  const allTime = counts.reduce((sum, count, index) => sum + count * mid(index), 0);
  let seen = 0;
  let medianBin = 0;
  for (const [index, count] of counts.entries()) {
    seen += count;
    if (seen >= total / 2) {
      medianBin = index;
      break;
    }
  }
  const medianMs = mid(medianBin);
  const top = Math.max(1, ...counts);
  const evenness = typed
    .map((item) => item.s.evenness)
    .filter((value): value is number => typeof value === "number");
  return (
    <Section
      index={at("rhythm")}
      id="rhythm"
      title="Rhythm"
      wide
      lead={
        total >= 300 ? (
          <>
            <p className={page.statement}>
              Pauses over 400 ms are <b>{percent(slowKeys / total)}</b> of your keys but{" "}
              <b>{percent(slowTime / allTime)}</b> of your typing time.
            </p>
            <p className={page.lead}>
              {round(medianMs)} ms between keys, {(1000 / medianMs).toFixed(1)} a second,{" "}
              {evenness.length ? percent(median(evenness.slice(-10)) ?? 0) : "n/a"} even. Read a
              word ahead to cut the long gaps.
            </p>
          </>
        ) : (
          <Needs>
            Rhythm needs a few hundred keys typed cleanly in a row. It reads the gap before every
            key, so it shows where your time really goes.
          </Needs>
        )
      }
      preview={
        total > 0 ? (
          <figure className={styles.surface}>
            <figcaption className={page.previewLabel}>
              <span>gap before each clean key, last {recentRuns} runs</span>
              <span>
                <i className={styles.swatchMarked} aria-hidden="true" /> 400 ms and over
              </span>
            </figcaption>
            <Columns
              label="How many keys came after each length of gap"
              columns={counts.map((count, index) => ({
                key: String(index),
                share: count / top,
                marked: index >= SLOW_BIN,
                name:
                  index % 4 === 0 ? `${index * GAP_BIN_MS}` : index === GAP_BINS - 1 ? "600+" : "",
              }))}
            />
            <p className={styles.caption}>Milliseconds between keys. Taller means more keys.</p>
          </figure>
        ) : (
          <Empty>Your rhythm appears here after a run.</Empty>
        )
      }
    />
  );
}

function Habits() {
  const model = loadModel();
  const quality = modelQuality(model);
  const found = factors(model);
  const bySlip = [...found].sort((a, b) => b.slipTimes - a.slipTimes);
  const byTime = [...found].sort((a, b) => b.timeFactor - a.timeFactor);
  const worstSlip = bySlip[0];
  const worstTime = byTime[0];
  const rows = notableHabits(found);
  const points = calibration(model);
  const error = calibrationError(model);
  // A model that started from other typists' prior needs less of your own typing.
  const needed = model.anchor ? MODEL_READY_WITH_PRIOR : MODEL_READY;

  let statement: ReactNode = "No habit stands out: your typing is even across the board.";
  if (
    worstSlip &&
    worstTime &&
    worstSlip.id === worstTime.id &&
    worstSlip.slipTimes > 1.1 &&
    worstTime.timeFactor > 1.05
  ) {
    statement = (
      <>
        On {worstSlip.label}, a slip is <b>{worstSlip.slipTimes.toFixed(1)} times</b> as likely and
        keys take <b>{worstTime.timeFactor.toFixed(2)} times</b> as long.
      </>
    );
  } else if (worstSlip && worstTime && (worstSlip.slipTimes > 1.1 || worstTime.timeFactor > 1.05)) {
    statement = (
      <>
        {worstSlip.slipTimes > 1.1 && (
          <>
            A slip is <b>{worstSlip.slipTimes.toFixed(1)} times</b> as likely on {worstSlip.label}.{" "}
          </>
        )}
        {worstTime.timeFactor > 1.05 && (
          <>
            Keys take <b>{worstTime.timeFactor.toFixed(2)} times</b> as long on {worstTime.label}.
          </>
        )}
      </>
    );
  }

  return (
    <Section
      index={at("habits")}
      id="habits"
      title="What slows you down"
      wide
      lead={
        quality.ready ? (
          <>
            <p className={page.statement}>{statement}</p>
            <p className={page.lead}>
              Each habit with all the others held equal, learned from your Flow, Code and Drill runs
              and tested on keys it hadn't seen.
            </p>
          </>
        ) : (
          <Needs>
            Your typing model has learned from {quality.keystrokes.toLocaleString()} of the{" "}
            {needed.toLocaleString()} keys it needs before it shows what it found. It learns after
            every run and only reports what it can predict better than your averages.
          </Needs>
        )
      }
      preview={
        quality.ready ? (
          <div className={styles.stack}>
            <Strip
              cells={[
                {
                  label: "keys learned",
                  value: quality.keystrokes.toLocaleString(),
                  note: "every first try",
                },
                {
                  label: "slips",
                  value: quality.slipsTrusted ? `${signed(quality.slipLift * 100, 0)}%` : "none",
                  note: quality.slipsTrusted
                    ? "better than your average"
                    : "no better than your average, so not shown",
                },
                {
                  label: "timing",
                  value: quality.timingTrusted ? `${signed(quality.timeLift * 100, 0)}%` : "none",
                  note: quality.timingTrusted
                    ? "better than your average"
                    : "no better than your average, so not shown",
                },
                {
                  label: "calibration",
                  value: error === null ? "n/a" : `${(error * 100).toFixed(1)} pts`,
                  note: "off, on average",
                },
              ]}
            />
            <div className={styles.split}>
              <figure className={styles.surface}>
                <figcaption className={page.previewLabel}>
                  {quality.slipsTrusted && (
                    <span>
                      <i className={styles.swatchSlip} aria-hidden="true" /> chance of a slip
                    </span>
                  )}
                  {quality.timingTrusted && (
                    <span>
                      <i className={styles.swatchTime} aria-hidden="true" /> time per key
                    </span>
                  )}
                </figcaption>
                {rows.length === 0 ? (
                  <p className={styles.caption}>
                    No habit changes your slips or speed by more than 10%.
                  </p>
                ) : (
                  <HabitBars
                    habits={rows.slice(0, 7)}
                    slips={quality.slipsTrusted}
                    timing={quality.timingTrusted}
                  />
                )}
                <p className={styles.caption}>
                  Right of the line costs you, left helps. 1× means no effect.
                </p>
              </figure>
              <figure className={styles.surface}>
                <figcaption className={page.previewLabel}>
                  <span>is it right? predicted against what happened</span>
                </figcaption>
                {points.length >= 2 ? (
                  <CalibrationPlot points={points} />
                ) : (
                  <p className={styles.caption}>Needs more keys at higher predicted chances.</p>
                )}
                <p className={styles.caption}>
                  Each circle is a group of keys, sized by how many. On the line means the model's
                  odds match what really happened.
                </p>
              </figure>
            </div>
          </div>
        ) : (
          <Empty>
            <Toward done={quality.keystrokes / needed} />
            {Math.round(Math.min(1, quality.keystrokes / needed) * 100)}% of the way
          </Empty>
        )
      }
    />
  );
}

const MIN_PAIR = 6;

function Pairs({ profile, now }: { profile: SkillProfile; now: number }) {
  const pairs = Object.entries(profile.pairs)
    .filter(([pair]) => /^[a-z]{2}$/.test(pair))
    .map(([pair, stat]) => ({ pair, ...estimate(stat, now) }))
    .filter((item) => item.attempts >= MIN_PAIR && item.cleanMs !== null);
  const typical = median(pairs.map((item) => item.cleanMs ?? 0)) ?? 0;
  const slowest = [...pairs].sort((a, b) => (b.cleanMs ?? 0) - (a.cleanMs ?? 0)).slice(0, 8);
  const sloppiest = [...pairs]
    .filter((item) => item.attempts >= 10)
    .sort((a, b) => b.errorRate - a.errorRate)[0];
  const letterUse = new Map<string, number>();
  for (const item of pairs) {
    for (const letter of item.pair)
      letterUse.set(letter, (letterUse.get(letter) ?? 0) + item.attempts);
  }
  const letters = [...letterUse]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([letter]) => letter)
    .sort();
  const byPair = new Map(pairs.map((item) => [item.pair, item]));
  const worst = slowest[0];
  const topMs = worst?.cleanMs ?? 1;
  const bars: Bar[] = slowest.map((item) => ({
    key: item.pair,
    label: item.pair,
    share: (item.cleanMs ?? 0) / topMs,
    value: `${round(item.cleanMs ?? 0)}`,
    note: percent(item.errorRate),
  }));
  return (
    <Section
      index={at("pairs")}
      id="pairs"
      title="Letter pairs"
      wide
      lead={
        pairs.length >= 20 && worst ? (
          <>
            <p className={page.statement}>
              Your slowest common pair is <b className={styles.mono}>{worst.pair}</b> at{" "}
              <b>{round(worst.cleanMs ?? 0)} ms</b>, {((worst.cleanMs ?? 0) / typical).toFixed(1)}{" "}
              times your typical pair.
              {sloppiest && sloppiest.errorRate > 0.08 && (
                <>
                  {" "}
                  You slip most on <b className={styles.mono}>{sloppiest.pair}</b>,{" "}
                  {percent(sloppiest.errorRate)} of first tries.
                </>
              )}
            </p>
            <p className={page.lead}>
              Your {letters.length} most used letters, pair by pair: the stronger the color, the
              slower against your typical {round(typical)} ms, crossed slips often.
            </p>
          </>
        ) : (
          <Needs>
            Pairs need about {MIN_PAIR} tries each before their timing means anything.{" "}
            {pairs.length} are ready so far.
          </Needs>
        )
      }
      preview={
        pairs.length >= 20 ? (
          <div className={`${styles.split} ${styles.pairSplit}`}>
            <figure className={styles.surface}>
              <figcaption className={page.previewLabel}>
                <span>first letter down, second across</span>
                <span>stronger is slower</span>
              </figcaption>
              <PairGrid
                letters={letters}
                cell={(first, second) => {
                  const item = byPair.get(first + second);
                  if (!item) return null;
                  const ratio = (item.cleanMs ?? typical) / typical;
                  return {
                    ms: item.cleanMs ?? 0,
                    slow: Math.max(0, Math.min(1, (ratio - 0.7) / 1.3)),
                    slips: item.errorRate > 0.12 && item.attempts >= 10,
                  };
                }}
              />
            </figure>
            <figure className={styles.surface}>
              <figcaption className={page.previewLabel}>
                <span>slowest pairs, ms</span>
                <span>slips</span>
              </figcaption>
              <Bars bars={bars} tone="yolk" label="Slowest letter pairs" />
            </figure>
          </div>
        ) : (
          <Empty>Your letter pairs appear here after a few runs.</Empty>
        )
      }
    />
  );
}

function Slips({ typed }: { typed: Typed[] }) {
  const counts = new Map<ErrorKind, number>();
  for (const item of typed) {
    for (const [kind, count] of Object.entries(item.s.errorKinds ?? {})) {
      counts.set(kind as ErrorKind, (counts.get(kind as ErrorKind) ?? 0) + (count ?? 0));
    }
  }
  const kinds = [...counts].sort((a, b) => b[1] - a[1]);
  const total = kinds.reduce((sum, [, count]) => sum + count, 0);
  const keys = typed.reduce((sum, item) => sum + (item.s.positionsAttempted ?? 0), 0);
  const [first] = kinds;
  return (
    <Section
      index={at("slips")}
      id="slips"
      title="Slips"
      lead={
        first && total >= 20 ? (
          <>
            <p className={page.statement}>
              <b>{percent(first[1] / total)}</b> of your slips are{" "}
              {ERROR_HELP[first[0]].title.toLowerCase()}.
            </p>
            <p className={page.lead}>
              {ERROR_HELP[first[0]].fix} You slip about once every {round(keys / total)} keys.
            </p>
          </>
        ) : (
          <Needs>
            Once you have made 20 slips, this sorts them by what went wrong, because each kind needs
            a different fix.
          </Needs>
        )
      }
      preview={
        total > 0 ? (
          <div className={styles.surface}>
            <Bars
              tone="error"
              label="Slips by kind"
              bars={kinds.slice(0, 6).map(([kind, count]) => ({
                key: kind,
                label: ERROR_HELP[kind].title,
                share: count / (first?.[1] ?? 1),
                value: percent(count / total),
              }))}
            />
          </div>
        ) : (
          <Empty>No slips recorded yet.</Empty>
        )
      }
    />
  );
}

function Timing({ flow }: { flow: Typed[] }) {
  const runs = flow.map((item) => ({ at: item.at, wpm: item.s.wpm ?? 0 }));
  const curve = warmUp(runs, 5);
  const usable = curve.filter((place) => place.runs >= 2 && place.change !== null);
  // A run of the day only counts as your peak when its gain is more than noise.
  const peak = [...usable]
    .filter((place) => place.clear && (place.change ?? 0) > 0)
    .sort((a, b) => (b.change ?? 0) - (a.change ?? 0))[0];
  const day = timeOfDay(runs);
  const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
  const maxChange = Math.max(1, ...usable.map((place) => place.change ?? 0));
  return (
    <Section
      index={at("timing")}
      id="timing"
      title="When you're fastest"
      wide
      lead={
        usable.length >= 2 || day.verdict ? (
          <>
            <p className={page.statement}>
              {peak && (peak.change ?? 0) > 1 ? (
                <>
                  You hit your stride on your <b>{ordinal(peak.place)} run</b> of the day,{" "}
                  <b>{signed(peak.change ?? 0)} wpm</b> over your first.{" "}
                </>
              ) : (
                <>No run of the day is clearly faster than your first yet. </>
              )}
              {day.verdict?.clear && day.best ? (
                <>
                  {day.best.label}s are <b>{signed(day.verdict.diff)} wpm</b> against the rest of
                  the day.
                </>
              ) : (
                <>No time of day is clearly faster yet.</>
              )}
            </p>
            <p className={page.lead}>
              {peak && (peak.change ?? 0) > 1
                ? `Warm up with ${peak.place - 1} easy ${peak.place === 2 ? "run" : "runs"} before anything you want to count.`
                : "A gain counts once it repeats across five days."}{" "}
              {day.verdict?.clear
                ? `95% interval ${round(day.verdict.low)} to ${round(day.verdict.high)} wpm.`
                : ""}
            </p>
          </>
        ) : (
          <Needs>
            This needs a few days with two or more Flow runs, and three runs at a time of day, to
            tell real patterns from noise.
          </Needs>
        )
      }
      preview={
        <div className={styles.split}>
          <figure className={styles.surface}>
            <figcaption className={page.previewLabel}>
              <span>warm up: wpm gained over the day's first run</span>
            </figcaption>
            <Columns
              label="Speed change by run of the day"
              tone="ink"
              columns={curve.map((place) => ({
                key: String(place.place),
                name: `${ordinal(place.place)}`,
                share:
                  place.runs >= 2 && place.change !== null
                    ? Math.max(0, place.change) / maxChange
                    : 0,
                value:
                  place.runs >= 2 && place.change !== null
                    ? place.place === 1
                      ? "start"
                      : signed(place.change)
                    : "",
                marked: peak?.place === place.place && place.place !== 1,
              }))}
            />
          </figure>
          <figure className={styles.surface}>
            <figcaption className={page.previewLabel}>
              <span>your day, hour by hour</span>
            </figcaption>
            <Clock runs={flow} />
          </figure>
        </div>
      }
    />
  );
}

function Stamina({ flow }: { flow: Typed[] }) {
  const thirds = flow
    .map((item) => item.s.thirds)
    .filter((value): value is readonly [number, number, number] => Array.isArray(value));
  const read = stamina(thirds);
  const part = (index: 0 | 1 | 2) => median(thirds.map((third) => third[index])) ?? 0;
  const parts = [part(0), part(1), part(2)];
  const top = Math.max(1, ...parts);
  const change = read?.change ?? 0;
  return (
    <Section
      index={at("stamina")}
      id="stamina"
      title="Stamina"
      lead={
        read ? (
          <>
            <p className={page.statement}>
              From the middle of a run to its end your pace{" "}
              {!read.clear ? (
                <>
                  shows <b>no clear change</b>
                </>
              ) : (
                <>
                  {change < 0 ? "drops" : "climbs"} <b>{percent(Math.abs(change))}</b>
                </>
              )}
              .
            </p>
            <p className={page.lead}>
              {read.clear && change < 0
                ? "Relax and keep a steady beat rather than sprinting the start."
                : `${read.runs} runs, 90% interval ${signed(read.low * 100)}% to ${signed(read.high * 100)}%.`}
            </p>
          </>
        ) : (
          <Needs>
            Stamina needs {MIN_STAMINA_RUNS - thirds.length} more Flow runs, comparing the middle
            third of each run with its last.
          </Needs>
        )
      }
      preview={
        thirds.length === 0 ? (
          <Empty>Your pace through each run appears here.</Empty>
        ) : (
          <figure className={styles.surface}>
            <figcaption className={page.previewLabel}>
              <span>median wpm in each third of a Flow run</span>
            </figcaption>
            <Columns
              label="Speed in each third of a run"
              columns={["start", "middle", "end"].map((name, index) => ({
                key: name,
                name,
                share: (parts[index] ?? 0) / top,
                value: String(round(parts[index] ?? 0)),
              }))}
            />
          </figure>
        )
      }
    />
  );
}

function Keys({ profile, target, now }: { profile: SkillProfile; target: number; now: number }) {
  const speeds = keySpeeds(profile, target, now);
  const known = [...speeds.values()];
  const fingers = zones(speeds);
  const left = handSpeed(fingers, "left");
  const right = handSpeed(fingers, "right");
  const behind = known.filter((item) => item.wpm < target).sort((a, b) => a.wpm - b.wpm);
  const slowest = behind[0];
  const named = behind.slice(0, 3).map((item) => `${item.key.toUpperCase()} ${round(item.wpm)}`);
  return (
    <Section
      index={at("keys")}
      id="keys"
      title="Key speeds"
      wide
      lead={
        known.length === 0 ? (
          <Needs>Each key needs about 8 tries before its speed shows here.</Needs>
        ) : (
          <>
            <p className={page.statement}>
              <b>
                {known.length - behind.length} of {known.length}
              </b>{" "}
              keys are at your {target} wpm target.
              {slowest && <> Slowest: {named.join(", ")}.</>}
              {left !== null && right !== null && Math.abs(left - right) >= 2 && (
                <>
                  {" "}
                  Your {left < right ? "left" : "right"} hand's keys are{" "}
                  <b>{round(Math.abs(left - right))} wpm</b> slower.
                </>
              )}
            </p>
            <p className={page.lead}>
              Each key fills toward your target.
              {slowest?.sessions
                ? ` ${slowest.key.toUpperCase()} gets there in about ${slowest.sessions} more ${slowest.sessions === 1 ? "session" : "sessions"}.`
                : ""}
            </p>
          </>
        )
      }
      preview={
        known.length > 0 ? (
          <div className={styles.stack}>
            <div className={styles.surface}>
              <KeySpeeds profile={profile} targetWpm={target} />
            </div>
            {fingers.some((zone) => zone.wpm !== null) && <Hands zones={fingers} target={target} />}
          </div>
        ) : (
          <Empty>Your keyboard fills in as you type.</Empty>
        )
      }
    />
  );
}

type Mode = "all" | "flow" | "code" | "drill" | "learn";

type SortKey = "when" | "wpm" | "raw" | "accuracy" | "consistency";

const SORTS: ReadonlyArray<{ key: SortKey; label: string; read: (item: Typed) => number }> = [
  { key: "when", label: "when", read: (item) => item.at },
  { key: "wpm", label: "wpm", read: (item) => item.s.wpm ?? -1 },
  { key: "raw", label: "raw", read: (item) => item.s.rawWpm ?? -1 },
  { key: "accuracy", label: "first try", read: (item) => item.s.firstAttemptAccuracy ?? -1 },
  { key: "consistency", label: "consistency", read: (item) => item.s.consistency ?? -1 },
];

/** Every run as a spreadsheet would keep it, for anyone who wants to dig further. */
function toCsv(items: ReadonlyArray<Typed>): string {
  const head = [
    "finished",
    "mode",
    "length_s",
    "wpm",
    "raw",
    "first_try",
    "consistency",
    "correct",
    "wrong",
    "extra",
    "skipped",
    "time_s",
  ];
  const rows = items.map((item) =>
    [
      item.run.finishedAt,
      item.run.mode,
      item.s.durationMs ? item.s.durationMs / 1000 : "",
      item.s.wpm?.toFixed(2) ?? "",
      item.s.rawWpm?.toFixed(2) ?? "",
      typeof item.s.firstAttemptAccuracy === "number" ? item.s.firstAttemptAccuracy.toFixed(4) : "",
      item.s.consistency ?? "",
      item.s.chars?.correct ?? "",
      item.s.chars?.incorrect ?? "",
      item.s.chars?.extra ?? "",
      item.s.chars?.missed ?? "",
      ((item.s.elapsedMs ?? 0) / 1000).toFixed(1),
    ].join(","),
  );
  return [head.join(","), ...rows].join("\n");
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function Runs({ typed }: { typed: ReadonlyArray<Typed> }) {
  const [mode, setMode] = useState<Mode>("all");
  const [limit, setLimit] = useState(PAGE);
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "when", down: true });
  const [open, setOpen] = useState<string | null>(null);
  const read = SORTS.find((option) => option.key === sort.key)?.read ?? ((item: Typed) => item.at);
  const shown = (mode === "all" ? [...typed] : typed.filter((item) => item.run.mode === mode)).sort(
    (a, b) => (sort.down ? read(b) - read(a) : read(a) - read(b)),
  );
  const order = (key: SortKey) =>
    setSort((now) => ({ key, down: now.key === key ? !now.down : true }));
  const header = (key: SortKey, label: string) => (
    <th
      scope="col"
      aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : "none"}
    >
      <button type="button" className={styles.sort} onClick={() => order(key)}>
        {label}
        <i className={styles.sortMark} aria-hidden="true">
          {sort.key === key ? (sort.down ? "▼" : "▲") : ""}
        </i>
      </button>
    </th>
  );
  return (
    <section id="runs" className={styles.runs} aria-labelledby="runs-title">
      <div className={styles.runsHead}>
        <div className={page.sectionText}>
          <span className={page.number}>{String(at("runs") + 1).padStart(2, "0")}</span>
          <h2 id="runs-title" className={page.sectionTitle}>
            Every run
          </h2>
        </div>
        <div className={menu.choice} role="radiogroup" aria-label="Show">
          {(["all", "flow", "code", "drill", "learn"] as const).map((option) => (
            // biome-ignore lint/a11y/useSemanticElements: a button group reads better here than native radios
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={mode === option}
              className={mode === option ? menu.choiceOn : menu.choiceOff}
              onClick={() => {
                setMode(option);
                setLimit(PAGE);
              }}
            >
              {option === "all" ? "Everything" : cap(option)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={styles.export}
          disabled={shown.length === 0}
          onClick={() => download("peckless-runs.csv", toCsv(shown))}
        >
          Export CSV
        </button>
      </div>
      {shown.length > 0 && (
        <>
          <label className={styles.mobileSort}>
            Sort runs
            <select
              value={`${sort.key}:${sort.down ? "desc" : "asc"}`}
              onChange={(event) => {
                const [key, direction] = event.target.value.split(":");
                const option = SORTS.find((item) => item.key === key);
                if (option) setSort({ key: option.key, down: direction === "desc" });
              }}
            >
              {SORTS.flatMap((option) =>
                ["desc", "asc"].map((direction) => (
                  <option key={option.key + direction} value={`${option.key}:${direction}`}>
                    {option.key === "when"
                      ? direction === "desc"
                        ? "newest first"
                        : "oldest first"
                      : `${option.label}, ${direction === "desc" ? "highest" : "lowest"} first`}
                  </option>
                )),
              )}
            </select>
          </label>
          <ul className={styles.mobileRuns} aria-label="Run history">
            {shown.slice(0, limit).map((item) => {
              const id = item.run.finishedAt + item.run.mode;
              const chars = item.s.chars;
              return (
                <li key={id} className={styles.mobileRun}>
                  <details
                    onToggle={(event) => {
                      if (event.currentTarget.open) setOpen(id);
                    }}
                  >
                    <summary>
                      <b>
                        {round(item.s.wpm ?? 0)}
                        <small> wpm</small>
                      </b>
                      <span>
                        {cap(item.run.mode)}
                        {item.s.durationMs ? ` · ${item.s.durationMs / 1000} s` : ""}
                      </span>
                      <time dateTime={item.run.finishedAt}>
                        {new Date(item.at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </time>
                    </summary>
                    <dl>
                      <div>
                        <dt>When</dt>
                        <dd>{new Date(item.at).toLocaleString()}</dd>
                      </div>
                      <div>
                        <dt>Raw</dt>
                        <dd>{item.s.rawWpm === undefined ? "none" : round(item.s.rawWpm)}</dd>
                      </div>
                      <div>
                        <dt>First try</dt>
                        <dd>
                          {typeof item.s.firstAttemptAccuracy === "number"
                            ? percent(item.s.firstAttemptAccuracy, 1)
                            : "none"}
                        </dd>
                      </div>
                      <div>
                        <dt>Consistency</dt>
                        <dd>
                          {typeof item.s.consistency === "number"
                            ? `${round(item.s.consistency)}%`
                            : "none"}
                        </dd>
                      </div>
                      <div>
                        <dt>Right / wrong / extra / skipped</dt>
                        <dd>
                          {chars
                            ? `${chars.correct}/${chars.incorrect}/${chars.extra}/${chars.missed}`
                            : "none"}
                        </dd>
                      </div>
                    </dl>
                    {open === id && item.s.perSecond && (
                      <RunChart series={item.s.perSecond} small />
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {shown.length === 0 ? (
        <p className={page.lead}>Nothing here yet.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {header("when", "when")}
                <th scope="col">mode</th>
                {header("wpm", "wpm")}
                {header("raw", "raw")}
                {header("accuracy", "first try")}
                {header("consistency", "consistency")}
                <th scope="col" title="right / wrong / extra / skipped">
                  characters
                </th>
                <th scope="col">
                  <span className={styles.hidden}>Chart</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((item) => {
                const id = item.run.finishedAt + item.run.mode;
                const chars = item.s.chars;
                const series = item.s.perSecond;
                return (
                  <Fragment key={id}>
                    <tr>
                      <td>
                        <time dateTime={item.run.finishedAt}>
                          {new Date(item.at).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </time>
                      </td>
                      <td>
                        <span className={menu.tag}>{item.run.mode}</span>
                        {item.s.durationMs ? (
                          <small className={styles.length}>{item.s.durationMs / 1000} s</small>
                        ) : null}
                      </td>
                      <td>
                        <b>{round(item.s.wpm ?? 0)}</b>
                      </td>
                      <td>{item.s.rawWpm === undefined ? "" : round(item.s.rawWpm)}</td>
                      <td>
                        {typeof item.s.firstAttemptAccuracy === "number"
                          ? percent(item.s.firstAttemptAccuracy, 1)
                          : ""}
                      </td>
                      <td>
                        {typeof item.s.consistency === "number"
                          ? `${round(item.s.consistency)}%`
                          : ""}
                      </td>
                      <td className={styles.charCell}>
                        {chars
                          ? `${chars.correct}/${chars.incorrect}/${chars.extra}/${chars.missed}`
                          : ""}
                      </td>
                      <td>
                        {series && series.wpm.length >= 2 && (
                          <button
                            type="button"
                            className={styles.expand}
                            aria-expanded={open === id}
                            aria-label="Show this run second by second"
                            onClick={() => setOpen(open === id ? null : id)}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M3 17l5-6 4 3 4-7 5 5" />
                            </svg>
                          </button>
                        )}
                      </td>
                    </tr>
                    {open === id && series && (
                      <tr className={styles.chartRow}>
                        <td colSpan={8}>
                          <RunChart series={series} small />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {shown.length > limit && (
        <button type="button" className={styles.more} onClick={() => setLimit(limit + PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more
        </button>
      )}
    </section>
  );
}

/** The phone app's tabs, each a part of this page (phone/PhoneApp.tsx). */
export type PhoneTab = "today" | "progress" | "weak" | "runs";

export function StatsPage({
  onPractice,
  tab,
  lead,
}: {
  /** Starts a drill on the given words. */
  onPractice?: (words: ReadonlyArray<string>) => void;
  /** Shows only one tab's sections, without the long page around them. */
  tab?: PhoneTab;
  /** Goes first in the tab's first pane (Today's keyboard card). */
  lead?: ReactNode;
} = {}) {
  const { runs, failed, account } = useRuns();
  const chosenTarget = usePrefs().targetWpm;
  const now = Date.now();
  const profile = loadProfile();
  const typed = useMemo(() => {
    let practiced = 0;
    return (
      [...(runs ?? [])]
        .map((run) => ({ run, at: new Date(run.finishedAt).getTime(), s: run.summary as Summary }))
        // A Learn screen where you find one key is not a run worth measuring.
        .filter((item) => isMeasurable(item.s))
        .sort((a, b) => a.at - b.at)
        .map((item) => {
          practiced += (item.s.elapsedMs ?? 0) / 60_000;
          return { ...item, practiced };
        })
    );
  }, [runs]);
  const [range, setRange] = useState<RangeId>("all");
  const [chosen, setChosen] = useState<number | null>(null);
  const length = chosen ?? usualLength(typed);
  // The same rule as Drill's target, but from every run on the account.
  const target =
    chosenTarget ??
    autoTargetWpm(
      typed.filter((item) => isFlow(item) && lengthOf(item) === 30).map((item) => item.s.wpm ?? 0),
    );
  const ranged = inRange(typed, range, now);
  const flow = ranged.filter((item) => isFlow(item) && lengthOf(item) === length);
  const rangeLabel = RANGES.find((option) => option.id === range)?.label ?? "all time";
  const firstDay = typed[0]?.at ?? now;
  const days = Math.min(
    365,
    RANGES.find((option) => option.id === range)?.days ??
      Math.max(14, Math.ceil((now - firstDay) / 86_400_000) + 1),
  );
  const subtitle = failed
    ? "Your runs could not be loaded. Check your connection and open this again."
    : !account
      ? "This visit only. Sign in and every run is kept, on any device."
      : !settings().keepAll
        ? "Complete history is off in your account, so new runs are not being added."
        : "How you type, why, and what to practise next.";
  const filters = (
    <>
      <div className={styles.filters} role="radiogroup" aria-label="Range">
        {RANGES.map((option) => (
          // biome-ignore lint/a11y/useSemanticElements: a button group reads better here than native radios
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={range === option.id}
            className={range === option.id ? menu.choiceOn : menu.choiceOff}
            onClick={() => setRange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className={styles.filterNote}>
        Speed from {length} s Flow runs. Keys, pairs, words and habits are all time.
      </p>
    </>
  );
  const overview = (
    <Numbers
      all={typed}
      ranged={ranged}
      flow={flow}
      length={length}
      rangeLabel={rangeLabel === "all time" ? "all time" : `in the last ${rangeLabel}`}
      now={now}
      onLength={setChosen}
    >
      {flow.length >= 5 && (
        <NextGains
          gains={nextGains(
            ranged,
            profile,
            now,
            median(flow.slice(-10).map((item) => item.s.wpm ?? 0)) ?? 0,
          )}
          wpm={median(flow.slice(-10).map((item) => item.s.wpm ?? 0)) ?? 0}
        />
      )}
    </Numbers>
  );
  const sections = {
    week: <Week typed={typed} now={now} length={length} />,
    touch: <Touch typed={typed} flow={flow} length={length} />,
    progress: <Progress flow={flow} target={target} length={length} />,
    race: <ThenAndNow flow={flow} length={length} />,
    records: <RecordsSection flow={flow} ranged={ranged} length={length} now={now} />,
    spread: <Spread flow={flow} length={length} />,
    activity: <Activity all={typed} ranged={ranged} flow={flow} days={days} now={now} />,
    tradeoff: <Tradeoff flow={flow} />,
    rhythm: <Rhythm typed={ranged} />,
    habits: <Habits />,
    pairs: <Pairs profile={profile} now={now} />,
    slips: <Slips typed={ranged} />,
    words: <ProblemWords typed={typed} onPractice={onPractice} />,
    timing: <Timing flow={flow} />,
    stamina: <Stamina flow={flow} />,
    keys: <Keys profile={profile} target={target} now={now} />,
    runs: <Runs typed={ranged} />,
  } satisfies Partial<Record<Id, ReactNode>>;
  type SectionId = keyof typeof sections;
  if (tab) {
    // Two panes on a wide screen, one after the other on a narrow one: the
    // summary and controls first, the detail beside them, the way Apple
    // splits Mail on the Duo's inner display.
    const panes: Record<PhoneTab, readonly [ReadonlyArray<SectionId>, ReadonlyArray<SectionId>]> = {
      today: [[], ["week"]],
      progress: [
        ["records", "progress", "race"],
        ["activity", "spread", "timing", "stamina"],
      ],
      weak: [
        ["keys", "pairs", "words"],
        ["habits", "slips", "rhythm", "tradeoff"],
      ],
      runs: [["touch"], ["runs"]],
    };
    const [first, second] = panes[tab];
    return (
      <div className={styles.phoneTab} data-phone-tab={tab}>
        <div className={styles.pane}>
          {lead}
          {failed || !account ? <p className={styles.phoneNote}>{subtitle}</p> : null}
          {tab === "today" ? overview : filters}
          {first.map((id) => (
            <Fragment key={id}>{sections[id]}</Fragment>
          ))}
        </div>
        <div className={styles.pane}>
          {second.map((id) => (
            <Fragment key={id}>{sections[id]}</Fragment>
          ))}
        </div>
      </div>
    );
  }

  return (
    <Page title="Stats" subtitle={subtitle} sections={SECTIONS}>
      {filters}
      {overview}
      {sections.week}
      {sections.touch}
      {sections.progress}
      {sections.race}
      {sections.records}
      {sections.spread}
      {sections.activity}
      {sections.tradeoff}
      {sections.rhythm}
      {sections.habits}
      {sections.pairs}
      {sections.slips}
      {sections.words}
      {sections.timing}
      {sections.stamina}
      {sections.keys}
      {sections.runs}
    </Page>
  );
}
