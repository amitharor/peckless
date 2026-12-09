import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { playKey, playMiss, playThock } from "../practice/sound.js";
import styles from "./Demo.module.css";
import type { Prefs } from "./prefs.js";

/**
 * A line that types itself with the chosen settings, so each one shows
 * what it does before a real run: the caret's shape and glide, the size of
 * the text, the clock and live numbers, the pace caret, and what happens
 * on a slip. It loops, and it changes the moment a setting does.
 */

const PHRASE = "steady hands make fast words";
/** The letter the demo typist slips on, and the key it hits instead. */
const SLIP_AT = PHRASE.indexOf("k");
const SLIP_KEY = "j";
const KEY_MS = 150;
const PACE_MS = 135;
const REST_MS = 1400;

type Mark = "pending" | "correct" | "incorrect" | "fixed" | "miss";

interface Frame {
  readonly marks: Mark[];
  readonly typed: (string | null)[];
  readonly cursor: number;
  /** Milliseconds since the first key of this loop. */
  readonly at: number;
  /** Something to flash: a key sound or a slip. */
  readonly pulse: "key" | "slip" | null;
}

type Step = { readonly wait: number; readonly frame: Frame };

/** The whole loop as a list of frames, worked out once per choice. */
function script(choice: Pick<Prefs, "stopOnError" | "backspace">): Step[] {
  const marks: Mark[] = [...PHRASE].map(() => "pending");
  const typed: (string | null)[] = [...PHRASE].map(() => null);
  let cursor = 0;
  let at = 0;
  const steps: Step[] = [];
  const push = (wait: number, pulse: Frame["pulse"]) => {
    at += wait;
    steps.push({ wait, frame: { marks: [...marks], typed: [...typed], cursor, at, pulse } });
  };
  const type = (char: string, wait = KEY_MS) => {
    typed[cursor] = char;
    const right = char === PHRASE[cursor];
    marks[cursor] = right ? (marks[cursor] === "miss" ? "fixed" : "correct") : "incorrect";
    cursor++;
    push(wait, right ? "key" : "slip");
  };
  while (cursor < PHRASE.length) {
    if (cursor !== SLIP_AT) {
      type(PHRASE[cursor] ?? "");
      continue;
    }
    if (choice.stopOnError) {
      // The wrong key is scored, and the caret waits for the right one.
      marks[cursor] = "miss";
      push(KEY_MS, "slip");
      push(500, null);
      typed[cursor] = PHRASE[cursor] ?? "";
      marks[cursor] = "fixed";
      cursor++;
      push(KEY_MS, "key");
      continue;
    }
    type(SLIP_KEY);
    type(PHRASE[cursor] ?? "");
    if (choice.backspace === "never") continue;
    // Notice, go back two, and type them again.
    push(380, null);
    for (let back = 0; back < 2; back++) {
      cursor--;
      typed[cursor] = null;
      marks[cursor] = cursor === SLIP_AT ? "miss" : "pending";
      push(110, null);
    }
    type(PHRASE[cursor] ?? "");
    type(PHRASE[cursor] ?? "");
  }
  push(REST_MS, null);
  return steps;
}

const blank: Frame = {
  marks: [...PHRASE].map(() => "pending"),
  typed: [...PHRASE].map(() => null),
  cursor: 0,
  at: 0,
  pulse: null,
};

export function Demo({
  prefs,
  seconds = 30,
  sound = false,
  show = {},
  label,
}: {
  prefs: Prefs;
  /** Run length for the clock shown above the line. */
  seconds?: number;
  /** Play the chosen key sounds as it types; only after the typist asks. */
  sound?: boolean;
  /** Which parts to draw: each section shows the ones it changes. */
  show?: { clock?: boolean; live?: boolean; pace?: boolean };
  label: string;
}) {
  const [frame, setFrame] = useState<Frame>(blank);
  const [paceAt, setPaceAt] = useState(0);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const [spots, setSpots] = useState<{ x: number; y: number; w: number }[]>([]);
  const soundRef = useRef({ on: sound, keySound: prefs.keySound, errorSound: prefs.errorSound });
  soundRef.current = { on: sound, keySound: prefs.keySound, errorSound: prefs.errorSound };

  // Restart the loop whenever a choice changes what the typist would see.
  const { stopOnError, backspace } = prefs;
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const steps = script({ stopOnError, backspace });
      setFrame(steps[Math.floor(steps.length * 0.55)]?.frame ?? blank);
      return;
    }
    const steps = script({ stopOnError, backspace });
    let index = 0;
    let timer = 0;
    const next = () => {
      const step = steps[index];
      if (!step) {
        index = 0;
        setFrame(blank);
        timer = window.setTimeout(next, 600);
        return;
      }
      setFrame(step.frame);
      const { on, keySound, errorSound } = soundRef.current;
      if (on && step.frame.pulse === "slip" && errorSound) playMiss();
      else if (on && step.frame.pulse === "key" && keySound === "click") playKey();
      else if (on && step.frame.pulse === "key" && keySound === "thock") playThock();
      index++;
      timer = window.setTimeout(next, steps[index]?.wait ?? 600);
    };
    timer = window.setTimeout(next, 500);
    return () => window.clearTimeout(timer);
  }, [stopOnError, backspace]);

  // The pace caret keeps its own steady clock, started with the first key.
  const atRef = useRef(frame.at);
  atRef.current = frame.at;
  const fresh = frame.cursor === 0;
  useEffect(() => {
    if (!show.pace || fresh) {
      setPaceAt(0);
      return;
    }
    const started = performance.now() - atRef.current;
    let handle = 0;
    const step = () => {
      setPaceAt(Math.min(PHRASE.length, (performance.now() - started) / PACE_MS));
      handle = requestAnimationFrame(step);
    };
    handle = requestAnimationFrame(step);
    // Only a fresh loop restarts it; each key leaves it running.
    return () => cancelAnimationFrame(handle);
  }, [show.pace, fresh]);

  // Where each letter sits, read again when the size of the text changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the font size moves every letter
  useLayoutEffect(() => {
    const line = lineRef.current;
    if (!line) return;
    const measure = () =>
      setSpots(
        [...line.querySelectorAll<HTMLElement>("[data-letter]")].map((span) => ({
          x: span.offsetLeft,
          y: span.offsetTop,
          w: span.offsetWidth,
        })),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(line);
    return () => observer.disconnect();
  }, [prefs.fontSize]);

  const spotAt = (index: number) => {
    const at = spots[Math.min(index, spots.length - 1)];
    if (!at) return { x: 0, y: 0 };
    return index >= spots.length ? { x: at.x + at.w, y: at.y } : { x: at.x, y: at.y };
  };
  const caret = spotAt(frame.cursor);
  const whole = Math.floor(paceAt);
  const from = spotAt(whole);
  const to = spotAt(whole + 1);
  const pace =
    to.y === from.y
      ? { x: from.x + (to.x - from.x) * (paceAt - whole), y: from.y }
      : { x: from.x, y: from.y };
  const elapsed = frame.at / 1000;
  const typedRight = frame.marks.filter((mark) => mark === "correct" || mark === "fixed").length;
  const tried = frame.marks.filter((mark) => mark !== "pending").length;
  const firstRight = frame.marks.filter((mark) => mark === "correct").length;
  const wpm = elapsed > 0.3 ? Math.round(typedRight / 5 / (elapsed / 60)) : 0;
  const accuracy = tried ? Math.round((firstRight / tried) * 100) : 100;
  const left = Math.max(0, Math.ceil(seconds - elapsed));

  return (
    <figure
      className={styles.demo}
      data-caret={prefs.caret}
      data-smooth={prefs.smoothCaret ? undefined : "off"}
      data-font={prefs.fontSize}
      data-timer={prefs.timer}
      aria-label={label}
    >
      {(show.clock || show.live) && (
        <div className={styles.hud} aria-hidden="true">
          {show.clock && prefs.timer === "number" && (
            <span className={styles.clock}>
              <b>{left}</b> seconds left
            </span>
          )}
          {show.clock && prefs.timer === "off" && <span className={styles.clockOff}>no clock</span>}
          <span className={styles.liveNumbers}>
            {show.live && prefs.liveWpm && (
              <span>
                <b>{wpm}</b> wpm
              </span>
            )}
            {show.live && prefs.liveAccuracy && (
              <span>
                <b>{accuracy}%</b> first try
              </span>
            )}
          </span>
        </div>
      )}
      {show.clock && prefs.timer === "bar" && (
        <span className={styles.track} aria-hidden="true">
          <span
            className={styles.fill}
            style={{ transform: `scaleX(${Math.min(1, elapsed / seconds)})` }}
          />
        </span>
      )}
      <div className={styles.stage} aria-hidden="true">
        {show.pace && prefs.pace !== "off" && frame.cursor > 0 && (
          <span
            className={styles.pace}
            style={{ transform: `translate(${pace.x}px, ${pace.y}px)` }}
          />
        )}
        <span
          className={styles.caret}
          style={{ transform: `translate(${caret.x}px, ${caret.y}px)` }}
        >
          <span className={styles.bar} />
        </span>
        <p ref={lineRef} className={styles.line}>
          {[...PHRASE].map((char, index) => {
            const mark = frame.marks[index] ?? "pending";
            const shown = mark === "incorrect" ? (frame.typed[index] ?? char) : char;
            return (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: one span per letter of a fixed phrase
                key={index}
                data-letter
                className={styles[mark]}
                data-pulse={
                  index === frame.cursor - 1 && frame.pulse === "key" && sound ? "" : undefined
                }
              >
                {shown}
              </span>
            );
          })}
        </p>
      </div>
    </figure>
  );
}
