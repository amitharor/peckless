import type { CSSProperties } from "react";
import { type PersonalRecord, weekRecap } from "./filters.js";
import { motion, nth, Stage } from "./motion.js";
import styles from "./Recap.module.css";
import { recordWords } from "./Records.js";
import type { Typed } from "./types.js";

type Recap = ReturnType<typeof weekRecap>;

const date = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const weekday = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" });
const minutesText = (minutes: number) =>
  minutes >= 60
    ? `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`
    : `${Math.round(minutes)} min`;
const signed = (value: number) => `${value > 0 ? "+" : ""}${Math.round(value)}`;

/** The week's lines, worded once for the card and the image. */
function lines(recap: Recap, length: number) {
  const change = recap.wpm !== null && recap.lastWpm !== null ? recap.wpm - recap.lastWpm : null;
  const headline =
    change !== null && Math.round(change) !== 0
      ? {
          big: `${signed(change)} wpm`,
          small: `${Math.round(recap.wpm ?? 0)} wpm median in ${length} s Flow, against ${Math.round(recap.lastWpm ?? 0)} the week before`,
        }
      : recap.wpm !== null
        ? { big: `${Math.round(recap.wpm)} wpm`, small: `median in ${length} s Flow` }
        : { big: minutesText(recap.minutes), small: "typed this week" };
  const minutesChange = recap.minutes - recap.lastMinutes;
  const facts = [
    `${minutesText(recap.minutes)} typed${recap.lastMinutes > 0 && Math.round(minutesChange) !== 0 ? ` (${signed(minutesChange)} min)` : ""}`,
    `${recap.runs} ${recap.runs === 1 ? "run" : "runs"}`,
    `${recap.practised} of 7 days`,
    ...(recap.lessons > 0
      ? [`${recap.lessons} Learn ${recap.lessons === 1 ? "lesson" : "lessons"}`]
      : []),
  ];
  const records = recap.records.map((record: PersonalRecord) => {
    const said = recordWords(record, length);
    return `${said.name}: ${said.value}`;
  });
  return { headline, facts, records, range: `${date(recap.from)} to ${date(recap.to)}` };
}

const INK = "#1b1530";
const PAPER = "#fbf3e4";
const YOLK = "#ffb81c";
const SOFT = "#b9b1c9";

/** Draws the card as a 1200 by 675 image, in the app's own fonts. */
async function drawCard(recap: Recap, length: number): Promise<Blob | null> {
  await document.fonts.ready;
  const root = getComputedStyle(document.documentElement);
  const ui = root.getPropertyValue("--font-ui").trim() || "system-ui, sans-serif";
  const mono = root.getPropertyValue("--font-type").trim() || "monospace";
  const said = lines(recap, length);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 675;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.fillStyle = INK;
  g.fillRect(0, 0, 1200, 675);
  // The sun from the app's corner.
  g.fillStyle = YOLK;
  g.beginPath();
  g.arc(1150, 40, 170, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = SOFT;
  g.font = `600 30px ${ui}`;
  g.fillText(`Your week · ${said.range}`, 72, 100);
  g.fillStyle = YOLK;
  // Text shrinks to fit the card rather than run off it.
  const shrinkToFit = (text: string, weight: number, size: number, max: number) => {
    let px = size;
    g.font = `${weight} ${px}px ${ui}`;
    while (px > 16 && g.measureText(text).width > max) {
      px -= 2;
      g.font = `${weight} ${px}px ${ui}`;
    }
  };
  shrinkToFit(said.headline.big, 800, 150, 900);
  g.fillText(said.headline.big, 66, 255);
  g.fillStyle = PAPER;
  shrinkToFit(said.headline.small, 600, 32, 1056);
  g.fillText(said.headline.small, 72, 310);
  const facts = said.facts.join("   ·   ");
  shrinkToFit(facts, 700, 34, 1056);
  g.fillText(facts, 72, 385);
  // Minutes each day.
  const top = Math.max(1, ...recap.days.map((day) => day.minutes));
  recap.days.forEach((day, index) => {
    const x = 72 + index * 74;
    const h = Math.max(6, (day.minutes / top) * 150);
    g.fillStyle = day.minutes > 0 ? YOLK : "#3a3350";
    g.beginPath();
    g.roundRect(x, 600 - h, 52, h, 10);
    g.fill();
    g.fillStyle = SOFT;
    g.font = `600 22px ${mono}`;
    g.fillText(weekday(day.day), x + 18, 636);
  });
  // Records, on the right.
  g.font = `700 26px ${ui}`;
  said.records.slice(0, 4).forEach((text, index) => {
    const y = 470 + index * 50;
    const width = g.measureText(text).width + 40;
    g.fillStyle = YOLK;
    g.beginPath();
    g.roundRect(1128 - width, y, width, 40, 20);
    g.fill();
    g.fillStyle = INK;
    g.fillText(text, 1148 - width, y + 28);
  });
  if (said.records.length > 0) {
    g.fillStyle = SOFT;
    g.font = `600 24px ${ui}`;
    const label = said.records.length === 1 ? "New record" : "New records";
    g.fillText(label, 1128 - g.measureText(label).width, 450);
  }
  g.fillStyle = PAPER;
  g.font = `800 34px ${ui}`;
  g.fillText("peckless", 1128 - g.measureText("peckless").width, 636);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

async function saveImage(recap: Recap, length: number) {
  const blob = await drawCard(recap, length);
  if (!blob) return;
  const name = `peckless week ${new Date(recap.to).toISOString().slice(0, 10)}.png`;
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "My typing week" });
      return;
    } catch {
      // Closed the share sheet: fall back to a download.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** The last seven days on one card, ready to save or share as an image. */
export function Recap({
  typed,
  now,
  length,
}: {
  typed: ReadonlyArray<Typed>;
  now: number;
  length: number;
}) {
  const recap = weekRecap(typed, now, length);
  const said = lines(recap, length);
  const top = Math.max(1, ...recap.days.map((day) => day.minutes));
  return (
    <figure className={styles.card}>
      <span className={styles.sun} aria-hidden="true" />
      <figcaption className={styles.range}>Your week · {said.range}</figcaption>
      <strong className={styles.big}>{said.headline.big}</strong>
      <span className={styles.small}>{said.headline.small}</span>
      <p className={styles.facts}>
        {said.facts.map((fact) => (
          <span key={fact}>{fact}</span>
        ))}
      </p>
      <div className={styles.bottom}>
        <Stage as="ol" className={styles.days} aria-label="Minutes typed each day">
          {recap.days.map((day, index) => (
            <li key={day.day} aria-label={`${weekday(day.day)}: ${Math.round(day.minutes)} min`}>
              <i
                className={motion.grow}
                data-empty={day.minutes === 0 || undefined}
                style={
                  nth(index, { "--share": day.minutes / top, "--step": "80ms" }) as CSSProperties
                }
              />
              <span aria-hidden="true">{weekday(day.day)}</span>
            </li>
          ))}
        </Stage>
        {said.records.length > 0 && (
          <ul className={styles.records} aria-label="Records set this week">
            {said.records.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}
      </div>
      <button type="button" className={styles.save} onClick={() => void saveImage(recap, length)}>
        Save as image
      </button>
    </figure>
  );
}
