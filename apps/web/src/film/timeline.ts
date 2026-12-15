/**
 * The film's timeline as plain functions of time. The page reads the video's
 * clock and asks what should be on screen at that moment, so the words, the
 * numbers and the footage cannot drift apart, and a paused or replayed film
 * draws exactly the same frame.
 */
import { TAKE } from "./take.js";

export const END = 32.5;
export const END_CARD = 29.01;

/** A CSS cubic-bezier as a function from progress to eased progress. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const xAt = (t: number) => ((ax * t + bx) * t + cx) * t;
  const yAt = (t: number) => ((ay * t + by) * t + cy) * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 24; i++) {
      t = (lo + hi) / 2;
      if (xAt(t) < x) lo = t;
      else hi = t;
    }
    return yAt(t);
  };
}

export const clamp = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/** The opening: the same slip, typed three times. */
export function typedAt(t: number): { text: string; bad: boolean; slips: number; slipAt: number } {
  let text = "";
  let bad = false;
  let slips = 0;
  let slipAt = Number.NEGATIVE_INFINITY;
  for (const step of TAKE.typo) {
    if (step.at / 1000 > t) break;
    if (step.op === "bs") {
      text = text.slice(0, -1);
      bad = false;
    } else if (step.op === "err") {
      bad = true;
      slips = step.n ?? slips + 1;
      slipAt = step.at / 1000;
    } else if (step.op === "clear") {
      text = "";
      bad = false;
    } else text += step.op;
  }
  return { text, bad, slips, slipAt };
}

export type Card = "hook" | "habits" | "finds" | "keys" | "right" | "drill" | "end";

/** Each card, when it cuts in, and either when the next one replaces it or when it lifts away. */
export const CARDS: ReadonlyArray<{ card: Card; on: number; off?: number; lift?: number }> = [
  { card: "hook", on: 0, off: 3.0 },
  { card: "habits", on: 3.0, off: 4.5 },
  { card: "finds", on: 4.5, lift: TAKE.lifts[0] },
  { card: "keys", on: 11.5, lift: TAKE.lifts[1] },
  { card: "right", on: 19.0, lift: TAKE.lifts[2] },
  { card: "drill", on: 23.0, lift: TAKE.lifts[3] },
  { card: "end", on: END_CARD, off: Number.POSITIVE_INFINITY },
];

const LIFT = 0.38;

/** Whether a card is on screen at t, and how far it has lifted (0 to 1). */
export function cardAt(t: number, c: (typeof CARDS)[number]): { shown: boolean; lifted: number } {
  if (t < c.on) return { shown: false, lifted: 0 };
  if (c.lift !== undefined) {
    return { shown: t < c.lift + LIFT + 0.05, lifted: clamp((t - c.lift) / LIFT) };
  }
  return { shown: t < (c.off ?? Number.POSITIVE_INFINITY), lifted: 0 };
}

export type Panel = (typeof TAKE.panels)[number];

/** The slab of numbers: which one is showing, since when, and when it first slid in. */
export function panelAt(t: number): { panel: Panel; slidIn: number } | null {
  let current: Panel | null = null;
  for (const p of TAKE.panels) if (t >= p.t) current = p;
  if (!current) return null;
  const off = TAKE.panelOff.filter((o) => o <= t).pop() ?? Number.NEGATIVE_INFINITY;
  if (current.t <= off) return null;
  const first = TAKE.panels.find((p) => p.t > off && p.t <= t) ?? current;
  return { panel: current, slidIn: first.t };
}

/** The caption chip at t, if any. */
export function chipAt(t: number): { text: string; since: number } | null {
  let current: (typeof TAKE.chips)[number] | null = null;
  for (const c of TAKE.chips) if (t >= c.t) current = c;
  return current?.text ? { text: current.text, since: t - current.t } : null;
}

/** A ring that marks a moment in the footage, in the footage's own 1280 by 720 pixels. */
export function ringAt(t: number): { x: number; y: number; progress: number } | null {
  const ring = TAKE.rings.find((r) => t >= r.t && t < r.t + 0.52);
  return ring ? { x: ring.x, y: ring.y, progress: (t - ring.t) / 0.52 } : null;
}

/** On a phone only half the footage fits: where to look, changing only under a card. */
const FOCUS: ReadonlyArray<readonly [number, number]> = [
  [0, 600],
  [9.9, 330],
  [11.6, 290],
  [19.2, 380],
  [23.2, 640],
];
export function focusAt(t: number): number {
  let x = FOCUS[0]?.[1] ?? 640;
  for (const [at, fx] of FOCUS) if (t >= at) x = fx;
  return Math.max(330, Math.min(950, x));
}

/** A number counting up, easing out, as the cut drew it. */
export function countUp(from: number, to: number, since: number, seconds: number): number {
  return lerp(from, to, 1 - (1 - clamp(since / seconds)) ** 3);
}
