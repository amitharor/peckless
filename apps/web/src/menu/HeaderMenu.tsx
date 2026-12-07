import { BADGES, MAX_STARS, PATH } from "@peckless/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import panel from "../account/Account.module.css";
import { Modal } from "../account/Modal.js";
import {
  fetchRuns,
  getState,
  type Run,
  runsThisVisit,
  settings,
  subscribe,
  write,
} from "../account/vault.js";
import { loadLearn } from "../practice/learn.js";
import { loadProfile } from "../practice/profile.js";
import { targetWpm } from "../practice/target.js";
import { KeySpeeds } from "./KeySpeeds.js";
import styles from "./Menu.module.css";
import { movingAverage, TrendChart, type TrendPoint } from "./TrendChart.js";
import { applyTheme, loadTheme, type Theme } from "./theme.js";

const BEAT_KEY = "peckless.beat.v1";

function readBeat(): boolean {
  try {
    return window.localStorage.getItem(BEAT_KEY) === "on";
  } catch {
    return false;
  }
}

const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);

type Mode = "all" | "flow" | "code" | "drill" | "learn";
interface Summary {
  readonly wpm?: number;
  readonly elapsedMs?: number;
  readonly firstAttemptAccuracy?: number | null;
  readonly positionsAttempted?: number;
  readonly comparable?: boolean;
}

const PAGE = 200;

function duration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Every run on record: the whole account when signed in, this visit otherwise. */
function History() {
  const account = getState().account;
  const keepAll = settings().keepAll;
  const [runs, setRuns] = useState<ReadonlyArray<Run> | null>(account ? null : runsThisVisit());
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<Mode>("all");
  const [limit, setLimit] = useState(PAGE);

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

  const learn = loadLearn();
  const all = runs ?? [];
  const shown = mode === "all" ? all : all.filter((run) => run.mode === mode);
  const summaries = shown.map((run) => run.summary as Summary);
  const sum = (pick: (summary: Summary) => number | null | undefined) =>
    summaries.reduce((total, summary) => total + (pick(summary) ?? 0), 0);
  const accuracies = summaries
    .map((summary) => summary.firstAttemptAccuracy)
    .filter((value): value is number => typeof value === "number");
  const flow = all.filter((run) => run.mode === "flow").map((run) => run.summary as Summary);
  const best = Math.max(
    0,
    ...flow.filter((item) => item.comparable !== false).map((item) => item.wpm ?? 0),
  );

  // Trends are drawn for Flow only: it is the one mode where every run is
  // the same task, so its numbers can be compared over time.
  const flowRuns = all.filter((run) => run.mode === "flow");
  const speed: TrendPoint[] = flowRuns.map((run) => ({
    at: new Date(run.finishedAt).getTime(),
    value: (run.summary as Summary).wpm ?? 0,
  }));
  const accuracy: TrendPoint[] = flowRuns
    .filter((run) => typeof (run.summary as Summary).firstAttemptAccuracy === "number")
    .map((run) => ({
      at: new Date(run.finishedAt).getTime(),
      value: ((run.summary as Summary).firstAttemptAccuracy ?? 0) * 100,
    }));
  const insights: string[] = [];
  if (speed.length >= 6) {
    const trend = movingAverage(speed.map((point) => point.value));
    const change = Math.round(
      (trend[trend.length - 1] ?? 0) - (trend[Math.min(4, trend.length - 1)] ?? 0),
    );
    insights.push(
      change > 0
        ? `Your speed trend is up ${change} wpm since your first five Flow runs.`
        : change < 0
          ? `Your speed trend is down ${-change} wpm since your first five Flow runs.`
          : "Your speed trend is level with your first five Flow runs.",
    );
    const recent = speed.slice(-10).map((point) => point.value);
    const spread = Math.round(Math.max(...recent) - Math.min(...recent));
    insights.push(
      `Your last ${recent.length} runs range over ${spread} wpm; a narrower range means steadier typing.`,
    );
  }
  if (accuracy.length >= 6) {
    const trend = movingAverage(accuracy.map((point) => point.value));
    const now = trend[trend.length - 1] ?? 0;
    insights.push(
      now >= 96
        ? `Accuracy is holding at ${Math.round(now)}%, so pushing speed is reasonable.`
        : `Accuracy is at ${Math.round(now)}%. Under 96%, slowing down usually raises speed later.`,
    );
  }
  const newestFirst = [...shown].reverse();

  return (
    <>
      <h2 id="menu-title" className={panel.title}>
        History
      </h2>
      <p className={panel.soft}>
        {!account
          ? "You are not signed in, so this is every run from this visit only. Sign in and every run is kept."
          : !keepAll
            ? "Complete history is switched off in your account panel, so new runs are not being added."
            : "Every run you have finished while signed in, on any device."}
      </p>
      {failed && (
        <p className={panel.error} role="alert">
          Your history could not be loaded. Check your connection and open this again.
        </p>
      )}
      {runs === null && !failed && <p className={panel.soft}>Loading your history.</p>}

      <div className={styles.choice} role="radiogroup" aria-label="Show">
        {(["all", "flow", "code", "drill", "learn"] as const).map((option) => (
          // biome-ignore lint/a11y/useSemanticElements: a button group reads better here than native radios
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={mode === option}
            className={mode === option ? styles.choiceOn : styles.choiceOff}
            onClick={() => {
              setMode(option);
              setLimit(PAGE);
            }}
          >
            {option === "all" ? "Everything" : option[0]?.toUpperCase() + option.slice(1)}
          </button>
        ))}
      </div>

      <dl className={styles.figures}>
        <div>
          <dt>runs</dt>
          <dd>{shown.length}</dd>
        </div>
        <div>
          <dt>time typing</dt>
          <dd>{duration(sum((item) => item.elapsedMs))}</dd>
        </div>
        <div>
          <dt>keys typed</dt>
          <dd>{sum((item) => item.positionsAttempted).toLocaleString()}</dd>
        </div>
        <div>
          <dt>average accuracy</dt>
          <dd>
            {accuracies.length === 0
              ? "n/a"
              : percent(accuracies.reduce((total, value) => total + value, 0) / accuracies.length)}
          </dd>
        </div>
        <div>
          <dt>best Flow speed</dt>
          <dd>{best === 0 ? "n/a" : Math.round(best)}</dd>
        </div>
        <div>
          <dt>lessons and stars</dt>
          <dd>
            {Object.keys(learn.stars).length}/{PATH.length} ·{" "}
            {Object.values(learn.stars).reduce((total, value) => total + value, 0)}/{MAX_STARS}
          </dd>
        </div>
      </dl>

      <KeySpeeds profile={loadProfile()} targetWpm={targetWpm()} />

      {shown.length > 0 && (
        <>
          {speed.length >= 2 ? (
            <>
              {insights.map((line) => (
                <p key={line} className={styles.insight}>
                  {line}
                </p>
              ))}
              <TrendChart points={speed} unit="wpm" label="Flow speed" />
              {accuracy.length >= 2 && (
                <TrendChart
                  points={accuracy}
                  unit="%"
                  label="Flow accuracy on the first try"
                  format={(value) => `${Math.round(value)}`}
                />
              )}
              <p className={panel.soft}>
                Each dot is one 30 second Flow run. The line is the average of that run and the four
                before it. Move over a chart to read any run.
              </p>
            </>
          ) : (
            <p className={panel.soft}>
              Trends appear after two Flow runs. Flow is the only mode charted, because every run is
              the same 30 second task.
            </p>
          )}

          <h3 className={panel.subtitle}>
            All {shown.length} {shown.length === 1 ? "run" : "runs"}, newest first
          </h3>
          <ol className={styles.runs}>
            {newestFirst.slice(0, limit).map((run) => {
              const item = run.summary as Summary;
              return (
                <li key={run.finishedAt + run.mode}>
                  <time dateTime={run.finishedAt}>
                    {new Date(run.finishedAt).toLocaleString(undefined, {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                  <span className={styles.tag}>{run.mode}</span>
                  <strong>{Math.round(item.wpm ?? 0)} wpm</strong>
                  <span>{percent(item.firstAttemptAccuracy ?? null)}</span>
                </li>
              );
            })}
          </ol>
          {newestFirst.length > limit && (
            <button type="button" className={panel.quiet} onClick={() => setLimit(limit + PAGE)}>
              Show {Math.min(PAGE, newestFirst.length - limit)} more
            </button>
          )}
        </>
      )}
      {runs !== null && shown.length === 0 && (
        <p className={panel.soft}>Nothing here yet. Finish a run and it appears.</p>
      )}
      <p className={panel.soft}>{BADGES.length - learn.badges.length} badges still to earn.</p>
    </>
  );
}

function Settings() {
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [beat, setBeat] = useState(readBeat);
  const [target, setTarget] = useState(() => settings().targetWpm);
  const chooseTarget = (next: number | null) => {
    setTarget(next);
    write("settings", { ...settings(), targetWpm: next });
  };
  const choose = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };
  const toggleBeat = (on: boolean) => {
    setBeat(on);
    try {
      window.localStorage.setItem(BEAT_KEY, on ? "on" : "off");
    } catch {
      // The setting still holds for this visit.
    }
  };
  return (
    <>
      <h2 id="menu-title" className={panel.title}>
        Settings
      </h2>
      <h3 className={panel.subtitle}>Theme</h3>
      <div className={styles.choice} role="radiogroup" aria-label="Theme">
        {(["system", "light", "dark"] as const).map((option) => (
          // biome-ignore lint/a11y/useSemanticElements: a button group reads better here than native radios
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={theme === option}
            className={theme === option ? styles.choiceOn : styles.choiceOff}
            onClick={() => choose(option)}
          >
            {option === "system" ? "Match my device" : option === "light" ? "Light" : "Dark"}
          </button>
        ))}
      </div>
      <h3 className={panel.subtitle}>Target speed</h3>
      <div className={styles.choice} role="radiogroup" aria-label="Target speed">
        {([null, 40, 60, 80, 100, 120] as const).map((option) => (
          // biome-ignore lint/a11y/useSemanticElements: a button group reads better here than native radios
          <button
            key={option ?? "auto"}
            type="button"
            role="radio"
            aria-checked={target === option}
            className={target === option ? styles.choiceOn : styles.choiceOff}
            onClick={() => chooseTarget(option)}
          >
            {option === null ? "Follow my speed" : option}
          </button>
        ))}
      </div>
      <p className={panel.soft}>
        {target === null
          ? `Right now that is ${targetWpm()} words per minute: a tenth above your usual Flow speed, so it rises as you do.`
          : `Every key is trained toward ${target} words per minute.`}{" "}
        Drill works on keys slower than this once your accuracy holds.
      </p>
      <h3 className={panel.subtitle}>Lessons</h3>
      <label className={panel.check}>
        <input
          type="checkbox"
          checked={beat}
          onChange={(event) => toggleBeat(event.target.checked)}
        />
        <span>
          Metronome
          <small>A soft tick for each key during lessons, to train an even rhythm.</small>
        </span>
      </label>
      <p className={panel.soft}>
        Your theme follows your account to every device. The finger guide for Flow and Drill is the
        switch beside the modes, and your data controls are in the account panel.
      </p>
    </>
  );
}

/** The History and Settings buttons in the header, each opening a panel. */
export function HeaderMenu({ onClose }: { onClose: () => void }) {
  // Re-read stored data whenever the vault reports new data.
  useSyncExternalStore(subscribe, getState);
  const [open, setOpen] = useState<"history" | "settings" | null>(null);
  return (
    <>
      <button type="button" className={styles.trigger} onClick={() => setOpen("history")}>
        History
      </button>
      <button type="button" className={styles.trigger} onClick={() => setOpen("settings")}>
        Settings
      </button>
      {open && (
        <Modal
          wide={open === "history"}
          labelledBy="menu-title"
          onClose={() => {
            setOpen(null);
            onClose();
          }}
        >
          {open === "history" ? <History /> : <Settings />}
        </Modal>
      )}
    </>
  );
}
