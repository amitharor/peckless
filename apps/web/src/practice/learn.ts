/**
 * What Learn keeps besides the skill profile: which keys the placement
 * check let the typist skip. Position in the path is never stored; it is
 * worked out from the evidence every time.
 */
export interface LearnState {
  readonly placed: ReadonlyArray<string>;
  /** Whether the placement check has been taken. */
  readonly checked: boolean;
}

const STORAGE_KEY = "peckless.learn.v2";
const START: LearnState = { placed: [], checked: false };

export function loadLearn(): LearnState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<LearnState>) : null;
    if (parsed && Array.isArray(parsed.placed)) {
      return { placed: parsed.placed.map(String), checked: parsed.checked === true };
    }
  } catch {
    // Unreadable storage means starting without placement.
  }
  return START;
}

export function saveLearn(state: LearnState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Learn still works for this visit.
  }
}
