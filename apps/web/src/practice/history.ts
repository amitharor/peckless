import { CORPUS_VERSION, SCORER_VERSION, type SessionSummary } from "@peckless/core";

/**
 * Local history for the first release. This is a convenience list in
 * localStorage; the IndexedDB outbox and cloud sync replace it in M2.
 */

export interface HistoryEntry {
  readonly finishedAt: string;
  readonly durationMs: number;
  readonly wpm: number;
  readonly rawWpm: number;
  readonly firstAttemptAccuracy: number | null;
  readonly corrections: number;
  readonly comparable: boolean;
  readonly scorerVersion: string;
  readonly corpusVersion: string;
}

const STORAGE_KEY = "peckless.history.v1";
const MAX_ENTRIES = 200;

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

/** Returns the new history and whether it was actually saved on this device. */
export function recordSession(
  summary: SessionSummary,
  durationMs: number,
): { history: HistoryEntry[]; saved: boolean } {
  const entry: HistoryEntry = {
    finishedAt: new Date().toISOString(),
    durationMs,
    wpm: summary.wpm,
    rawWpm: summary.rawWpm,
    firstAttemptAccuracy: summary.firstAttemptAccuracy,
    corrections: summary.corrections,
    comparable: summary.comparable,
    scorerVersion: SCORER_VERSION,
    corpusVersion: CORPUS_VERSION,
  };
  const history = [entry, ...loadHistory()].slice(0, MAX_ENTRIES);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    return { history, saved: true };
  } catch {
    return { history, saved: false };
  }
}

/** Best comparable speed for one test length, or null when there is none. */
export function bestWpm(history: ReadonlyArray<HistoryEntry>, durationMs: number): number | null {
  const speeds = history
    .filter((entry) => entry.comparable && entry.durationMs === durationMs)
    .map((entry) => entry.wpm);
  return speeds.length === 0 ? null : Math.max(...speeds);
}
