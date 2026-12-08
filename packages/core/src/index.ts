export {
  FINGER_ORDER,
  type Group,
  handsBreakdown,
  type LearningCurve,
  learningCurve,
  stamina,
  thirdsOf,
} from "./analysis.js";
export {
  CODE_LANGUAGES,
  CODE_VERSION,
  type CodeLanguage,
  codeLines,
  generateCode,
} from "./code.js";
export {
  COMMON_WORDS,
  CORPUS_VERSION,
  createRandom,
  generateWords,
  WORDS,
} from "./corpus.js";
export {
  BADGES,
  type Badge,
  buildScreen,
  DAILY_GOAL_MS,
  dayStreak,
  earnedBadges,
  LEVELS,
  lessonScreens,
  lessonTitle,
  levelFor,
  MAX_STARS,
  type Progress,
  type Screen,
  type ScreenKind,
  starsFor,
  UNITS,
  type Unit,
  XP_PER_LEVEL,
  xpFor,
} from "./course.js";
export { classifyError, ERROR_HELP, type ErrorKind, summarizeErrors } from "./errors.js";
export {
  type FingerMap,
  fingerDrillWords,
  fingerMap,
  MIN_PAIRS_FOR_FINGERS,
} from "./fingers.js";
export { type BrowserEdit, type Edit, interpretEdit } from "./input.js";
export {
  baseKey,
  fingerFor,
  GUIDE_ROWS,
  HOME_KEYS,
  homeKeyFor,
  KEYBOARD_ROWS,
  keyName,
  needsShift,
  SHIFT_LEFT,
  SHIFT_RIGHT,
  shifted,
  shiftFor,
  teachKey,
} from "./layout.js";
export {
  ALL_KEYS,
  buildPlacement,
  type KeyProgress,
  type KeyStatus,
  keyProgress,
  type LearnPlan,
  PATH,
  PATH_KEYS,
  placeKeys,
  planLesson,
  SOLID_ATTEMPTS,
  SOLID_ERROR_RATE,
} from "./mastery.js";
export { CHARS_PER_WORD, type SessionSummary, summarizeSession } from "./metrics.js";
export {
  calibration,
  calibrationError,
  describe,
  emptyModel,
  expectedMs,
  type Factor,
  FEATURES,
  type FeatureId,
  factors,
  hardestWords,
  type Keystroke,
  keystrokes,
  MODEL_READY,
  MODEL_VERSION,
  type ModelQuality,
  modelQuality,
  slipChance,
  type TypistModel,
  trainModel,
  wordDifficulty,
} from "./model.js";
export {
  buildDrill,
  buildWordDrill,
  type DrillPlan,
  MIN_ATTEMPTS,
  MIN_ERRORS,
  rankTargets,
  SLOW_MARGIN,
  type Target,
} from "./recommend.js";
export { cleanGaps, type Rhythm, rhythmOf } from "./rhythm.js";
export {
  type AttemptRecord,
  createSession,
  type FinishReason,
  type FirstAttempt,
  MAX_EXTRAS,
  reduceSession,
  replaySession,
  type SessionEvent,
  type SessionFlags,
  type SessionOptions,
  type SessionState,
  type SessionStatus,
  type ShiftSide,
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
  type Review,
  reviewsDue,
  type SkillEstimate,
  type SkillProfile,
  type SkillStat,
} from "./skills.js";
export {
  autoTargetWpm,
  DEFAULT_TARGET_WPM,
  type Forecast,
  forecast,
  type KeyOutcome,
  keyOutcomes,
  MAX_TARGET_WPM,
  MIN_TARGET_WPM,
  missedWords,
  msFromWpm,
  wpmFromMs,
} from "./speed.js";
export {
  DAY_PARTS,
  dayOf,
  difference,
  histogram,
  linearFit,
  mean,
  median,
  medianInterval,
  quantile,
  streaks,
  type TimedRun,
  timeOfDay,
  warmUp,
} from "./stats.js";
export { speedTimeline, type Timeline } from "./timeline.js";
export { measureTimerResolution } from "./timer.js";

/** Bumped whenever a scoring rule in docs/data_and_metrics.md changes. */
export const SCORER_VERSION = "scorer_2";
