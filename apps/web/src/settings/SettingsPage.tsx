import { fingerFor, HOME_KEYS } from "@peckless/core";
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { applyTheme, loadTheme, type Theme } from "../menu/theme.js";
import { Page, Section } from "../page/Page.js";
import { beatInterval, startBeat, stopBeat } from "../practice/beat.js";
import { loadHistory } from "../practice/history.js";
import { targetWpm } from "../practice/target.js";
import { Demo } from "./Demo.js";
import {
  DEFAULT_TYPING,
  exportPrefs,
  FLOW_LENGTHS,
  type FlowSeconds,
  type GuideMode,
  importPrefs,
  type Prefs,
  resetTyping,
  setPref,
  usePrefs,
} from "./prefs.js";
import styles from "./Settings.module.css";

/**
 * Settings as a page where every choice shows its effect before you leave
 * it: a line that types itself in the chosen look, clock, sounds and rules
 * for slips, the target against your own runs, the guide on a keyboard,
 * the metronome you can hear. A search narrows it to one setting.
 */

const SECTIONS = [
  { id: "look", title: "Look" },
  { id: "runs", title: "Runs" },
  { id: "screen", title: "While you type" },
  { id: "sound", title: "Sound" },
  { id: "pace", title: "Target" },
  { id: "guide", title: "Guide" },
  { id: "rhythm", title: "Rhythm" },
  { id: "data", title: "Your settings" },
] as const;

type Id = (typeof SECTIONS)[number]["id"];
const at = (id: Id) => SECTIONS.findIndex((section) => section.id === id);

/** What a search must match for each section to stay: its title and every row's words. */
const TERMS: Record<Id, string> = {
  look: "look theme light dark device text size font caret line block underline glide jump smooth",
  runs: "runs length seconds 15 30 60 120 mistakes stop on error backspace confidence word never fix learn target",
  screen:
    "while you type time clock timer bar hidden live speed wpm accuracy first try pace caret race average best target custom",
  sound: "sound key click thock slip error audio",
  pace: "target speed pace wpm follow fixed drill",
  guide: "guide keyboard finger after a miss always never",
  rhythm: "rhythm metronome beat tick lessons",
  data: "your settings export import reset file json backup",
};

const SearchContext = createContext("");

/** The sections that change how a run looks and sounds, previewed together. */
const TYPING_IDS: ReadonlyArray<Id> = ["look", "runs", "screen", "sound"];
const titleOf = (id: Id) => SECTIONS.find((section) => section.id === id)?.title ?? "";

const matches = (query: string, words: string) =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => words.toLowerCase().includes(word));

/** One setting: its name, one line on what it does, and the choice. */
function Row({
  name,
  help,
  words = "",
  children,
}: {
  name: string;
  help: string;
  words?: string;
  children: ReactNode;
}) {
  const query = useContext(SearchContext);
  if (query && !matches(query, `${name} ${help} ${words}`)) return null;
  return (
    <div className={styles.row}>
      <div className={styles.rowText}>
        <span className={styles.rowName}>{name}</span>
        <span className={styles.rowHelp}>{help}</span>
      </div>
      {children}
    </div>
  );
}

/** A section that steps aside when a search leaves nothing in it. */
function Shown({ id, children }: { id: Id; children: ReactNode }) {
  const query = useContext(SearchContext);
  const title = SECTIONS.find((section) => section.id === id)?.title ?? "";
  return query && !matches(query, `${title} ${TERMS[id]}`) ? null : children;
}

const MIN_WPM = 20;
const MAX_WPM = 160;
const PACE_KEY = "peckless.pace.v1";

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className={styles.segmented} role="radiogroup" aria-label={label}>
      {options.map(([option, text]) => (
        // biome-ignore lint/a11y/useSemanticElements: a pill group reads better than native radios
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          className={value === option ? styles.segmentOn : styles.segment}
          onClick={() => onChange(option)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const THEMES: ReadonlyArray<readonly [Theme, string]> = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "Device"],
];

function Look() {
  const choice = usePrefs();
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const choose = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };
  return (
    <Section
      index={at("look")}
      id="look"
      wide
      title="Look"
      lead="How the text and the caret look while you type."
      control={
        <div className={styles.rows}>
          <div className={styles.themes} role="radiogroup" aria-label="Theme">
            {THEMES.map(([option, name]) => (
              // biome-ignore lint/a11y/useSemanticElements: each choice is a picture of the theme
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={theme === option}
                className={theme === option ? styles.themeOn : styles.theme}
                onClick={() => choose(option)}
              >
                <span className={styles.swatch} data-swatch={option} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className={styles.themeName}>{name}</span>
              </button>
            ))}
          </div>
          <Row name="Text size" help="Bigger text is easier on the eyes; smaller fits more words.">
            <Segmented
              label="Text size"
              options={[
                ["s", "S"],
                ["m", "M"],
                ["l", "L"],
                ["xl", "XL"],
              ]}
              value={choice.fontSize}
              onChange={(next) => setPref("fontSize", next)}
            />
          </Row>
          <Row name="Caret" help="The mark that shows where you are.">
            <Segmented
              label="Caret"
              options={[
                ["line", "Line"],
                ["block", "Block"],
                ["underline", "Underline"],
              ]}
              value={choice.caret}
              onChange={(next) => setPref("caret", next)}
            />
          </Row>
          <Row name="Caret motion" help="Glide between letters, or jump straight to each one.">
            <Segmented
              label="Caret motion"
              options={[
                ["glide", "Glide"],
                ["jump", "Jump"],
              ]}
              value={choice.smoothCaret ? "glide" : "jump"}
              onChange={(next) => setPref("smoothCaret", next === "glide")}
            />
          </Row>
        </div>
      }
    />
  );
}

function Runs() {
  const choice = usePrefs();
  return (
    <Section
      index={at("runs")}
      id="runs"
      wide
      title="Runs"
      lead="How long a run lasts and what a slip costs."
      control={
        <div className={styles.rows}>
          <Row name="Length" help="Flow and Code. Each length keeps its own best.">
            <Segmented
              label="Run length"
              options={FLOW_LENGTHS.map((seconds) => [String(seconds), `${seconds}s`] as const)}
              value={String(choice.flowSeconds)}
              onChange={(next) => setPref("flowSeconds", Number(next) as FlowSeconds)}
            />
          </Row>
          <Row
            name="On a slip"
            help="Move on, or wait until the right key. Waiting trains accuracy first."
            words="stop on error"
          >
            <Segmented
              label="On a slip"
              options={[
                ["move", "Move on"],
                ["stop", "Wait"],
              ]}
              value={choice.stopOnError ? "stop" : "move"}
              onChange={(next) => setPref("stopOnError", next === "stop")}
            />
          </Row>
          <Row
            name="Learn target"
            help="How fast each key must be in Learn, with 96% first try accuracy, to count as learned."
            words="learn key speed touch"
          >
            <Segmented
              label="Learn target"
              options={[
                ["25", "25"],
                ["30", "30"],
                ["35", "35"],
                ["40", "40"],
                ["50", "50 wpm"],
              ]}
              value={String(choice.learnWpm)}
              onChange={(next) => setPref("learnWpm", Number(next))}
            />
          </Row>
          <Row
            name="Backspace"
            help="Fixing old words is a habit to lose. Never makes every key count."
            words="confidence"
          >
            <Segmented
              label="Backspace"
              options={[
                ["any", "Any time"],
                ["word", "In the word"],
                ["never", "Never"],
              ]}
              value={choice.backspace}
              onChange={(next) => setPref("backspace", next)}
            />
          </Row>
        </div>
      }
    />
  );
}

const PACE_NAMES: Record<Exclude<Prefs["pace"], "off">, string> = {
  average: "your average",
  best: "your best",
  target: "your target",
  custom: "a speed you pick",
};

function Screen() {
  const choice = usePrefs();
  return (
    <Section
      index={at("screen")}
      id="screen"
      wide
      title="While you type"
      lead="What's on screen during a run. Less is calmer; more is a race."
      control={
        <div className={styles.rows}>
          <Row name="Time" help="The clock as a number, a bar, or not at all." words="clock timer">
            <Segmented
              label="Time"
              options={[
                ["number", "Number"],
                ["bar", "Bar"],
                ["off", "Hidden"],
              ]}
              value={choice.timer}
              onChange={(next) => setPref("timer", next)}
            />
          </Row>
          <Row name="Live speed" help="Words per minute so far, updated as you type." words="wpm">
            <Segmented
              label="Live speed"
              options={[
                ["off", "Off"],
                ["on", "On"],
              ]}
              value={choice.liveWpm ? "on" : "off"}
              onChange={(next) => setPref("liveWpm", next === "on")}
            />
          </Row>
          <Row name="Live accuracy" help="First try accuracy so far." words="first try">
            <Segmented
              label="Live accuracy"
              options={[
                ["off", "Off"],
                ["on", "On"],
              ]}
              value={choice.liveAccuracy ? "on" : "off"}
              onChange={(next) => setPref("liveAccuracy", next === "on")}
            />
          </Row>
          <Row
            name="Pace caret"
            help={
              choice.pace === "off"
                ? "A ghost caret to race."
                : choice.pace === "best"
                  ? "Your best run at this length, replayed second by second: it speeds up and slows down where you did."
                  : `A ghost caret at ${PACE_NAMES[choice.pace]}, at a steady speed.`
            }
            words="race ghost average best target custom"
          >
            <Segmented
              label="Pace caret"
              options={[
                ["off", "Off"],
                ["average", "Average"],
                ["best", "Best"],
                ["target", "Target"],
                ["custom", "Pick"],
              ]}
              value={choice.pace}
              onChange={(next) => setPref("pace", next)}
            />
          </Row>
          {choice.pace === "custom" && (
            <label className={styles.paceInput}>
              <span>Pace caret speed</span>
              <input
                type="range"
                min={20}
                max={200}
                step={5}
                value={choice.paceWpm}
                onChange={(event) => setPref("paceWpm", Number(event.target.value))}
              />
              <output>{choice.paceWpm} wpm</output>
            </label>
          )}
        </div>
      }
    />
  );
}

function Sound() {
  const choice = usePrefs();
  return (
    <Section
      index={at("sound")}
      id="sound"
      wide
      title="Sound"
      lead="A sound for each key, and one for a slip, in Flow, Code and Drill."
      control={
        <div className={styles.rows}>
          <Row name="Keys" help="A soft click, a deep thock, or silence.">
            <Segmented
              label="Key sound"
              options={[
                ["off", "Off"],
                ["click", "Click"],
                ["thock", "Thock"],
              ]}
              value={choice.keySound}
              onChange={(next) => setPref("keySound", next)}
            />
          </Row>
          <Row name="Slips" help="A low note when a key is wrong, so you hear it without looking.">
            <Segmented
              label="Slip sound"
              options={[
                ["off", "Off"],
                ["on", "On"],
              ]}
              value={choice.errorSound ? "on" : "off"}
              onChange={(next) => setPref("errorSound", next === "on")}
            />
          </Row>
        </div>
      }
    />
  );
}

function Pace() {
  const { targetWpm: chosen } = usePrefs();
  const following = chosen === null;
  const target = targetWpm();
  const runs = loadHistory()
    .filter((entry) => entry.comparable)
    .slice(0, 50)
    .map((entry) => entry.wpm);
  const usual = runs.length
    ? Math.round([...runs].sort((a, b) => a - b)[Math.floor(runs.length / 2)] ?? 0)
    : null;
  const atOrAbove = runs.filter((wpm) => wpm >= target).length;
  // Runs in 5 wpm buckets across the slider's range.
  const buckets = Array.from({ length: (MAX_WPM - MIN_WPM) / 5 }, (_, index) => {
    const from = MIN_WPM + index * 5;
    return { from, count: runs.filter((wpm) => wpm >= from && wpm < from + 5).length };
  });
  const tallest = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const share = (wpm: number) => `${((wpm - MIN_WPM) / (MAX_WPM - MIN_WPM)) * 100}%`;
  return (
    <Section
      index={at("pace")}
      id="pace"
      title="Target"
      lead="The speed every key trains toward. Drill picks keys slower than this once your accuracy holds."
      control={
        <>
          <Segmented
            label="Target speed"
            options={[
              ["follow", "Follow me"],
              ["fixed", "Fixed"],
            ]}
            value={following ? "follow" : "fixed"}
            onChange={(next) => setPref("targetWpm", next === "follow" ? null : target)}
          />
          <p className={styles.statement}>
            Aim for <b>{target} wpm</b>.{" "}
            {following
              ? usual === null
                ? "Once you have a few Flow runs it sits a tenth above your usual speed and climbs when you do."
                : `That is a tenth above your usual ${usual}, and it climbs when you do.`
              : "It stays there until you change it."}
          </p>
          <p className={styles.lead}>
            {runs.length
              ? `${atOrAbove} of your last ${runs.length} Flow runs were at or above it.`
              : "Your Flow runs will show up beside it."}
          </p>
        </>
      }
      preview={
        <figure className={styles.pace}>
          <figcaption className={styles.previewLabel}>
            <span>Your last {runs.length || 50} Flow runs</span>
            <span>
              <i className={styles.keySwatch} aria-hidden="true" /> at or above the target
            </span>
          </figcaption>
          <div className={styles.bars} aria-hidden="true">
            {buckets.map((bucket) => (
              <span
                key={bucket.from}
                className={
                  bucket.count === 0
                    ? styles.barEmpty
                    : bucket.from + 5 > target
                      ? styles.barOn
                      : styles.bar
                }
                style={{
                  height: `${bucket.count ? Math.max(8, (bucket.count / tallest) * 100) : 2}%`,
                }}
              />
            ))}
            {usual !== null && (
              <span
                className={styles.usual}
                style={{ left: share(Math.min(MAX_WPM, Math.max(MIN_WPM, usual))) }}
              >
                <span>usual {usual}</span>
              </span>
            )}
          </div>
          <label className={styles.slider} style={{ "--at": share(target) } as CSSProperties}>
            <span className={styles.visuallyHidden}>Target speed in words per minute</span>
            <input
              type="range"
              min={MIN_WPM}
              max={MAX_WPM}
              step={5}
              value={target}
              onChange={(event) => setPref("targetWpm", Number(event.target.value))}
            />
            <output className={styles.thumbLabel} aria-hidden="true">
              {target}
            </output>
          </label>
          <div className={styles.scale} aria-hidden="true">
            <span>{MIN_WPM}</span>
            <span>{MAX_WPM} wpm</span>
          </div>
        </figure>
      }
    />
  );
}

const GUIDE_TEXT: Record<GuideMode, string> = {
  always: "The keyboard sits under the text and lights the next key and its finger.",
  miss: "The keyboard stays out of sight until you miss, then shows which finger. It is how lessons wean you off it.",
  never: "No keyboard. Your eyes stay on the text, the way touch typists work.",
};

const ROWS = ["qwertyuiop", "asdfghjkl;", "zxcvbnm,./"];

/** The guide preview walks through a word, one next key at a time. */
const GUIDE_WORD = "fast";

function Guide() {
  const { guide } = usePrefs();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setStep((at) => at + 1), 900);
    return () => window.clearInterval(timer);
  }, []);
  const next = GUIDE_WORD[step % GUIDE_WORD.length] ?? "f";
  // After a miss: the board shows on the second key of the word, as if it slipped.
  const showing = guide === "always" || (guide === "miss" && step % GUIDE_WORD.length === 1);
  return (
    <Section
      index={at("guide")}
      id="guide"
      title="Guide"
      lead="How much the keyboard on screen helps in Flow, Code and Drill."
      control={
        <>
          <Segmented
            label="Finger guide"
            options={[
              ["always", "Always"],
              ["miss", "After a miss"],
              ["never", "Never"],
            ]}
            value={guide}
            onChange={(next) => setPref("guide", next)}
          />
          <p className={styles.lead}>{GUIDE_TEXT[guide]}</p>
        </>
      }
      preview={
        <figure className={styles.board} data-guide={guide} data-showing={showing || undefined}>
          <figcaption className={styles.previewLabel}>
            <span>
              Next key: <b>{next.toUpperCase()}</b>, {fingerFor(next)}
            </span>
            <span>
              {guide === "miss" ? "shows after a miss" : guide === "never" ? "hidden" : "always on"}
            </span>
          </figcaption>
          <div className={styles.keys} aria-hidden="true">
            {ROWS.map((row, index) => (
              <div key={row} className={styles.keyRow} style={{ "--row": index } as CSSProperties}>
                {[...row].map((key) => (
                  <span
                    key={key}
                    className={
                      key === next
                        ? styles.keyNext
                        : HOME_KEYS.includes(key)
                          ? styles.keyHome
                          : styles.key
                    }
                  >
                    {key}
                  </span>
                ))}
              </div>
            ))}
            <span className={styles.space} />
          </div>
        </figure>
      }
    />
  );
}

function Rhythm() {
  const { beat } = usePrefs();
  const [playing, setPlaying] = useState(false);
  const stop = useRef<number | undefined>(undefined);
  let pace: number | null = null;
  try {
    const stored = Number(window.localStorage.getItem(PACE_KEY));
    pace = stored > 0 ? stored : null;
  } catch {
    pace = null;
  }
  const interval = beatInterval(pace);
  useEffect(
    () => () => {
      stopBeat();
      window.clearTimeout(stop.current);
    },
    [],
  );
  const hear = () => {
    if (playing) {
      stopBeat();
      setPlaying(false);
      return;
    }
    startBeat(interval);
    setPlaying(true);
    stop.current = window.setTimeout(() => {
      stopBeat();
      setPlaying(false);
    }, interval * 8);
  };
  return (
    <Section
      index={at("rhythm")}
      id="rhythm"
      title="Rhythm"
      lead="A soft tick for each key in lessons. An even rhythm comes before speed."
      control={
        <Segmented
          label="Metronome"
          options={[
            ["on", "On in lessons"],
            ["off", "Off"],
          ]}
          value={beat ? "on" : "off"}
          onChange={(next) => setPref("beat", next === "on")}
        />
      }
      preview={
        <figure className={styles.metronome} style={{ "--beat": `${interval}ms` } as CSSProperties}>
          {/* The dots always keep the beat; the sound only plays when asked. */}
          <div className={styles.beatsOn} aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: eight fixed beats
              <span key={index} style={{ "--i": index } as CSSProperties} />
            ))}
          </div>
          <div className={styles.hear}>
            <button type="button" className={styles.play} onClick={hear} aria-pressed={playing}>
              {playing ? "Stop" : "Hear it"}
            </button>
            <span className={styles.lead}>
              One tick every {interval} ms,{" "}
              {pace === null
                ? "until it learns your rhythm."
                : "a little slower than your own rhythm."}
            </span>
          </div>
        </figure>
      }
    />
  );
}

/** Each typing choice in words, for the list of what was changed. */
const NAMES: Record<keyof typeof DEFAULT_TYPING, string> = {
  flowSeconds: "Length",
  stopOnError: "On a slip",
  backspace: "Backspace",
  pace: "Pace caret",
  paceWpm: "Pace caret speed",
  timer: "Time",
  liveWpm: "Live speed",
  liveAccuracy: "Live accuracy",
  caret: "Caret",
  smoothCaret: "Caret motion",
  fontSize: "Text size",
  keySound: "Key sound",
  errorSound: "Slip sound",
  learnWpm: "Learn target",
};

function shown(key: keyof typeof DEFAULT_TYPING, value: unknown): string {
  if (key === "stopOnError") return value ? "wait" : "move on";
  if (key === "smoothCaret") return value ? "glide" : "jump";
  if (key === "flowSeconds") return `${value} s`;
  if (key === "paceWpm" || key === "learnWpm") return `${value} wpm`;
  if (key === "fontSize") return String(value).toUpperCase();
  if (typeof value === "boolean") return value ? "on" : "off";
  return String(value);
}

function Data() {
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const choice = usePrefs();
  const file = useRef<HTMLInputElement>(null);
  const save = () => {
    const url = URL.createObjectURL(new Blob([exportPrefs()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "peckless-settings.json";
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Saved peckless-settings.json.");
  };
  const load = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      const count = importPrefs(await picked.text());
      setNotice(`Took ${count} settings from ${picked.name}.`);
    } catch {
      setNotice(`${picked.name} has no Peckless settings in it.`);
    }
    if (file.current) file.current.value = "";
  };
  const { targetWpm: _target, guide: _guide, beat: _beat, ...typing } = choice;
  const changed = Object.entries(typing).filter(
    ([key, value]) => DEFAULT_TYPING[key as keyof typeof DEFAULT_TYPING] !== value,
  );
  return (
    <Section
      index={at("data")}
      id="data"
      title="Your settings"
      lead="Keep a copy, move them to another browser, or start over."
      control={
        <div className={styles.rows}>
          <div className={styles.actions}>
            <button type="button" className={styles.action} onClick={save}>
              Export
            </button>
            <button type="button" className={styles.action} onClick={() => file.current?.click()}>
              Import
            </button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              className={styles.visuallyHidden}
              aria-label="Settings file to import"
              onChange={(event) => void load(event.target.files?.[0])}
            />
            <button
              type="button"
              className={confirm ? styles.actionDanger : styles.action}
              onClick={() => {
                if (!confirm) {
                  setConfirm(true);
                  return;
                }
                resetTyping();
                setConfirm(false);
                setNotice("Typing settings are back to their defaults.");
              }}
              onBlur={() => setConfirm(false)}
            >
              {confirm ? "Reset all of them?" : "Reset"}
            </button>
          </div>
          <p className={styles.lead} role="status">
            {notice ?? "Reset covers the typing choices above; your target, guide and beat stay."}
          </p>
        </div>
      }
      preview={
        <figure className={styles.changes}>
          <figcaption className={styles.previewLabel}>
            <span>Changed from the defaults</span>
            <span>
              <b>{changed.length}</b> of {Object.keys(typing).length}
            </span>
          </figcaption>
          {changed.length === 0 ? (
            <p className={styles.lead}>Everything is as it came.</p>
          ) : (
            <ul className={styles.changeList}>
              {changed.map(([key, value]) => (
                <li key={key}>
                  <span>{NAMES[key as keyof typeof NAMES]}</span>
                  <b>{shown(key as keyof typeof NAMES, value)}</b>
                </li>
              ))}
            </ul>
          )}
        </figure>
      }
    />
  );
}

/**
 * One preview for every typing choice: a line that types itself with all
 * of them at once, beside the four sections that change it, naming the
 * last choice made so the change is easy to spot.
 */
function LivePreview() {
  const choice = usePrefs();
  const [listening, setListening] = useState(false);
  const [changed, setChanged] = useState<string | null>(null);
  const before = useRef(choice);
  useEffect(() => {
    const previous = before.current;
    before.current = choice;
    const key = (Object.keys(NAMES) as (keyof typeof NAMES)[]).find(
      (name) => previous[name] !== choice[name],
    );
    if (!key) return;
    setChanged(`${NAMES[key]}: ${shown(key, choice[key])}`);
    const timer = window.setTimeout(() => setChanged(null), 2600);
    return () => window.clearTimeout(timer);
  }, [choice]);
  return (
    <aside className={styles.live} aria-label="Preview of your next run">
      <div className={styles.liveHead}>
        <span className={styles.previewLabel}>Your next run</span>
        <span className={styles.liveChanged} data-on={changed ? "" : undefined} role="status">
          {changed}
        </span>
      </div>
      <Demo
        prefs={choice}
        seconds={choice.flowSeconds}
        sound={listening}
        show={{ clock: true, live: true, pace: true }}
        label="A line typing itself with every typing setting applied"
      />
      <button
        type="button"
        className={styles.listenButton}
        aria-pressed={listening}
        onClick={() => setListening((on) => !on)}
      >
        {listening ? "Mute the preview" : "Hear the key sounds"}
      </button>
    </aside>
  );
}

export function SettingsPage({ saved }: { saved: boolean }) {
  const [query, setQuery] = useState("");
  const none = SECTIONS.every(
    (section) => !matches(query, `${section.title} ${TERMS[section.id]}`),
  );
  return (
    <Page
      title="Settings"
      subtitle={`Each one shows its effect before you type. ${
        saved
          ? "Changes follow you to every device."
          : "Sign in and changes follow you to every device."
      }`}
      sections={SECTIONS}
    >
      <label className={styles.search}>
        <span className={styles.visuallyHidden}>Search settings</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" />
        </svg>
        <input
          type="search"
          placeholder="Find a setting: caret, backspace, sound"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {none && <p className={styles.lead}>No setting matches "{query}".</p>}
      <SearchContext.Provider value={query}>
        {TYPING_IDS.some((id) => !query || matches(query, `${titleOf(id)} ${TERMS[id]}`)) && (
          <div className={styles.liveGroup}>
            <div className={styles.liveSections}>
              <Shown id="look">
                <Look />
              </Shown>
              <Shown id="runs">
                <Runs />
              </Shown>
              <Shown id="screen">
                <Screen />
              </Shown>
              <Shown id="sound">
                <Sound />
              </Shown>
            </div>
            <LivePreview />
          </div>
        )}
        <Shown id="pace">
          <Pace />
        </Shown>
        <Shown id="guide">
          <Guide />
        </Shown>
        <Shown id="rhythm">
          <Rhythm />
        </Shown>
        <Shown id="data">
          <Data />
        </Shown>
      </SearchContext.Provider>
    </Page>
  );
}
