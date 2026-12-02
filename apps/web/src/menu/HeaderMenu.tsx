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
} from "../account/vault.js";
import { loadLearn } from "../practice/learn.js";
import styles from "./Menu.module.css";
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

type Mode = "all" | "flow" | "drill" | "learn";
interface Summary {
  readonly wpm?: number;
  readonly elapsedMs?: number;
  readonly firstAttemptAccuracy?: number | null;
  readonly positionsAttempted?: number;
  readonly comparable?: boolean;
}

const PAGE = 200;
const MAX_BARS = 120;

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

  // One bar per run, or per group of runs once there are too many to draw.
  const group = Math.max(1, Math.ceil(shown.length / MAX_BARS));
  const bars: number[] = [];
  for (let index = 0; index < shown.length; index += group) {
    const slice = summaries.slice(index, index + group);
    bars.push(slice.reduce((total, item) => total + (item.wpm ?? 0), 0) / slice.length);
  }
  const top = Math.max(1, ...bars);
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
        {(["all", "flow", "drill", "learn"] as const).map((option) => (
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

      {shown.length > 0 && (
        <>
          <h3 className={panel.subtitle}>
            Speed over time{group > 1 ? `, averaged ${group} runs per bar` : ""}
          </h3>
          <div className={styles.chart} role="img" aria-label="Words per minute, oldest to newest">
            {bars.map((value, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: bars are a fixed positional series
                key={index}
                className={styles.bar}
                style={{ height: `${Math.max(4, (value / top) * 100)}%` }}
                title={`${Math.round(value)} wpm`}
              />
            ))}
          </div>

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
