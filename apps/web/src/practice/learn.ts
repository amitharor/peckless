import { read, write } from "../account/vault.js";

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

const START: LearnState = { placed: [], checked: false };

export function loadLearn(): LearnState {
  const stored = read<Partial<LearnState>>("learn");
  if (stored && Array.isArray(stored.placed)) {
    return { placed: stored.placed.map(String), checked: stored.checked === true };
  }
  return START;
}

export function saveLearn(state: LearnState): void {
  write("learn", state);
}
