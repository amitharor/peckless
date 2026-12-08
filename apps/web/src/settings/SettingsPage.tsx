import { HOME_KEYS } from "@peckless/core";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { applyTheme, loadTheme, type Theme } from "../menu/theme.js";
import { beatInterval, startBeat, stopBeat } from "../practice/beat.js";
import { loadHistory } from "../practice/history.js";
import { targetWpm } from "../practice/target.js";
import { type GuideMode, setPref, usePrefs } from "./prefs.js";
import styles from "./Settings.module.css";

/**
 * Settings as a page where every choice shows its effect before you leave
 * it: the theme on a line of typing, the target against your own runs, the
 * guide on a keyboard, the metronome you can hear.
 */

const SECTIONS = [
  { id: "look", title: "Look" },
  { id: "pace", title: "Pace" },
  { id: "guide", title: "Guide" },
  { id: "rhythm", title: "Rhythm" },
] as const;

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

function Section({
  index,
  id,
  title,
  lead,
  control,
  preview,
}: {
  index: number;
  id: string;
  title: string;
  lead: string;
  control: React.ReactNode;
  preview: React.ReactNode;
}) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <div className={styles.sectionText}>
        <span className={styles.number}>0{index + 1}</span>
        <h2 id={`${id}-title`} className={styles.sectionTitle}>
          {title}
        </h2>
        <p className={styles.lead}>{lead}</p>
        {control}
      </div>
      <div className={styles.preview}>{preview}</div>
    </section>
  );
}

const THEMES: ReadonlyArray<readonly [Theme, string]> = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "Device"],
];

function Look() {
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const choose = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };
  return (
    <Section
      index={0}
      id="look"
      title="Look"
      lead="Light, dark, or whatever your device is set to."
      control={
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
      }
      preview={
        <figure className={styles.sample}>
          <figcaption className={styles.previewLabel}>How your next run looks</figcaption>
          <p className={styles.sampleLine}>
            <span>steady hands </span>
            <span className={styles.sampleSlip}>mak</span>
            <span className={styles.sampleCaret} aria-hidden="true" />
            <span className={styles.samplePending}>e fast words</span>
          </p>
          <p className={styles.legend}>
            <span>
              <b>ink</b> typed
            </span>
            <span>
              <b className={styles.legendSlip}>wavy</b> a slip
            </span>
            <span>
              <b className={styles.legendCaret}>bar</b> you are here
            </span>
          </p>
        </figure>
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
      index={1}
      id="pace"
      title="Pace"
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

function Guide() {
  const { guide } = usePrefs();
  return (
    <Section
      index={2}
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
        <figure className={styles.board} data-guide={guide}>
          <figcaption className={styles.previewLabel}>
            <span>
              Next key: <b>F</b>, left index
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
                      key === "f"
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
      index={3}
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
          <div className={playing ? styles.beatsOn : styles.beats} aria-hidden="true">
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

export function SettingsPage({ saved }: { saved: boolean }) {
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    for (const { id } of SECTIONS) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>Settings</h1>
          <p className={styles.subtitle}>
            Each one shows its effect before you type.{" "}
            {saved
              ? "Changes follow you to every device."
              : "Sign in and changes follow you to every device."}
          </p>
        </div>
      </div>
      <div className={styles.body}>
        <nav className={styles.index} aria-label="Sections">
          {SECTIONS.map((section, index) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className={active === section.id ? styles.indexOn : styles.indexItem}
              aria-current={active === section.id ? "true" : undefined}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(section.id)?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <span className={styles.indexNumber}>0{index + 1}</span>
              {section.title}
            </a>
          ))}
        </nav>
        <div className={styles.sections}>
          <Look />
          <Pace />
          <Guide />
          <Rhythm />
        </div>
      </div>
    </div>
  );
}
