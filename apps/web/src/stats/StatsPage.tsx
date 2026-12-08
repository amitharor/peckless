import {
  calibration,
  calibrationError,
  dayOf,
  ERROR_HELP,
  type ErrorKind,
  estimate,
  FINGER_ORDER,
  factors,
  type Group,
  handsBreakdown,
  learningCurve,
  linearFit,
  MIN_PAIRS_FOR_FINGERS,
  MODEL_READY,
  MODEL_READY_WITH_PRIOR,
  median,
  medianInterval,
  modelQuality,
  quantile,
  type SkillProfile,
  stamina,
  streaks,
  timeOfDay,
  warmUp,
} from "@peckless/core";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react";
import { fetchRuns, getState, type Run, runsThisVisit, settings } from "../account/vault.js";
import menu from "../menu/Menu.module.css";
import { Page, Section } from "../page/Page.js";
import { GAP_BIN_MS, GAP_BINS } from "../practice/clock.js";
import { fingersOf } from "../practice/fingers.js";
import { loadModel } from "../practice/model.js";
import { loadProfile } from "../practice/profile.js";
import { targetWpm } from "../practice/target.js";
import page from "../settings/Settings.module.css";
import {
  type Bar,
  Bars,
  Calendar,
  CalibrationPlot,
  Columns,
  PairGrid,
  ProgressChart,
  Scatter,
  Spark,
} from "./charts.js";
import { FingerKeyboard, KeySpeeds, keySpeeds } from "./KeySpeeds.js";
import styles from "./Stats.module.css";

/**
 * Stats: a report on how you type. Every section opens with what the data
 * says as one sentence with its numbers, then what to do about it, then
 * the evidence. Findings that could be noise come with how sure they are,
 * and sections without enough data say how much more they need.
 * See docs/ml.md for the model, the curve and the statistics.
 */

interface Summary {
  readonly wpm?: number;
  readonly rawWpm?: number;
  readonly elapsedMs?: number;
  readonly firstAttemptAccuracy?: number | null;
  readonly positionsAttempted?: number;
  readonly comparable?: boolean;
  readonly errorKinds?: Partial<Record<ErrorKind, number>>;
  readonly thirds?: readonly [number, number, number] | null;
  readonly peakWpm?: number | null;
  readonly evenness?: number | null;
  readonly gaps?: ReadonlyArray<number>;
}

interface Typed {
  readonly run: Run;
  readonly at: number;
  readonly s: Summary;
  /** Total practice minutes, every mode, when this run ended. */
  readonly practiced: number;
}

const SECTIONS = [
  { id: "overview", title: "Overview" },
  { id: "hands", title: "Your hands" },
  { id: "progress", title: "Progress" },
  { id: "tradeoff", title: "Speed and accuracy" },
  { id: "rhythm", title: "Rhythm" },
  { id: "habits", title: "What slows you" },
  { id: "pairs", title: "Letter pairs" },
  { id: "fingers", title: "Fingers" },
  { id: "slips", title: "Slips" },
  { id: "timing", title: "When you're fastest" },
  { id: "stamina", title: "Stamina" },
  { id: "keys", title: "Key speeds" },
  { id: "runs", title: "Every run" },
] as const;

type Id = (typeof SECTIONS)[number]["id"];
const at = (id: Id) => SECTIONS.findIndex((section) => section.id === id);

const PAGE = 25;
const percent = (value: number, places = 0) => `${(value * 100).toFixed(places)}%`;
const round = (value: number) => Math.round(value);
const signed = (value: number, digits = 0) =>
  `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;
const cap = (text: string) => (text[0]?.toUpperCase() ?? "") + text.slice(1);
const css = (vars: Record<string, number | string>) => vars as CSSProperties;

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

function Needs({ children }: { children: ReactNode }) {
  return <p className={styles.needs}>{children}</p>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className={styles.empty}>{children}</div>;
}

/** Numbers in a row on one surface, each with a line of context. */
function Strip({
  cells,
}: {
  cells: ReadonlyArray<{ label: string; value: ReactNode; note?: ReactNode; spark?: ReactNode }>;
}) {
  return (
    <dl className={styles.strip} style={css({ "--cells": cells.length })}>
      {cells.map((cell) => (
        <div key={cell.label}>
          <dt>{cell.label}</dt>
          <dd>{cell.value}</dd>
          {cell.note && <dd className={styles.stripNote}>{cell.note}</dd>}
          {cell.spark}
        </div>
      ))}
    </dl>
  );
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
  const { fingers } = handsBreakdown(profile, now);
  const known = fingers.filter((finger) => finger.wpm !== null && finger.attempts >= 20);
  const keys = known.reduce((sum, finger) => sum + finger.attempts, 0);
  if (known.length >= 6 && keys > 0) {
    const ms = (finger: Group) => 12_000 / (finger.wpm ?? 1);
    const time = known.reduce((sum, finger) => sum + finger.attempts * ms(finger), 0);
    const average = time / keys;
    const slowest = [...known].sort((a, b) => ms(b) - ms(a))[0];
    if (slowest && ms(slowest) > average) {
      const better = time - slowest.attempts * (ms(slowest) - average);
      gains.push({
        what: `Your ${slowest.name} at your average`,
        gain: wpm * (time / better) - wpm,
        how: "A few Drills on that finger's keys.",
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
        <span>where your next wpm are, one change at a time</span>
        <span>from {round(wpm)} wpm</span>
      </figcaption>
      <ol className={styles.gainList}>
        {gains.map((item) => (
          <li key={item.what} className={styles.gain}>
            <b className={styles.gainValue}>+{item.gain.toFixed(1)}</b>
            <span className={styles.gainWhat}>{item.what}</span>
            <i className={styles.gainBar} style={css({ "--share": item.gain / top })} />
            <small className={styles.gainHow}>{item.how}</small>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Overview({
  typed,
  flow,
  profile,
  now,
}: {
  typed: Typed[];
  flow: Typed[];
  profile: SkillProfile;
  now: number;
}) {
  const speeds = flow.map((item) => item.s.wpm ?? 0);
  const recent = speeds.slice(-10);
  const first = speeds.slice(0, 10);
  const typical = medianInterval(recent);
  const change = speeds.length >= 15 ? (median(recent) ?? 0) - (median(first) ?? 0) : null;
  const accuracy = flow
    .map((item) => item.s.firstAttemptAccuracy)
    .filter((value): value is number => typeof value === "number");
  const recentAccuracy = median(accuracy.slice(-10));
  const spread =
    recent.length >= 5 ? ((quantile(recent, 0.9) ?? 0) - (quantile(recent, 0.1) ?? 0)) / 2 : null;
  const peak = Math.max(0, ...typed.map((item) => item.s.peakWpm ?? 0));
  const evenness = typed
    .map((item) => item.s.evenness)
    .filter((value): value is number => typeof value === "number");
  const streak = streaks(
    typed.map((item) => item.at),
    now,
  );
  const minutes = typed.at(-1)?.practiced ?? 0;
  const keys = typed.reduce((sum, item) => sum + (item.s.positionsAttempted ?? 0), 0);
  const byDay = new Map<string, number>();
  for (const item of typed) {
    const day = dayOf(item.at);
    byDay.set(day, (byDay.get(day) ?? 0) + (item.s.elapsedMs ?? 0) / 60_000);
  }

  return (
    <section id="overview" className={styles.overview} aria-labelledby="overview-title">
      <h2 id="overview-title" className={styles.hidden}>
        Overview
      </h2>
      <div className={styles.hero}>
        <p className={styles.heroNumber}>
          {typical ? round(typical.median) : speeds.length ? round(speeds.at(-1) ?? 0) : "–"}
          <span className={styles.heroUnit}>wpm</span>
        </p>
        <div className={styles.heroText}>
          {typical ? (
            <p className={page.statement}>
              Your typical Flow speed is <b>{round(typical.median)} wpm</b>, give or take{" "}
              <b>{Math.max(1, round((typical.high - typical.low) / 2))}</b>.
              {change !== null && (
                <>
                  {" "}
                  That's <b>{signed(change)}</b> since your first ten runs.
                </>
              )}
            </p>
          ) : (
            <Needs>
              Five Flow runs give a typical speed with a margin of error. You have {speeds.length}.
            </Needs>
          )}
          <p className={page.lead}>
            {typed.length.toLocaleString()} runs · {duration(minutes)} of practice ·{" "}
            {keys.toLocaleString()} keys · {streak.days} {streak.days === 1 ? "day" : "days"}
          </p>
        </div>
      </div>
      <Strip
        cells={[
          {
            label: "first try",
            value: recentAccuracy === null ? "n/a" : percent(recentAccuracy, 1),
            note: "median, last 10 Flow runs",
            spark: <Spark values={accuracy.slice(-20)} label="First try accuracy, last 20 runs" />,
          },
          {
            label: "consistency",
            value: spread === null ? "n/a" : `±${round(spread)}`,
            note: "wpm between your runs",
            spark: <Spark values={recent} label="Flow speed, last 10 runs" />,
          },
          {
            label: "peak burst",
            value: peak ? round(peak) : "n/a",
            note: "fastest 5 seconds",
          },
          {
            label: "rhythm",
            value: evenness.length ? percent(median(evenness.slice(-10)) ?? 0) : "n/a",
            note: "evenness between keys",
            spark: <Spark values={evenness.slice(-20)} label="Rhythm, last 20 runs" />,
          },
          {
            label: "streak",
            value: `${streak.current} ${streak.current === 1 ? "day" : "days"}`,
            note: `longest ${streak.longest}`,
          },
        ]}
      />
      {typical && (
        <NextGains gains={nextGains(typed, profile, now, typical.median)} wpm={typical.median} />
      )}
      <figure className={styles.calendarFigure}>
        <figcaption className={page.previewLabel}>
          <span>practice, last 26 weeks</span>
          <span className={styles.legend}>
            less
            {[0, 1, 2, 3, 4].map((level) => (
              <i key={level} className={styles.legendBox} data-level={level} />
            ))}
            more
          </span>
        </figcaption>
        <Calendar minutesByDay={byDay} now={now} weeks={26} />
      </figure>
    </section>
  );
}

const FINGER_NAMES = FINGER_ORDER.map((name) => name.replace(" finger", ""));

function Hands({ profile, typed }: { profile: SkillProfile; typed: Typed[] }) {
  const read = fingersOf(profile);
  const pairs = Object.keys(profile.pairs).length;
  const mirror = typed.reduce((sum, item) => sum + (item.s.errorKinds?.hand ?? 0), 0);
  const slips = typed.reduce(
    (sum, item) => sum + Object.values(item.s.errorKinds ?? {}).reduce((a, b) => a + (b ?? 0), 0),
    0,
  );
  const pinkyText = (side: "left" | "right") => {
    const used = read?.pinkies[side];
    return used === null || used === undefined ? "n/a" : used ? "used" : "not used";
  };
  const byFinger = new Map<number, string[]>();
  for (const move of read?.moved ?? []) {
    byFinger.set(move.to, [...(byFinger.get(move.to) ?? []), move.key]);
  }
  const takeovers = [...byFinger].map(
    ([finger, keys]) => `your ${FINGER_NAMES[finger]} also types ${keys.join(", ")}`,
  );

  let statement: ReactNode;
  if (!read) {
    statement = (
      <Needs>
        This reads which fingers you really use from how long each pair of letters takes. It needs
        about {MIN_PAIRS_FOR_FINGERS} pairs typed five times each; you have{" "}
        {Math.min(pairs, MIN_PAIRS_FOR_FINGERS)} or fewer.
      </Needs>
    );
  } else if (read.verdict === "touch") {
    statement = (
      <p className={page.statement}>
        You type like a <b>touch typist</b>: all <b>{read.fingersUsed}</b> fingers, each on its own
        keys.
      </p>
    );
  } else {
    statement = (
      <p className={page.statement}>
        Your timing says you type with about <b>{read.fingersUsed} fingers</b>
        {read.pinkies.left === false || read.pinkies.right === false ? (
          <>
            , and your <b>pinkies sit out</b>
          </>
        ) : null}
        .
      </p>
    );
  }
  return (
    <Section
      index={at("hands")}
      id="hands"
      title="Your hands"
      wide
      lead={
        <>
          {statement}
          {read && (
            <p className={page.lead}>
              {read.verdict === "touch"
                ? `When one finger has to type two keys in a row, you're ${read.sameFingerCost.toFixed(1)} times slower, exactly the pattern of fingers that each own their keys.`
                : `${cap(takeovers.slice(0, 3).join("; "))}. Every other Drill now retrains those keys, so watch this map fill back in.`}{" "}
              Nothing watches your hands: a finger can't press two keys at once, so the pairs that
              are slow give away which keys share a finger.
              {slips >= 30 &&
                ` ${percent(mirror / slips)} of your slips hit the same key on the other hand, a slip touch typists make.`}
            </p>
          )}
        </>
      }
      preview={
        read ? (
          <div className={styles.stack}>
            <div className={styles.surface}>
              <FingerKeyboard read={read} />
              <ul className={styles.fingerLegend}>
                {(["index", "middle", "ring", "pinky"] as const).map((kind) => (
                  <li key={kind}>
                    <i className={styles.fingerSwatch} data-finger={kind} /> {kind}
                  </li>
                ))}
                <li>
                  <i className={styles.fingerSwatch} data-finger="moved" /> typed by another finger
                </li>
              </ul>
            </div>
            <Strip
              cells={[
                { label: "fingers", value: read.fingersUsed, note: "of 8, from timing" },
                { label: "left pinky", value: pinkyText("left"), note: "a, q, z" },
                { label: "right pinky", value: pinkyText("right"), note: "p, ;, /" },
                { label: "letter pairs", value: read.pairs, note: "timed 5 times or more" },
              ]}
            />
          </div>
        ) : (
          <Empty>Your keyboard, by the finger that types each key, appears here.</Empty>
        )
      }
    />
  );
}

function Progress({ typed, flow, target }: { typed: Typed[]; flow: Typed[]; target: number }) {
  const points = flow.map((item) => ({ minutes: item.practiced, wpm: item.s.wpm ?? 0 }));
  const curve = learningCurve(points, target);
  const usable = curve && curve.fit >= 0.25 ? curve : null;
  const last = points.at(-1)?.minutes ?? 0;
  const intercept = usable ? Math.log(usable.now) - usable.exponent * Math.log(last) : 0;
  const curveAt = (minutes: number) =>
    Math.exp(intercept + (usable?.exponent ?? 0) * Math.log(minutes));
  // How fast you are improving right now: the slope of the curve, per hour.
  const perHour = usable ? usable.exponent * (usable.now / Math.max(1, last)) * 60 : null;
  const best = [...flow].sort((a, b) => (b.s.wpm ?? 0) - (a.s.wpm ?? 0))[0];
  const cleanest = [...flow]
    .filter((item) => (item.s.wpm ?? 0) >= (median(flow.map((each) => each.s.wpm ?? 0)) ?? 0))
    .sort((a, b) => (b.s.firstAttemptAccuracy ?? 0) - (a.s.firstAttemptAccuracy ?? 0))[0];
  const byDay = new Map<string, number>();
  for (const item of typed) {
    byDay.set(dayOf(item.at), (byDay.get(dayOf(item.at)) ?? 0) + (item.s.elapsedMs ?? 0) / 60_000);
  }
  const busiest = [...byDay].sort((a, b) => b[1] - a[1])[0];
  const date = (time: number) =>
    new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  let statement: ReactNode;
  if (!curve) {
    statement = (
      <Needs>
        The forecast needs {8 - Math.min(points.length, 8)} more Flow runs. It fits a curve to how
        your speed grows with practice time.
      </Needs>
    );
  } else if (!usable) {
    statement = (
      <Needs>
        Your Flow runs vary too much from one to the next for a forecast yet. It firms up as the
        runs pile up.
      </Needs>
    );
  } else if (usable.minutesTo === 0) {
    statement = (
      <p className={page.statement}>
        You're past your <b>{target} wpm</b> target. Raise it in Settings to keep the drills
        pushing.
      </p>
    );
  } else if (usable.minutesTo === null) {
    statement = (
      <p className={page.statement}>
        Your speed has <b>levelled off</b>. More of the same won't move it much; drill your slowest
        keys and pairs instead.
      </p>
    );
  } else {
    statement = (
      <p className={page.statement}>
        At your rate you reach <b>{target} wpm</b> after about{" "}
        <b>{usable.minutesTo < 10 ? "a few more runs" : duration(usable.minutesTo)}</b> of practice.
        Right now each hour adds <b>{(perHour ?? 0).toFixed(1)} wpm</b>.
      </p>
    );
  }
  return (
    <Section
      index={at("progress")}
      id="progress"
      title="Progress"
      wide
      lead={
        <>
          {statement}
          <p className={page.lead}>
            {usable
              ? `Speed grows as practice time to the power ${usable.exponent.toFixed(2)}, the power law of practice, and the curve explains ${percent(usable.fit)} of the spread between your runs. Gains slowing down is how skill works, not a plateau. The dashed line is where the curve goes next.`
              : "Each dot is one 30 second Flow run, placed by how much you had practised when you typed it."}
          </p>
        </>
      }
      preview={
        points.length >= 2 ? (
          <div className={styles.split}>
            <figure className={styles.surface}>
              <ProgressChart
                runs={points}
                target={target}
                curve={
                  usable
                    ? { exponent: usable.exponent, at: curveAt, minutesTo: usable.minutesTo }
                    : null
                }
              />
            </figure>
            <dl className={styles.records}>
              <div className={styles.record}>
                <dt>Best run</dt>
                <dd>
                  <b>{round(best?.s.wpm ?? 0)} wpm</b> {best && date(best.at)}
                </dd>
              </div>
              <div className={styles.record}>
                <dt>Cleanest fast run</dt>
                <dd>
                  <b>{percent(cleanest?.s.firstAttemptAccuracy ?? 0, 1)}</b> at{" "}
                  {round(cleanest?.s.wpm ?? 0)} wpm
                </dd>
              </div>
              <div className={styles.record}>
                <dt>Biggest day</dt>
                <dd>
                  <b>{duration(busiest?.[1] ?? 0)}</b>{" "}
                  {busiest && date(new Date(`${busiest[0]}T12:00`).getTime())}
                </dd>
              </div>
              <div className={styles.record}>
                <dt>Raw speed</dt>
                <dd>
                  <b>{round(median(flow.slice(-10).map((item) => item.s.rawWpm ?? 0)) ?? 0)} wpm</b>{" "}
                  counting slips
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <Empty>Your speed appears here after two Flow runs.</Empty>
        )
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
  const costs = enough && fit.r < -0.3;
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
              ) : fit.r > 0.3 ? (
                <>
                  Your faster runs are also your <b>cleaner</b> ones (r = {fit.r.toFixed(2)}): speed
                  comes from flow, not from rushing.
                </>
              ) : (
                <>
                  Going faster <b>doesn't cost you accuracy</b>: the two barely move together (r ={" "}
                  {fit.r.toFixed(2)}).
                </>
              )}
            </p>
            <p className={page.lead}>
              {fit.r > 0.3
                ? "When you're in rhythm, everything works at once. Runs that go badly go badly on both counts, so a calm start matters more than a fast one."
                : costs
                  ? "You're trading accuracy for speed. Slow down until slips are rare, then let speed come back; fixing a slip costs more time than typing carefully."
                  : "You can push the pace. Raise your target speed and let Drill lean on speed rather than errors."}{" "}
              Your floor is {round(floor ?? 0)} and your ceiling {round(ceiling ?? 0)} wpm; closing
              that gap is the quickest gain you have.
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
              Your typical gap between keys is about {round(medianMs)} ms,{" "}
              {(1000 / medianMs).toFixed(1)} keys a second. Fast typists aren't fast everywhere;
              they just never stop. Read a word ahead, and turn on the beat in Settings to smooth
              out the pauses. Rhythm across your last runs:{" "}
              {evenness.length ? percent(median(evenness.slice(-10)) ?? 0) : "n/a"} even.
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
  const bySlip = [...found].sort((a, b) => b.slipOdds - a.slipOdds);
  const byTime = [...found].sort((a, b) => b.timeFactor - a.timeFactor);
  const worstSlip = bySlip[0];
  const worstTime = byTime[0];
  const notable = (value: number) => Math.abs(Math.log(value)) > Math.log(1.1);
  const rows = [...found]
    .filter((factor) => notable(factor.slipOdds) || notable(factor.timeFactor))
    .sort(
      (a, b) => Math.max(b.slipOdds, b.timeFactor ** 3) - Math.max(a.slipOdds, a.timeFactor ** 3),
    );
  const scale = (value: number) => Math.min(1, Math.abs(Math.log(value)) / Math.log(4));
  const points = calibration(model);
  const error = calibrationError(model);
  // A model that started from other typists' prior needs less of your own typing.
  const needed = model.anchor ? MODEL_READY_WITH_PRIOR : MODEL_READY;

  let statement: ReactNode = "No habit stands out: your typing is even across the board.";
  if (
    worstSlip &&
    worstTime &&
    worstSlip.id === worstTime.id &&
    worstSlip.slipOdds > 1.1 &&
    worstTime.timeFactor > 1.05
  ) {
    statement = (
      <>
        On {worstSlip.label}, a slip is <b>{worstSlip.slipOdds.toFixed(1)} times</b> as likely and
        keys take <b>{worstTime.timeFactor.toFixed(2)} times</b> as long.
      </>
    );
  } else if (worstSlip && worstTime && (worstSlip.slipOdds > 1.1 || worstTime.timeFactor > 1.05)) {
    statement = (
      <>
        {worstSlip.slipOdds > 1.1 && (
          <>
            A slip is <b>{worstSlip.slipOdds.toFixed(1)} times</b> as likely on {worstSlip.label}.{" "}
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
              A model of your typing weighs every habit against all the others at once, so each one
              is its own effect. It learns in this browser after every run and is tested on each key
              before it learns from it. When no single key stands out, Drill uses it to pick words
              full of these habits.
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
                  value: `${signed(Math.max(0, quality.slipLift) * 100, 0)}%`,
                  note: "better than your average",
                },
                {
                  label: "timing",
                  value: `${signed(Math.max(0, quality.timeLift) * 100, 0)}%`,
                  note: "better than your average",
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
                  <span>
                    <i className={styles.swatchSlip} aria-hidden="true" /> chance of a slip
                  </span>
                  <span>
                    <i className={styles.swatchTime} aria-hidden="true" /> time per key
                  </span>
                </figcaption>
                {rows.length === 0 ? (
                  <p className={styles.caption}>
                    No habit changes your slips or speed by more than 10%.
                  </p>
                ) : (
                  <ul className={styles.factors}>
                    {rows.slice(0, 7).map((factor) => (
                      <li key={factor.id}>
                        <span className={styles.factorName}>{cap(factor.label)}</span>
                        {(
                          [
                            ["slip", factor.slipOdds, `${factor.slipOdds.toFixed(1)}×`],
                            ["time", factor.timeFactor, `${factor.timeFactor.toFixed(2)}×`],
                          ] as const
                        ).map(([kind, value, text]) => (
                          <span
                            key={kind}
                            className={styles.factorBar}
                            data-kind={kind}
                            data-side={value >= 1 ? "worse" : "better"}
                            style={css({ "--size": scale(value) })}
                          >
                            <i className={styles.factorFill} aria-hidden="true" />
                            <b className={styles.factorValue}>{text}</b>
                          </span>
                        ))}
                      </li>
                    ))}
                  </ul>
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
            <span
              className={styles.progress}
              style={css({ "--done": Math.min(1, quality.keystrokes / needed) })}
            />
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
              Speed lives between keys, not on them. The grid shows every pair among your{" "}
              {letters.length} most used letters: darker is slower against your typical{" "}
              {round(typical)} ms, crossed slips often. Drill picks from the darkest cells.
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
          <div className={styles.split}>
            <figure className={styles.surface}>
              <figcaption className={page.previewLabel}>
                <span>first letter down, second across</span>
                <span>darker is slower</span>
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

function Fingers({ profile, target, now }: { profile: SkillProfile; target: number; now: number }) {
  const { fingers, hands, rows } = handsBreakdown(profile, now);
  const known = fingers.filter((finger) => finger.wpm !== null && finger.attempts >= 20);
  const slowest = [...known].sort((a, b) => (a.wpm ?? 0) - (b.wpm ?? 0))[0];
  const sloppiest = [...known].sort((a, b) => (b.errorRate ?? 0) - (a.errorRate ?? 0))[0];
  const top = Math.max(target, ...known.map((finger) => finger.wpm ?? 0));
  const bars = (hand: ReadonlyArray<Group>): Bar[] =>
    hand.map((finger) => ({
      key: finger.name,
      label: cap(finger.name.replace(/^(left|right) /, "").replace(" finger", "")),
      share: finger.wpm === null ? 0 : finger.wpm / top,
      value: finger.wpm === null ? "n/a" : String(Math.round(finger.wpm)),
      note: finger.errorRate === null ? "" : percent(finger.errorRate),
      marked: finger === slowest,
    }));
  const byRow = (name: string) => rows.find((item) => item.name === name);
  const [left, right] = hands;
  const load =
    left && right && left.attempts + right.attempts > 0
      ? left.attempts / (left.attempts + right.attempts)
      : null;
  return (
    <Section
      index={at("fingers")}
      id="fingers"
      title="Fingers"
      lead={
        known.length >= 4 && slowest && sloppiest ? (
          <>
            <p className={page.statement}>
              Your <b>{slowest.name}</b> is the slowest at {Math.round(slowest.wpm ?? 0)} wpm.
              {sloppiest !== slowest &&
                ` Your ${sloppiest.name} slips most, on ${percent(sloppiest.errorRate ?? 0)} of first tries.`}
            </p>
            <p className={page.lead}>
              Top row {Math.round(byRow("top")?.wpm ?? 0)}, home{" "}
              {Math.round(byRow("home")?.wpm ?? 0)}, bottom {Math.round(byRow("bottom")?.wpm ?? 0)}{" "}
              wpm.
              {load !== null &&
                ` Your left hand types ${percent(load)} of letters at ${round(left?.wpm ?? 0)} wpm; your right ${round(right?.wpm ?? 0)}.`}{" "}
              A Drill aimed at one finger's keys helps more than more Flow.
            </p>
          </>
        ) : (
          <Needs>Each finger needs about 20 tries before its speed means anything.</Needs>
        )
      }
      preview={
        <figure className={styles.surface}>
          <figcaption className={page.previewLabel}>
            <span>wpm, then first try slips</span>
            <span>
              target <b>{target}</b> marked
            </span>
          </figcaption>
          <h3 className={styles.group}>Left hand</h3>
          <Bars
            bars={bars(fingers.slice(0, 4))}
            tone="yolk"
            target={target / top}
            label="Left hand"
          />
          <h3 className={styles.group}>Right hand</h3>
          <Bars
            bars={bars(fingers.slice(4))}
            tone="yolk"
            target={target / top}
            label="Right hand"
          />
        </figure>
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
  const peak = [...usable].sort((a, b) => (b.change ?? 0) - (a.change ?? 0))[0];
  const day = timeOfDay(runs);
  const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
  const maxChange = Math.max(1, ...usable.map((place) => place.change ?? 0));
  const dayTop = Math.max(1, ...day.parts.map((part) => part.wpm ?? 0));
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
                <>You're at full speed from your first run. </>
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
                : "Skip the warm up and go straight to what matters."}{" "}
              {day.verdict?.clear
                ? `We're 95% sure the difference is between ${round(day.verdict.low)} and ${round(day.verdict.high)} wpm.`
                : "A time of day is only called faster when the difference is bigger than the noise between your runs."}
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
              <span>average wpm by time of day</span>
            </figcaption>
            <Columns
              label="Speed by time of day"
              columns={day.parts.map((part) => ({
                key: part.id,
                name: (
                  <>
                    {part.label}
                    <small>{part.runs} runs</small>
                  </>
                ),
                share: part.wpm === null ? 0 : part.wpm / dayTop,
                value: part.wpm === null ? "" : String(round(part.wpm)),
                marked: day.verdict?.clear === true && day.best?.id === part.id,
              }))}
            />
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
              {Math.abs(change) < 0.03 ? (
                <b>holds steady</b>
              ) : (
                <>
                  {change < 0 ? "drops" : "climbs"} <b>{percent(Math.abs(change))}</b>
                </>
              )}
              .
            </p>
            <p className={page.lead}>
              {change < -0.03
                ? "Tension builds as a run goes on. Relax your shoulders and keep a steady beat instead of sprinting the start."
                : "You keep your pace once you're warmed up. The first seconds are slow for everyone, so they're left out."}
            </p>
          </>
        ) : (
          <Needs>
            Stamina needs {5 - thirds.length} more Flow runs, comparing the middle third of each run
            with its last.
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
  const known = [...keySpeeds(profile, target, now).values()];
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
            </p>
            <p className={page.lead}>
              Each key fills toward your target, so a pale patch is a slow part of a hand.
              {slowest?.sessions
                ? ` At your current rate ${slowest.key.toUpperCase()} gets there in about ${slowest.sessions} more ${slowest.sessions === 1 ? "session" : "sessions"}.`
                : ""}{" "}
              Drill picks the slow ones once your accuracy holds.
            </p>
          </>
        )
      }
      preview={
        known.length > 0 ? (
          <div className={styles.surface}>
            <KeySpeeds profile={profile} targetWpm={target} />
          </div>
        ) : (
          <Empty>Your keyboard fills in as you type.</Empty>
        )
      }
    />
  );
}

type Mode = "all" | "flow" | "code" | "drill" | "learn";

function Runs({ typed }: { typed: Typed[] }) {
  const [mode, setMode] = useState<Mode>("all");
  const [limit, setLimit] = useState(PAGE);
  const shown = [
    ...(mode === "all" ? typed : typed.filter((item) => item.run.mode === mode)),
  ].reverse();
  return (
    <section id="runs" className={styles.runs} aria-labelledby="runs-title">
      <div className={page.sectionText}>
        <span className={page.number}>{String(at("runs") + 1).padStart(2, "0")}</span>
        <h2 id="runs-title" className={page.sectionTitle}>
          Every run
        </h2>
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
      </div>
      {shown.length === 0 ? (
        <p className={page.lead}>Nothing here yet.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Mode</th>
                <th scope="col">wpm</th>
                <th scope="col">raw</th>
                <th scope="col">peak</th>
                <th scope="col">first try</th>
                <th scope="col">rhythm</th>
                <th scope="col">time</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((item) => (
                <tr key={item.run.finishedAt + item.run.mode}>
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
                  </td>
                  <td>
                    <b>{round(item.s.wpm ?? 0)}</b>
                  </td>
                  <td>{item.s.rawWpm === undefined ? "" : round(item.s.rawWpm)}</td>
                  <td>{typeof item.s.peakWpm === "number" ? round(item.s.peakWpm) : ""}</td>
                  <td>
                    {typeof item.s.firstAttemptAccuracy === "number"
                      ? percent(item.s.firstAttemptAccuracy, 1)
                      : ""}
                  </td>
                  <td>{typeof item.s.evenness === "number" ? percent(item.s.evenness) : ""}</td>
                  <td>{Math.round((item.s.elapsedMs ?? 0) / 1000)} s</td>
                </tr>
              ))}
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

export function StatsPage() {
  const { runs, failed, account } = useRuns();
  const target = targetWpm();
  const now = Date.now();
  const profile = loadProfile();
  const typed = useMemo(() => {
    let practiced = 0;
    return [...(runs ?? [])]
      .map((run) => ({ run, at: new Date(run.finishedAt).getTime(), s: run.summary as Summary }))
      .sort((a, b) => a.at - b.at)
      .map((item) => {
        practiced += (item.s.elapsedMs ?? 0) / 60_000;
        return { ...item, practiced };
      });
  }, [runs]);
  const flow = typed.filter(
    (item) => item.run.mode === "flow" && item.s.comparable !== false && (item.s.wpm ?? 0) > 0,
  );
  const subtitle = failed
    ? "Your runs could not be loaded. Check your connection and open this again."
    : !account
      ? "This visit only. Sign in and every run is kept, on any device."
      : !settings().keepAll
        ? "Complete history is off in your account, so new runs are not being added."
        : "How you type, why, and what to practise next.";
  return (
    <Page title="Stats" subtitle={subtitle} sections={SECTIONS}>
      <Overview typed={typed} flow={flow} profile={profile} now={now} />
      <Hands profile={profile} typed={typed} />
      <Progress typed={typed} flow={flow} target={target} />
      <Tradeoff flow={flow} />
      <Rhythm typed={typed} />
      <Habits />
      <Pairs profile={profile} now={now} />
      <Fingers profile={profile} target={target} now={now} />
      <Slips typed={typed} />
      <Timing flow={flow} />
      <Stamina flow={flow} />
      <Keys profile={profile} target={target} now={now} />
      <Runs typed={typed} />
    </Page>
  );
}
