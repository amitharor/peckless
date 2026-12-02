export { CORPUS_VERSION, createRandom, generateWords, SEED_WORDS } from "./corpus.js";
export { CHARS_PER_WORD, type SessionSummary, summarizeSession } from "./metrics.js";
export {
  type AttemptRecord,
  createSession,
  type FinishReason,
  type FirstAttempt,
  reduceSession,
  replaySession,
  type SessionEvent,
  type SessionFlags,
  type SessionOptions,
  type SessionState,
  type SessionStatus,
} from "./session.js";

/** Bumped whenever a scoring rule in docs/data_and_metrics.md changes. */
export const SCORER_VERSION = "scorer_1";
