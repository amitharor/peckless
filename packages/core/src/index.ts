export { CORPUS_VERSION, createRandom, generateWords, WORDS } from "./corpus.js";
export { fingerFor, HOME_KEYS, KEYBOARD_ROWS } from "./layout.js";
export {
  buildLessonStep,
  knownKeys,
  LESSONS,
  type Lesson,
  PASS_ACCURACY,
  STEP_NAMES,
  STEPS_PER_LESSON,
} from "./lessons.js";
export { CHARS_PER_WORD, type SessionSummary, summarizeSession } from "./metrics.js";
export {
  buildDrill,
  type DrillPlan,
  MIN_ATTEMPTS,
  MIN_ERRORS,
  rankTargets,
  type Target,
} from "./recommend.js";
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
export {
  applySession,
  decayFactor,
  emptyProfile,
  estimate,
  HALF_LIFE_DAYS,
  LEARNER_VERSION,
  PRIOR_FAILURES,
  PRIOR_SUCCESSES,
  type SkillEstimate,
  type SkillProfile,
  type SkillStat,
} from "./skills.js";

/** Bumped whenever a scoring rule in docs/data_and_metrics.md changes. */
export const SCORER_VERSION = "scorer_1";
