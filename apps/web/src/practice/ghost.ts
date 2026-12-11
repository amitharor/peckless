/**
 * The ghost of your best run: where that run's caret was at each moment,
 * so the pace caret can speed up and slow down where you did. A curve is
 * the count of correct characters at the end of each second.
 */

/** A curve from a run's second by second speed, which counts correct characters. */
export function curveFromSpeeds(wpm: ReadonlyArray<number>, durationMs: number): number[] {
  return wpm.map((speed, index) => {
    const ms = Math.min(durationMs, (index + 1) * 1000);
    return Math.round(((speed * 5 * ms) / 60_000) * 10) / 10;
  });
}

/** Characters the ghost has typed `ms` into the run, between whole seconds in a straight line. */
export function charsAt(curve: ReadonlyArray<number>, ms: number): number {
  if (curve.length === 0 || ms <= 0) return 0;
  const second = Math.floor(ms / 1000);
  if (second >= curve.length) return curve.at(-1) ?? 0;
  const before = second === 0 ? 0 : (curve[second - 1] ?? 0);
  const after = curve[second] ?? before;
  return before + (after - before) * ((ms - second * 1000) / 1000);
}

export interface Ghost {
  readonly wpm: number;
  readonly curve: ReadonlyArray<number>;
}

/** The fastest run with a curve, of those given. */
export function fastest(candidates: ReadonlyArray<Ghost | null>): Ghost | null {
  let best: Ghost | null = null;
  for (const item of candidates) {
    if (item && item.curve.length > 0 && (!best || item.wpm > best.wpm)) best = item;
  }
  return best;
}
