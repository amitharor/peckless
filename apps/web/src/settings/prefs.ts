import { useSyncExternalStore } from "react";
import { getState, settings, subscribe, write } from "../account/vault.js";

/**
 * How the typist likes to practice. Kept on the device for everyone and
 * with the account when signed in, so a choice follows them to every
 * device. The account's copy wins once there is one.
 */
export type GuideMode = "always" | "miss" | "never";

export interface Prefs {
  /** The speed every key is trained toward, or null to follow the typist. */
  readonly targetWpm: number | null;
  readonly guide: GuideMode;
  readonly beat: boolean;
  /** How long a Flow or Code run lasts, in seconds. */
  readonly flowSeconds: FlowSeconds;
}

export const FLOW_LENGTHS = [15, 30, 60, 120] as const;
export type FlowSeconds = (typeof FLOW_LENGTHS)[number];

const isLength = (value: unknown): value is FlowSeconds =>
  FLOW_LENGTHS.includes(value as FlowSeconds);

const KEY = "peckless.prefs.v1";
const LEGACY_GUIDE = "peckless.guide.v1";
const LEGACY_BEAT = "peckless.beat.v1";

function onDevice(): Partial<Prefs> {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored) return JSON.parse(stored) as Partial<Prefs>;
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
  return {
    targetWpm: account ? account.targetWpm : (mine.targetWpm ?? null),
    guide: account?.guide ?? mine.guide ?? "never",
    beat: account?.beat ?? mine.beat ?? false,
    flowSeconds: isLength(account?.flowSeconds)
      ? account.flowSeconds
      : isLength(mine.flowSeconds)
        ? mine.flowSeconds
        : 30,
  };
}

export function prefs(): Prefs {
  const next = compute();
  if (!snapshot || JSON.stringify(snapshot) !== JSON.stringify(next)) snapshot = next;
  return snapshot;
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  const mine = { ...onDevice(), [key]: value };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(mine));
  } catch {
    // The choice still holds for this visit.
  }
  if (getState().account) write("settings", { ...settings(), [key]: value });
  for (const listener of listeners) listener();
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
