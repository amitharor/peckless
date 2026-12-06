/** How long the measurement may keep reading the clock, in its own units. */
const BUDGET_MS = 12;
const STEPS = 5;
const MAX_READS = 2_000_000;

/**
 * Measures the smallest step a clock can report, in milliseconds.
 *
 * Browsers round their clocks: to a few microseconds, to a millisecond, or
 * to 16.7 or 100 ms when a privacy mode is on. A result timed with a coarse
 * clock is less exact, so the step is saved with every session.
 *
 * Reads the clock until it has seen a few changes or the budget is spent,
 * and returns the smallest change. A clock coarser than the budget still
 * reports its one step. Returns null only if the clock never moves.
 */
export function measureTimerResolution(now: () => number): number | null {
  const start = now();
  let last = start;
  let smallest: number | null = null;
  let steps = 0;
  for (let reads = 0; reads < MAX_READS; reads++) {
    const value = now();
    if (value === last) continue;
    const step = value - last;
    last = value;
    if (step > 0 && (smallest === null || step < smallest)) smallest = step;
    if (++steps >= STEPS || value - start >= BUDGET_MS) break;
  }
  // Clock values are binary fractions; keep the step readable.
  return smallest === null ? null : Number(smallest.toPrecision(3));
}
