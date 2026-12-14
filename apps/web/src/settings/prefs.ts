import { useSyncExternalStore } from "react";
import { getState, settings, subscribe, write } from "../account/vault.js";

/**
 * How the typist likes to practice. Kept on the device for everyone and
 * with the account when signed in, so a choice follows them to every
 * device. The account's copy wins once there is one.
 */
export type GuideMode = "always" | "miss" | "never";

export const FLOW_LENGTHS = [15, 30, 60, 120] as const;
export type FlowSeconds = (typeof FLOW_LENGTHS)[number];

/**
 * Every choice that shapes a run, with the values it may take and its
 * default. One table, so validation, reset and import can't drift apart.
 */
export const TYPING = {
  flowSeconds: { values: FLOW_LENGTHS, fallback: 30 },
  /** A wrong key is scored, then the cursor waits for the right one. */
  stopOnError: { values: [false, true], fallback: false },
  /** When Backspace works: always, only inside the word, or never. */
  backspace: { values: ["any", "word", "never"], fallback: "any" },
  /** A second caret that moves at a steady speed to race against. */
  pace: { values: ["off", "average", "best", "target", "custom"], fallback: "off" },
  /** The pace caret's speed when it is set by hand. */
  paceWpm: { values: null, fallback: 60 },
  /** How the time left is shown while typing. */
  timer: { values: ["number", "bar", "off"], fallback: "number" },
  liveWpm: { values: [false, true], fallback: false },
  liveAccuracy: { values: [false, true], fallback: false },
  caret: { values: ["line", "block", "underline"], fallback: "line" },
  smoothCaret: { values: [true, false], fallback: true },
  fontSize: { values: ["s", "m", "l", "xl"], fallback: "m" },
  keySound: { values: ["off", "click", "thock"], fallback: "off" },
  errorSound: { values: [false, true], fallback: false },
  /** The speed each key must reach in Learn before it counts as learned. */
  learnWpm: { values: null, fallback: 35 },
} as const;

type Table = typeof TYPING;
export type TypingPrefs = {
  -readonly [K in keyof Table]: Table[K]["values"] extends ReadonlyArray<infer V> ? V : number;
};

export interface Prefs extends TypingPrefs {
  /** The speed every key is trained toward, or null to follow the typist. */
  readonly targetWpm: number | null;
  readonly guide: GuideMode;
  readonly beat: boolean;
}

export const DEFAULT_TYPING = Object.fromEntries(
  Object.entries(TYPING).map(([key, rule]) => [key, rule.fallback]),
) as TypingPrefs;

const MIN_PACE = 10;
const MAX_PACE = 250;

/** The stored value when it is one the setting allows, otherwise undefined. */
function valid<K extends keyof TypingPrefs>(key: K, value: unknown): TypingPrefs[K] | undefined {
  const rule = TYPING[key];
  if (rule.values === null) {
    return typeof value === "number" && value >= MIN_PACE && value <= MAX_PACE
      ? (Math.round(value) as TypingPrefs[K])
      : undefined;
  }
  return (rule.values as ReadonlyArray<unknown>).includes(value)
    ? (value as TypingPrefs[K])
    : undefined;
}

const KEY = "peckless.prefs.v1";
const LEGACY_GUIDE = "peckless.guide.v1";
const LEGACY_BEAT = "peckless.beat.v1";

function onDevice(): Partial<Record<keyof Prefs, unknown>> {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored) return JSON.parse(stored) as Partial<Record<keyof Prefs, unknown>>;
    // Earlier releases kept two switches of their own.
    return {
      guide: window.localStorage.getItem(LEGACY_GUIDE) === "on" ? "always" : "never",
      beat: window.localStorage.getItem(LEGACY_BEAT) === "on",
    };
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
let snapshot: Prefs | null = null;

function compute(): Prefs {
  const mine = onDevice();
  const account = getState().account ? settings() : null;
  const typing = { ...DEFAULT_TYPING };
  for (const key of Object.keys(TYPING) as (keyof TypingPrefs)[]) {
    const chosen =
      valid(key, account?.typing?.[key]) ??
      // Run length was stored on its own before the other typing choices.
      (key === "flowSeconds" ? valid(key, account?.flowSeconds) : undefined) ??
      valid(key, mine[key]);
    if (chosen !== undefined) (typing as Record<string, unknown>)[key] = chosen;
  }
  const guide = mine.guide;
  return {
    ...typing,
    targetWpm: account
      ? account.targetWpm
      : typeof mine.targetWpm === "number"
        ? mine.targetWpm
        : null,
    guide:
      account?.guide ??
      (guide === "always" || guide === "miss" || guide === "never" ? guide : "never"),
    beat: account?.beat ?? (typeof mine.beat === "boolean" ? mine.beat : false),
  };
}

export function prefs(): Prefs {
  const next = compute();
  if (!snapshot || JSON.stringify(snapshot) !== JSON.stringify(next)) snapshot = next;
  return snapshot;
}

function save(changes: Partial<Prefs>): void {
  const mine = { ...onDevice(), ...changes };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(mine));
  } catch {
    // The choice still holds for this visit.
  }
  if (getState().account) {
    const current = settings();
    const typing = { ...current.typing };
    const rest: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(changes)) {
      if (key in TYPING) typing[key] = value;
      else rest[key] = value;
    }
    write("settings", { ...current, ...rest, typing });
  }
  for (const listener of listeners) listener();
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  save({ [key]: value } as Partial<Prefs>);
}

/** Every typing choice back to its default; target, guide and beat stay. */
export function resetTyping(): void {
  save(DEFAULT_TYPING);
}

/** The choices as a file a typist can keep or move to another browser. */
export function exportPrefs(): string {
  const { targetWpm, guide, beat, ...typing } = prefs();
  return JSON.stringify({ peckless: 1, targetWpm, guide, beat, typing }, null, 2);
}

/** Takes back an exported file, keeping only values each setting allows. */
export function importPrefs(text: string): number {
  const data = JSON.parse(text) as Record<string, unknown>;
  const typing = (data.typing ?? {}) as Record<string, unknown>;
  const changes: Partial<Record<keyof Prefs, unknown>> = {};
  for (const key of Object.keys(TYPING) as (keyof TypingPrefs)[]) {
    const value = valid(key, typing[key]);
    if (value !== undefined) changes[key] = value;
  }
  if (data.targetWpm === null || (typeof data.targetWpm === "number" && data.targetWpm > 0)) {
    changes.targetWpm = data.targetWpm;
  }
  if (data.guide === "always" || data.guide === "miss" || data.guide === "never") {
    changes.guide = data.guide;
  }
  if (typeof data.beat === "boolean") changes.beat = data.beat;
  const count = Object.keys(changes).length;
  if (count === 0) throw new Error("no Peckless settings in this file");
  save(changes as Partial<Prefs>);
  return count;
}

function watch(listener: () => void): () => void {
  listeners.add(listener);
  const stop = subscribe(listener);
  return () => {
    listeners.delete(listener);
    stop();
  };
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(watch, prefs);
}
