import type { SessionState } from "./session.js";

/**
 * Speed through one run, for drawing as a line: where the typist sped up,
 * slowed down, and slipped.
 */
export interface Timeline {
  /** One point per step: words per minute over the window that ends there. */
  readonly points: ReadonlyArray<{ readonly atMs: number; readonly wpm: number }>;
  /** When each first try error happened, from the first key. */
  readonly slips: ReadonlyArray<number>;
  readonly durationMs: number;
}

const CHARS_PER_WORD = 5;

/**
 * Rolling speed, counting correct first attempts in the last `windowMs`.
 * Near the start the window is what has passed so far, but never under one
 * step, so a fast first key does not read as a burst of 300 WPM.
 */
export function speedTimeline(session: SessionState, stepMs = 1000, windowMs = 5000): Timeline {
  const { startedAt, endedAt, attempts } = session;
  if (startedAt === null || endedAt === null || attempts.length === 0) {
    return { points: [], slips: [], durationMs: 0 };
  }
  const durationMs = endedAt - startedAt;
  const correct = attempts
    .filter((attempt) => attempt.actual === attempt.expected)
    .map((attempt) => attempt.atMs);
  const slips = attempts
    .filter((attempt) => attempt.actual !== attempt.expected)
    .map((attempt) => attempt.atMs);
  const points: { atMs: number; wpm: number }[] = [];
  for (let at = stepMs; at < durationMs + stepMs; at += stepMs) {
    const end = Math.min(at, durationMs);
    const span = Math.max(stepMs, Math.min(windowMs, end));
    const count = correct.filter((time) => time > end - span && time <= end).length;
    points.push({ atMs: end, wpm: count / CHARS_PER_WORD / (span / 60_000) });
  }
  return { points, slips, durationMs };
}
