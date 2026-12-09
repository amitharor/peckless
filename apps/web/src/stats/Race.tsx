import { median } from "@peckless/core";
import { type CSSProperties, useEffect, useState } from "react";
import styles from "./Extras.module.css";
import { reducedMotion, useSeen } from "./motion.js";
import type { Typed } from "./types.js";

/** Long enough that nobody runs out of words in the race. */
const TEXT =
  "slow hands learn the way first and the speed comes after it without asking you to rush the keys or look down at them while the words keep coming one after another until the line runs out and the next one starts again from the left";
/** The race runs in real time, so the gap you see is the gap you have. */
const SECONDS = 10;

const date = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Characters a speed covers in `seconds`: a word is five characters. */
const charsAt = (wpm: number, seconds: number) => (wpm * 5 * seconds) / 60;

function Lane({
  name,
  wpm,
  chars,
  lead,
  now,
}: {
  name: string;
  wpm: number;
  chars: number;
  /** Where the leading lane is: both lines slide together, so the gap shows. */
  lead: number;
  now?: boolean;
}) {
  const at = Math.min(TEXT.length, Math.floor(chars));
  return (
    <div className={styles.lane} data-now={now || undefined}>
      <span className={styles.laneName}>
        {name}
        <b>{Math.round(wpm)} wpm</b>
      </span>
      <div className={styles.laneTrack}>
        <p
          className={styles.laneText}
          style={{ "--at": Math.min(TEXT.length, Math.floor(lead)) } as CSSProperties}
          aria-hidden="true"
        >
          <span className={styles.laneDone}>{TEXT.slice(0, at)}</span>
          <i className={styles.laneCaret} />
          <span>{TEXT.slice(at)}</span>
        </p>
      </div>
    </div>
  );
}

/**
 * Your first ten runs against your last ten, typing the same words side by
 * side for ten seconds in real time. Each lane moves at that median speed.
 */
export function Race({ flow }: { flow: ReadonlyArray<Typed> }) {
  const speeds = flow.map((item) => item.s.wpm ?? 0);
  const then = median(speeds.slice(0, 10)) ?? 0;
  const now = median(speeds.slice(-10)) ?? 0;
  const [ref, seen] = useSeen<HTMLDivElement>(0.5);
  const [round, setRound] = useState(0);
  const [elapsed, setElapsed] = useState(() => (reducedMotion() ? SECONDS : 0));

  useEffect(() => {
    if (!seen || reducedMotion()) {
      if (seen) setElapsed(SECONDS);
      return;
    }
    // A new round restarts from zero; `round` only exists to trigger this.
    void round;
    let frame = 0;
    const start = performance.now();
    const tick = (time: number) => {
      const seconds = Math.min(SECONDS, (time - start) / 1000);
      setElapsed(seconds);
      if (seconds < SECONDS) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [seen, round]);

  const first = flow[0]?.at ?? 0;
  const tenth = flow[Math.min(9, flow.length - 1)]?.at ?? 0;
  const ahead = Math.round(charsAt(now, SECONDS) - charsAt(then, SECONDS));
  const done = elapsed >= SECONDS;

  return (
    <div ref={ref} className={styles.race}>
      <div className={styles.raceHead}>
        <span className={styles.raceClock}>
          <b>{Math.min(SECONDS, elapsed).toFixed(1)}</b> s of {SECONDS}
        </span>
        <button
          type="button"
          className={styles.raceAgain}
          disabled={!done}
          onClick={() => {
            setElapsed(0);
            setRound((value) => value + 1);
          }}
        >
          Race again
        </button>
      </div>
      <Lane
        name={`${date(first)}${tenth !== first ? ` to ${date(tenth)}` : ""}`}
        wpm={then}
        chars={charsAt(then, elapsed)}
        lead={charsAt(Math.max(then, now), elapsed)}
      />
      <Lane
        name="your last 10"
        wpm={now}
        chars={charsAt(now, elapsed)}
        lead={charsAt(Math.max(then, now), elapsed)}
        now
      />
      <p className={styles.raceResult} data-on={done || undefined} aria-live="polite">
        {done
          ? ahead > 0
            ? `Ten seconds in, you are ${ahead} characters ahead of where you started. Over a minute that is ${Math.round(now - then)} more words.`
            : ahead < 0
              ? `Ten seconds in, your first runs are ${-ahead} characters ahead.`
              : "Ten seconds in, it's a tie."
          : ""}
      </p>
    </div>
  );
}
