# Data and metrics contract

Status: **implemented** for scoring (scorer version `scorer_1`), enforced by
`packages/core/test/session.test.ts`. Sync, retention and API contracts are
**planned** and will be added here in M2.

This file is the source of truth for how Peckless scores typing. The reducer in
`packages/core/src/session.ts` implements it. Change this document first, bump
`SCORER_VERSION`, then change the code.

## Input scope

- Scored input is one character inserted by a hardware keyboard into the
  focused practice input.
- Supported in v1: desktop browsers, English, US QWERTY.
- An insertion of more than one character, a paste, a drop or a text
  replacement is not typing. None of it is scored and the session is flagged
  `pasted`.
- IME composition flags the session `composed`.
- Browser shortcuts are never intercepted. Peckless handles only `Esc`
  (restart) and `Enter` on the results screen.

## Positions and attempts

- The target text is a sequence of positions, one per character.
- The cursor advances by one on every scored insertion, right or wrong, so a
  mistake never blocks the typist.
- **The first attempt at each position is the scored attempt.** It is recorded
  once as `correct` or `incorrect` and never overwritten.
- Backspace moves the cursor back one position and clears what stands there.
  It is its own event and is counted. It does not erase the first attempt.
- Retyping a position changes what stands there, never the first attempt.
  A position that was wrong at first and stands correct at the end is a
  **correction**.

## Timing

- Timestamps are monotonic milliseconds (`event.timeStamp`, the same timeline
  as `performance.now()`). The reducer never reads a clock itself.
- **The clock starts on the first scored insertion**, not when the screen opens.
- A timed test ends exactly at `start + duration`. A key that arrives at or
  after the deadline is not scored.
- A test also ends when the last position is typed. Elapsed time is then first
  key to last key.
- Elapsed time is always the full interval. Long pauses are never removed
  from speed.

## Metrics

| Metric                 | Definition                                                                 |
| ---------------------- | -------------------------------------------------------------------------- |
| `wpm`                  | Characters standing correct at the end, divided by 5, per elapsed minute   |
| `rawWpm`               | Every inserted character, right or wrong, divided by 5, per elapsed minute |
| `firstAttemptAccuracy` | Positions whose first attempt was correct, divided by positions attempted  |
| `firstAttemptErrors`   | Positions whose first attempt was incorrect                                |
| `corrections`          | Positions wrong at first that stand correct at the end                     |
| `backspaces`           | Backspace events that moved the cursor                                     |

A word is five characters, the common typing test convention, so speeds are
comparable with other typing tests that use the same definition.

## Comparability

A session is **comparable** only when none of these flags is set:

| Flag       | Set when                                                 |
| ---------- | -------------------------------------------------------- |
| `pasted`   | Paste, drop, replacement or a multi character insertion  |
| `composed` | IME composition started                                  |
| `blurred`  | The practice input lost focus while the test was running |

Sessions that are not comparable are still saved and shown, dimmed, but never
count toward a personal best.

## Versions

Every saved result records `scorerVersion` and `corpusVersion`, so a number can
always be traced to the rules and the text that produced it.

## Known gaps

- `beforeinput` is the only edit source today. Reconciling it with `input` for
  browsers or extensions that skip `beforeinput` is planned for M1.
- Timer precision differs by browser and privacy settings. Measuring and
  recording it per session is planned for M1.
- Caps Lock, dead keys and the number pad have no fixtures yet.

## Stop on error sessions

Learn runs its sessions with `stopOnError`. The first key pressed at a
position is still the scored first attempt. A wrong key does not advance the
cursor and further wrong keys at that position are not scored again. This
adds a session option and changes no existing rule, so `scorer_1` stands.

## Word based typing (scorer_2)

Typing is judged word by word, so one slip can not shift every later key.

| Key pressed | Where                              | Result                                                                                             |
| ----------- | ---------------------------------- | -------------------------------------------------------------------------------------------------- |
| A letter    | Inside a word                      | Judged against the letter at the cursor                                                            |
| A letter    | Where the word has ended           | Becomes an extra letter on that word; the cursor stays. Each extra is an error. At most 8 per word |
| Space       | Inside a word                      | Skips the rest of the word; each skipped letter is a missed first attempt                          |
| Space       | Before anything is typed in a word | Ignored                                                                                            |
| Backspace   | Inside a word                      | Removes the last extra letter, else the last letter                                                |
| Backspace   | At the start of a word             | Steps back only if the previous word has an error                                                  |

Accuracy counts extra letters in both the errors and the attempts. Flow draws
from the most common English words, like the tests people already know, so a
result measures typing and not spelling.
