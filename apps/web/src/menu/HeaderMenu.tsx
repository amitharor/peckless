import { BADGES, MAX_STARS, PATH } from "@peckless/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import panel from "../account/Account.module.css";
import { getState, subscribe } from "../account/vault.js";
import { bestWpm, type HistoryEntry, loadHistory } from "../practice/history.js";
import { loadLearn } from "../practice/learn.js";
import styles from "./Menu.module.css";
import { applyTheme, loadTheme, type Theme } from "./theme.js";

const BEAT_KEY = "peckless.beat.v1";
const FLOW_MS = 30_000;

function readBeat(): boolean {
  try {
    return window.localStorage.getItem(BEAT_KEY) === "on";
  } catch {
    return false;
  }
}

const percent = (value: number | null) => (value === null ? "n/a" : `${Math.round(value * 100)}%`);

function History() {
  const history: HistoryEntry[] = loadHistory();
  const learn = loadLearn();
  const account = getState().account;
  const best = bestWpm(history, FLOW_MS);
  const recent = history.slice(0, 30).reverse();
  const top = Math.max(1, ...recent.map((entry) => entry.wpm));
  const lastTen = history.slice(0, 10);
  const average = (pick: (entry: HistoryEntry) => number | null) => {
    const values = lastTen.map(pick).filter((value): value is number => value !== null);
    return values.length === 0
      ? null
      : values.reduce((sum, value) => sum + value, 0) / values.length;
  };
  const stars = Object.values(learn.stars).reduce((sum, value) => sum + value, 0);
  const averageWpm = average((entry) => entry.wpm);

  return (
    <>
      <h2 className={panel.title}>History</h2>
      {!account && (
        <p className={panel.soft}>
          You are not signed in, so this only covers the current visit. Sign in to keep it.
        </p>
      )}
      <dl className={styles.figures}>
        <div>
          <dt>best speed</dt>
          <dd>{best === null ? "n/a" : Math.round(best)}</dd>
        </div>
        <div>
          <dt>average, last 10</dt>
          <dd>{averageWpm === null ? "n/a" : Math.round(averageWpm)}</dd>
        </div>
        <div>
          <dt>accuracy, last 10</dt>
          <dd>{percent(average((entry) => entry.firstAttemptAccuracy))}</dd>
        </div>
        <div>
          <dt>lessons done</dt>
          <dd>
            {Object.keys(learn.stars).length} of {PATH.length}
          </dd>
        </div>
        <div>
          <dt>stars</dt>
          <dd>
            {stars} of {MAX_STARS}
          </dd>
        </div>
        <div>
          <dt>badges</dt>
          <dd>
            {learn.badges.length} of {BADGES.length}
          </dd>
        </div>
      </dl>

      <h3 className={panel.subtitle}>Flow speed, last {recent.length || 30} runs</h3>
      {recent.length === 0 ? (
        <p className={panel.soft}>
          No Flow runs yet. Finish a 30 second test and it shows up here.
        </p>
      ) : (
        <>
          <div
            className={styles.chart}
            role="img"
            aria-label="Words per minute for recent Flow runs"
          >
            {recent.map((entry) => (
              <span
                key={entry.finishedAt}
                className={entry.comparable ? styles.bar : styles.barDim}
                style={{ height: `${Math.max(6, (entry.wpm / top) * 100)}%` }}
                title={`${Math.round(entry.wpm)} wpm`}
              />
            ))}
          </div>
          <ol className={styles.runs}>
            {history.slice(0, 12).map((entry) => (
              <li key={entry.finishedAt}>
                <strong>{Math.round(entry.wpm)} wpm</strong>
                <span>{percent(entry.firstAttemptAccuracy)}</span>
                <time dateTime={entry.finishedAt}>
                  {new Date(entry.finishedAt).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </li>
            ))}
          </ol>
        </>
      )}
      {account && (
        <p className={panel.soft}>
          Your complete history, including Drill and Learn, can be downloaded from the account
          panel.
        </p>
      )}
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
      <h2 className={panel.title}>Settings</h2>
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
        The finger guide for Flow and Drill is the switch beside the modes. Your data controls are
        in the account panel.
      </p>
    </>
  );
}

/** The History and Settings buttons in the header, each opening a panel. */
export function HeaderMenu({ onClose }: { onClose: () => void }) {
  // Re-read stored data whenever the vault reports new data.
  useSyncExternalStore(subscribe, getState);
  const [open, setOpen] = useState<"history" | "settings" | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialogRef.current?.showModal();
  }, [open]);
  const close = () => {
    setOpen(null);
    onClose();
  };
  return (
    <>
      <button type="button" className={styles.trigger} onClick={() => setOpen("history")}>
        History
      </button>
      <button type="button" className={styles.trigger} onClick={() => setOpen("settings")}>
        Settings
      </button>
      {open && (
        <dialog ref={dialogRef} className={panel.panel} onClose={close}>
          {open === "history" ? <History /> : <Settings />}
          <button type="button" className={panel.close} onClick={() => dialogRef.current?.close()}>
            Close
          </button>
        </dialog>
      )}
    </>
  );
}
