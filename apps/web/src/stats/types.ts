import type { ErrorKind } from "@peckless/core";
import type { Run } from "../account/vault.js";

/** What a saved run's summary may hold; older runs have fewer fields. */
export interface Summary {
  readonly wpm?: number;
  /** The length the run was set to; older runs were all 30 s. */
  readonly durationMs?: number | null;
  readonly perSecond?: {
    readonly wpm: ReadonlyArray<number>;
    readonly raw: ReadonlyArray<number>;
    readonly slips: ReadonlyArray<number>;
  } | null;
  readonly consistency?: number | null;
  readonly chars?: {
    readonly correct: number;
    readonly incorrect: number;
    readonly extra: number;
    readonly missed: number;
  } | null;
  readonly rawWpm?: number;
  readonly elapsedMs?: number;
  readonly firstAttemptAccuracy?: number | null;
  readonly positionsAttempted?: number;
  readonly comparable?: boolean;
  readonly errorKinds?: Partial<Record<ErrorKind, number>>;
  readonly thirds?: readonly [number, number, number] | null;
  readonly peakWpm?: number | null;
  readonly evenness?: number | null;
  readonly gaps?: ReadonlyArray<number>;
  /** Per word typed in full: times, first try slips, clean ms, timed times. */
  readonly words?: Readonly<
    Record<string, readonly [seen: number, missed: number, ms: number, timed: number]>
  >;
  /** Per key in this run: first tries, first try slips, mean clean ms. */
  readonly keys?: Readonly<
    Record<string, readonly [attempts: number, errors: number, cleanMs: number | null]>
  >;
}

export interface Typed {
  readonly run: Run;
  readonly at: number;
  readonly s: Summary;
  /** Total practice minutes, every mode, when this run ended. */
  readonly practiced: number;
}
