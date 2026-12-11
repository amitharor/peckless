import { CORPUS_VERSION, SCORER_VERSION, type SessionSummary } from "@peckless/core";
import { read, write } from "../account/vault.js";

/** Recent Flow results. Where they are kept is the vault's business. */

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
  /** Speed in each third of the run, for stamina. Older entries lack it. */
  readonly thirds?: readonly [number, number, number] | null;
  /** Correct characters at the end of each second, for the ghost caret. Older entries lack it. */
  readonly chars?: ReadonlyArray<number>;
}

const MAX_ENTRIES = 200;

export function loadHistory(): HistoryEntry[] {
  const stored = read<unknown>("history");
  return Array.isArray(stored) ? (stored as HistoryEntry[]) : [];
}

/** Returns the new history and whether it will outlive this tab. */
export function recordSession(
  summary: SessionSummary,
  durationMs: number,
  thirds: readonly [number, number, number] | null = null,
  chars: ReadonlyArray<number> | null = null,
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
    thirds,
    ...(chars ? { chars } : {}),
  };
  const history = [entry, ...loadHistory()].slice(0, MAX_ENTRIES);
  return { history, saved: write("history", history) };
}

/** Best comparable speed for one test length, or null when there is none. */
export function bestWpm(history: ReadonlyArray<HistoryEntry>, durationMs: number): number | null {
  const speeds = history
    .filter((entry) => entry.comparable && entry.durationMs === durationMs)
    .map((entry) => entry.wpm);
  return speeds.length === 0 ? null : Math.max(...speeds);
}
