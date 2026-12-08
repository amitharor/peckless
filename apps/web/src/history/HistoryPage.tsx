import {
  ERROR_HELP,
  type ErrorKind,
  factors,
  type Group,
  handsBreakdown,
  learningCurve,
  MODEL_READY,
  modelQuality,
  stamina,
} from "@peckless/core";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { fetchRuns, getState, type Run, runsThisVisit, settings } from "../account/vault.js";
import { KeySpeeds } from "../menu/KeySpeeds.js";
import menu from "../menu/Menu.module.css";
import { movingAverage, TrendChart, type TrendPoint } from "../menu/TrendChart.js";
import { Page, Section } from "../page/Page.js";
import { loadModel } from "../practice/model.js";
import { loadProfile } from "../practice/profile.js";
import { targetWpm } from "../practice/target.js";
import page from "../settings/Settings.module.css";
import styles from "./History.module.css";

/**
 * History as a report on how you type. Every section opens with what the
 * data says in one sentence, then what to do about it, then the evidence.
 * Sections with too little data say how much more they need instead of
 * guessing. See docs/ml.md for the model and the curve.
 */

interface Summary {
  readonly wpm?: number;
  readonly elapsedMs?: number;
  readonly firstAttemptAccuracy?: number | null;
  readonly positionsAttempted?: number;
  readonly comparable?: boolean;
  readonly errorKinds?: Partial<Record<ErrorKind, number>>;
  readonly thirds?: readonly [number, number, number] | null;
}

type Mode = "all" | "flow" | "code" | "drill" | "learn";

const SECTIONS = [
  { id: "overview", title: "So far" },
  { id: "progress", title: "Progress" },
  { id: "habits", title: "What slows you" },
  { id: "fingers", title: "Fingers" },
  { id: "slips", title: "Slips" },
  { id: "stamina", title: "Stamina" },
  { id: "keys", title: "Key speeds" },
  { id: "runs", title: "Every run" },
] as const;

const PAGE = 100;
const summary = (run: Run) => run.summary as Summary;
const percent = (value: number) => `${Math.round(value * 100)}%`;

function duration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const cap = (text: string) => (text[0]?.toUpperCase() ?? "") + text.slice(1);

/** Every run on record, newest last: the account's when signed in. */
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

interface Bar {
  readonly key: string;
  readonly label: string;
  /** Length of the bar, from 0 to 1. */
  readonly share: number;
  readonly value: string;
  readonly note?: string;
  /** Striped as well as colored, so it stands out without color. */
  readonly marked?: boolean;
}

/** Labelled horizontal bars, each value written beside its bar. */
function Bars({
  bars,
  tone,
  target,
  label,
}: {
  bars: ReadonlyArray<Bar>;
  tone: "yolk" | "error";
  /** Where to draw a tick for the target, from 0 to 1. */
  target?: number;
  label?: string;
}) {
  return (
    <ol
      className={styles.bars}
      data-tone={tone}
      data-notes={bars.some((bar) => bar.note) || undefined}
      aria-label={label}
    >
      {bars.map((bar) => (
        <li key={bar.key} className={styles.bar}>
          <span className={styles.barLabel}>{bar.label}</span>
          <span className={styles.barTrack}>
            <i
              className={bar.marked ? `${styles.barFill} ${styles.barMarked}` : styles.barFill}
              style={{ "--share": bar.share } as CSSProperties}
            />
            {target !== undefined && (
              <i className={styles.barTarget} style={{ "--share": target } as CSSProperties} />
            )}
          </span>
          <b className={styles.barValue}>{bar.value}</b>
          {bar.note !== undefined && <small className={styles.barNote}>{bar.note}</small>}
        </li>
      ))}
    </ol>
  );
}

function Needs({ children }: { children: React.ReactNode }) {
  return <p className={styles.needs}>{children}</p>;
}

function Overview({ runs }: { runs: ReadonlyArray<Run> }) {
  const all = runs.map(summary);
  const time = all.reduce((sum, item) => sum + (item.elapsedMs ?? 0), 0);
  const keys = all.reduce((sum, item) => sum + (item.positionsAttempted ?? 0), 0);
  const flow = runs.filter((run) => run.mode === "flow").map(summary);
  const best = Math.max(
    0,
    ...flow.filter((item) => item.comparable !== false).map((item) => item.wpm ?? 0),
  );
  const accuracies = all
    .map((item) => item.firstAttemptAccuracy)
    .filter((value): value is number => typeof value === "number");
  const accuracy = accuracies.length
    ? accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length
    : null;
  const days = new Set(runs.map((run) => run.finishedAt.slice(0, 10))).size;
  return (
    <Section
      index={0}
      id="overview"
      title="So far"
      lead={
        runs.length === 0 ? (
          "Nothing yet. Finish a run and this page starts filling in."
        ) : (
          <p className={page.statement}>
            <b>{keys.toLocaleString()}</b> keys over <b>{duration(time)}</b> on <b>{days}</b>{" "}
            {days === 1 ? "day" : "days"}.
          </p>
        )
      }
      preview={
        <dl className={styles.strip}>
          <div>
            <dt>runs</dt>
            <dd>{runs.length}</dd>
          </div>
          <div>
            <dt>best Flow</dt>
            <dd>{best ? Math.round(best) : "n/a"}</dd>
          </div>
          <div>
            <dt>first try</dt>
            <dd>{accuracy === null ? "n/a" : percent(accuracy)}</dd>
          </div>
        </dl>
      }
    />
  );
}

function Progress({ runs, target }: { runs: ReadonlyArray<Run>; target: number }) {
  // Practice time counts every mode; speed is read from Flow only, the one
  // mode where every run is the same task.
  let minutes = 0;
  const points: { minutes: number; wpm: number; at: number }[] = [];
  for (const run of runs) {
    const item = summary(run);
    minutes += (item.elapsedMs ?? 0) / 60_000;
    if (run.mode === "flow" && item.comparable !== false && item.wpm) {
      points.push({ minutes, wpm: item.wpm, at: new Date(run.finishedAt).getTime() });
    }
  }
  const curve = learningCurve(points, target);
  const speed: TrendPoint[] = points.map((point) => ({ at: point.at, value: point.wpm }));
  const trend = movingAverage(speed.map((point) => point.value));
  const change = trend.length >= 6 ? Math.round((trend.at(-1) ?? 0) - (trend[4] ?? 0)) : null;

  let statement: React.ReactNode;
  if (curve && curve.fit < 0.25) {
    statement = (
      <Needs>
        Your Flow runs vary too much from one to the next for a forecast yet. It firms up as the
        runs pile up.
      </Needs>
    );
  } else if (!curve) {
    statement = (
      <Needs>
        The forecast needs {8 - Math.min(points.length, 8)} more Flow runs. It fits a curve to how
        your speed grows with practice time.
      </Needs>
    );
  } else if (curve.minutesTo === 0) {
    statement = (
      <p className={page.statement}>
        Your curve is past your <b>{target} wpm</b> target. Raise it in Settings to keep the drills
        pushing.
      </p>
    );
  } else if (curve.minutesTo === null) {
    statement = (
      <p className={page.statement}>
        Your speed has <b>levelled off</b>. More of the same practice will not move it much; drill
        your slowest keys instead.
      </p>
    );
  } else if (curve.minutesTo < 10) {
    statement = (
      <p className={page.statement}>
        At your rate you reach <b>{target} wpm</b> within your next few runs.
      </p>
    );
  } else {
    statement = (
      <p className={page.statement}>
        At your rate you reach <b>{target} wpm</b> after about{" "}
        <b>{duration(curve.minutesTo * 60_000)}</b> more practice.
      </p>
    );
  }
  return (
    <Section
      index={1}
      id="progress"
      wide
      title="Progress"
      lead={
        <>
          {statement}
          <p className={page.lead}>
            {curve
              ? `Speed grows as practice time to the power ${curve.exponent.toFixed(2)}, a curve that fits ${percent(curve.fit)} of the spread in your Flow runs. Fast early gains slowing down is normal, not a plateau.`
              : "Each dot is one 30 second Flow run; the line is the average of five."}
            {change !== null &&
              ` Your average is ${change >= 0 ? "up" : "down"} ${Math.abs(change)} wpm since your first five runs.`}
          </p>
        </>
      }
      preview={
        speed.length >= 2 ? (
          <TrendChart points={speed} unit="wpm" label="Flow speed" />
        ) : (
          <div className={styles.empty}>Your speed appears here after two Flow runs.</div>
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

  return (
    <Section
      index={2}
      id="habits"
      title="What slows you down"
      lead={
        quality.ready && worstSlip && worstTime ? (
          <>
            <p className={page.statement}>
              {worstSlip.id === worstTime.id &&
              worstSlip.slipOdds > 1.1 &&
              worstTime.timeFactor > 1.05 ? (
                <>
                  On {worstSlip.label}, a slip is <b>{worstSlip.slipOdds.toFixed(1)} times</b> as
                  likely and keys take <b>{worstTime.timeFactor.toFixed(2)} times</b> as long.
                </>
              ) : (
                <>
                  {worstSlip.slipOdds > 1.1 && (
                    <>
                      A slip is <b>{worstSlip.slipOdds.toFixed(1)} times</b> as likely on{" "}
                      {worstSlip.label}.{" "}
                    </>
                  )}
                  {worstTime.timeFactor > 1.05 && (
                    <>
                      Keys take <b>{worstTime.timeFactor.toFixed(2)} times</b> as long on{" "}
                      {worstTime.label}.
                    </>
                  )}
                  {worstSlip.slipOdds <= 1.1 &&
                    worstTime.timeFactor <= 1.05 &&
                    "No habit stands out: your typing is even across the board."}
                </>
              )}
            </p>
            <p className={page.lead}>
              A model of your typing, trained on {quality.keystrokes.toLocaleString()} keys in this
              browser, weighs every habit against all the others at once. Tested on each key before
              it learned from it, it predicts your slips {percent(Math.max(0, quality.slipLift))}{" "}
              better and your timing {percent(Math.max(0, quality.timeLift))} better than your
              averages do. When no single key stands out, Drill uses it to pick words full of these
              habits.
            </p>
          </>
        ) : (
          <Needs>
            Your typing model has learned from {quality.keystrokes.toLocaleString()} of the{" "}
            {MODEL_READY.toLocaleString()} keys it needs before it shows what it found. It learns
            after every run and only reports what it can predict better than your averages.
          </Needs>
        )
      }
      preview={
        quality.ready && rows.length === 0 ? (
          <div className={styles.empty}>No habit changes your slips or speed by more than 10%.</div>
        ) : rows.length > 0 && quality.ready ? (
          <figure className={styles.surface}>
            <figcaption className={page.previewLabel}>
              <span>
                <i className={styles.swatchSlip} aria-hidden="true" /> chance of a slip
              </span>
              <span>
                <i className={styles.swatchTime} aria-hidden="true" /> time per key
              </span>
            </figcaption>
            <ul className={styles.factors}>
              {rows.slice(0, 8).map((factor) => (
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
                      style={{ "--size": scale(value) } as CSSProperties}
                    >
                      <i className={styles.factorFill} aria-hidden="true" />
                      <b className={styles.factorValue}>{text}</b>
                    </span>
                  ))}
                </li>
              ))}
            </ul>
            <p className={styles.caption}>
              Right of the line costs you, left helps. 1× means no effect once everything else is
              accounted for.
            </p>
          </figure>
        ) : (
          <div className={styles.empty}>
            <span
              className={styles.progress}
              style={{ "--done": Math.min(1, quality.keystrokes / MODEL_READY) } as CSSProperties}
            />
            {Math.round(Math.min(1, quality.keystrokes / MODEL_READY) * 100)}% of the way
          </div>
        )
      }
    />
  );
}

function Fingers({ target }: { target: number }) {
  const { fingers, rows } = handsBreakdown(loadProfile(), Date.now());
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
  return (
    <Section
      index={3}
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
              Top row {Math.round(byRow("top")?.wpm ?? 0)}, home row{" "}
              {Math.round(byRow("home")?.wpm ?? 0)}, bottom row{" "}
              {Math.round(byRow("bottom")?.wpm ?? 0)} wpm. A Drill aimed at that finger's keys helps
              more than more Flow.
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

function Slips({ runs }: { runs: ReadonlyArray<Run> }) {
  const counts = new Map<ErrorKind, number>();
  for (const run of runs) {
    for (const [kind, count] of Object.entries(summary(run).errorKinds ?? {})) {
      counts.set(kind as ErrorKind, (counts.get(kind as ErrorKind) ?? 0) + (count ?? 0));
    }
  }
  const kinds = [...counts].sort((a, b) => b[1] - a[1]);
  const total = kinds.reduce((sum, [, count]) => sum + count, 0);
  const [first] = kinds;
  return (
    <Section
      index={4}
      id="slips"
      title="Slips"
      lead={
        first && total >= 20 ? (
          <>
            <p className={page.statement}>
              <b>{percent(first[1] / total)}</b> of your slips are{" "}
              {ERROR_HELP[first[0]].title.toLowerCase()}.
            </p>
            <p className={page.lead}>{ERROR_HELP[first[0]].fix}</p>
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
          <div className={styles.empty}>No slips recorded yet.</div>
        )
      }
    />
  );
}

function Stamina({ runs }: { runs: ReadonlyArray<Run> }) {
  const thirds = runs
    .filter((run) => run.mode === "flow")
    .map((run) => summary(run).thirds)
    .filter((value): value is readonly [number, number, number] => Array.isArray(value));
  const read = stamina(thirds);
  const median = (index: 0 | 1 | 2) => {
    const sorted = thirds.map((third) => third[index]).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };
  const parts = [median(0), median(1), median(2)];
  const top = Math.max(1, ...parts);
  const change = read?.change ?? 0;
  return (
    <Section
      index={5}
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
                ? "Tension builds as a run goes on. Relax your shoulders and keep a steady beat with the metronome instead of sprinting the start."
                : "You keep your pace once you are warmed up. The first seconds are slow for everyone, so they are left out."}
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
          <div className={styles.empty}>Your pace through each run appears here.</div>
        ) : (
          <figure className={styles.surface}>
            <figcaption className={page.previewLabel}>
              <span>median wpm in each third of a Flow run</span>
            </figcaption>
            <ol className={styles.thirds}>
              {["start", "middle", "end"].map((name, index) => (
                <li
                  key={name}
                  className={styles.third}
                  style={{ "--height": (parts[index] ?? 0) / top } as CSSProperties}
                >
                  <b className={styles.thirdValue}>{Math.round(parts[index] ?? 0)}</b>
                  <i className={styles.thirdBar} aria-hidden="true" />
                  <span className={styles.thirdName}>{name}</span>
                </li>
              ))}
            </ol>
          </figure>
        )
      }
    />
  );
}

function Keys({ target }: { target: number }) {
  return (
    <Section
      index={6}
      id="keys"
      wide
      title="Key speeds"
      lead="Every letter on its own, on the keyboard's shape. Keys below your target are what Drill picks first, and the number on each is how many sessions it should take at your current rate."
      preview={
        <div className={styles.surface}>
          <KeySpeeds profile={loadProfile()} targetWpm={target} />
        </div>
      }
    />
  );
}

function Runs({ runs }: { runs: ReadonlyArray<Run> }) {
  const [mode, setMode] = useState<Mode>("all");
  const [limit, setLimit] = useState(PAGE);
  const shown = [...(mode === "all" ? runs : runs.filter((run) => run.mode === mode))].reverse();
  return (
    <section id="runs" className={styles.runs} aria-labelledby="runs-title">
      <div className={page.sectionText}>
        <span className={page.number}>08</span>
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
              {option === "all" ? "Everything" : option[0]?.toUpperCase() + option.slice(1)}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className={page.lead}>Nothing here yet.</p>
      ) : (
        <ol className={menu.runs}>
          {shown.slice(0, limit).map((run) => {
            const item = summary(run);
            return (
              <li key={run.finishedAt + run.mode}>
                <time dateTime={run.finishedAt}>
                  {new Date(run.finishedAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
                <span className={menu.tag}>{run.mode}</span>
                <strong>{Math.round(item.wpm ?? 0)} wpm</strong>
                <span>
                  {typeof item.firstAttemptAccuracy === "number"
                    ? percent(item.firstAttemptAccuracy)
                    : "n/a"}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {shown.length > limit && (
        <button type="button" className={styles.more} onClick={() => setLimit(limit + PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more
        </button>
      )}
    </section>
  );
}

export function HistoryPage() {
  const { runs, failed, account } = useRuns();
  const target = targetWpm();
  const ordered = useMemo(
    () =>
      [...(runs ?? [])].sort(
        (a, b) => new Date(a.finishedAt).getTime() - new Date(b.finishedAt).getTime(),
      ),
    [runs],
  );
  const subtitle = failed
    ? "Your history could not be loaded. Check your connection and open this again."
    : !account
      ? "This visit only. Sign in and every run is kept, on any device."
      : !settings().keepAll
        ? "Complete history is off in your account, so new runs are not being added."
        : "What your typing says about you, and what to practise next.";
  return (
    <Page title="History" subtitle={subtitle} sections={SECTIONS}>
      <Overview runs={ordered} />
      <Progress runs={ordered} target={target} />
      <Habits />
      <Fingers target={target} />
      <Slips runs={ordered} />
      <Stamina runs={ordered} />
      <Keys target={target} />
      <Runs runs={ordered} />
    </Page>
  );
}
