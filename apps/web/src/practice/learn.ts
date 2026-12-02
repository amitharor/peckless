import { LESSONS, STEPS_PER_LESSON } from "@peckless/core";

/** Where the learner is in the Learn curriculum, kept on this device for now. */
export interface LearnPosition {
  readonly lesson: number;
  readonly step: number;
  /** The furthest lesson unlocked so far. */
  readonly reached: number;
}

const STORAGE_KEY = "peckless.learn.v1";
const START: LearnPosition = { lesson: 0, step: 0, reached: 0 };

export function loadLearn(): LearnPosition {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<LearnPosition>) : null;
    const lesson = Number(parsed?.lesson);
    const step = Number(parsed?.step);
    const reached = Number(parsed?.reached);
    if (lesson >= 0 && lesson < LESSONS.length && step >= 0 && step < STEPS_PER_LESSON) {
      return { lesson, step, reached: Math.max(lesson, reached || 0) };
    }
  } catch {
    // Unreadable storage means starting at lesson one.
  }
  return START;
}

export function saveLearn(position: LearnPosition): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(position));
  } catch {
    // Progress still works for this visit.
  }
}

/** The position after passing the current step. */
export function advance(position: LearnPosition): LearnPosition {
  if (position.step + 1 < STEPS_PER_LESSON) return { ...position, step: position.step + 1 };
  const lesson = Math.min(position.lesson + 1, LESSONS.length - 1);
  const finished = lesson === position.lesson;
  return {
    lesson,
    step: finished ? position.step : 0,
    reached: Math.max(position.reached, lesson),
  };
}

export function isLastStep(position: LearnPosition): boolean {
  return position.lesson === LESSONS.length - 1 && position.step === STEPS_PER_LESSON - 1;
}
