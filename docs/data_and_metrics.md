# Data and metrics contract

Status: **implemented** for scoring (scorer version `scorer_2`), enforced by
`packages/core/test/session.test.ts`. How runs sync is in
[accounts_and_sync.md](accounts_and_sync.md), and what assistants can read
in [mcp.md](mcp.md).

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

| Flag         | Set when                                                           |
| ------------ | ------------------------------------------------------------------ |
| `pasted`     | Paste, drop, replacement or a multi character insertion            |
| `composed`   | IME composition started                                            |
| `blurred`    | The practice input lost focus while the test was running           |
| `unverified` | Text arrived that can not be checked as typing (see Input sources) |

Sessions that are not comparable are still saved and shown, dimmed, but never
count toward a personal best.

## Versions

Every saved result records `scorerVersion` and `corpusVersion`, so a number can
always be traced to the rules and the text that produced it.

## Input sources

Every edit is read from `beforeinput`, cancelled, and turned into a session
event, so the hidden input stays empty. One function, `interpretEdit`, decides
what an edit means, and it is used for both routes below.

| What the browser reports                                        | Result                          |
| --------------------------------------------------------------- | ------------------------------- |
| `insertText` with one character                                 | Scored as a keystroke           |
| `insertText` with several characters                            | `pasted`; nothing is scored     |
| `deleteContentBackward`                                         | Backspace                       |
| Paste, drop, yank, autocorrect replacement                      | `pasted`                        |
| Any composition edit (input methods, dead keys on some systems) | `composed`                      |
| Enter, forward delete, word and line delete, undo, redo         | Ignored                         |
| An event a script dispatched (`isTrusted` is false)             | `unverified`; nothing is scored |
| No input type, or one this contract does not know               | `unverified`; nothing is scored |

**Backspace is read from the key.** Safari sends no `beforeinput` for
Backspace while a field is empty, and this field is always empty. A plain
Backspace is therefore taken from `keydown` and cancelled there, in every
browser, so it can not also arrive as an edit. `deleteContentBackward` in
the table covers keyboards that report no key, such as on screen ones.

**An `input` event without a matching `beforeinput`.** Since every edit is
cancelled, `input` should never fire. When it does:

- If the browser had said the edit could not be cancelled, it was already
  scored from `beforeinput`. The input is emptied and nothing is scored twice.
- Otherwise the edit skipped `beforeinput` (an old browser, an extension,
  autofill). It is judged by the same table: one real keystroke is scored,
  and anything else marks the session `unverified`.

Peckless never guesses. Text it can not vouch for is left out of the score
and the session stops being comparable.

## Timer precision

Browsers round their clocks: to a few microseconds, to one millisecond, or to
16.7 or 100 ms when a privacy mode is on. Once per visit the app measures the
smallest step `performance.now()` reports (it reads the clock until it has
seen five changes, for at most 12 ms) and saves it with every run as
`timerResolutionMs` in the run summary.

The step bounds how exact a result can be: a 30 second test timed with a
1 ms clock is exact to about 0.003%, with a 100 ms clock to about 0.3%.
Results are not adjusted or hidden for a coarse clock; the value is recorded
so a number can always be read with its precision.

## What is saved with a run

Besides the summary numbers, every saved run carries:

- `timerResolutionMs`: the clock step described above.
- `keys`: for each key in the text, `[first attempts, first attempt errors,
  mean clean milliseconds or null]`. Spaces are left out. This is the raw
  material for studying how a typist improves, and for any model trained on
  it later. It holds no text and no order of keys.
- `errorKinds`: first try slips counted by kind (ran ahead, wrong row,
  wrong hand and so on), so Stats can add them up across every run.
- `thirds`: mean speed in each third of the run, from the speed timeline,
  or null for a run too short to split. Stamina is read from these.
- `peakWpm`: the fastest five second window of the run.
- `evenness`: the rhythm score, one minus the spread of clean gaps over
  their mean, or null with too few gaps.
- `gaps`: how many clean gaps fell in each 30 ms bin from 0 to 600 ms
  (the last bin holds everything slower). Stats adds these up into your
  rhythm profile.
- `durationMs`: the length the run was set to (15, 30, 60 or 120 seconds
  for Flow and Code), or null for Drill and Learn. Runs saved before lengths
  existed were all 30 seconds. Speeds are only compared between runs of the
  same length.
- `perSecond`: three lists, one entry per second. `wpm` is the average speed
  of correct keys from the first key to the end of that second. `raw` is
  every key typed within that second, right or wrong, as words per minute.
  `slips` counts first try errors in that second.
- `consistency`: how even `raw` was from second to second, from 0 to 100.
  It is the coefficient of variation pushed through
  `1 - tanh(cv + cv³/3 + cv⁵/5)`, the same curve Monkeytype uses, so the two
  numbers can be compared. A last second shorter than half a second is left
  out.
- `chars`: at the end of the run, positions standing correct and wrong,
  extra letters typed past the end of a word, and letters skipped.

The typing model is not part of a run. It is one document per typist,
trained after each run; see [ml.md](ml.md).

## Caps Lock, dead keys and the number pad

- **Caps Lock.** A capital typed for a small letter is a wrong key, scored
  like any other, and the run stays comparable. While Caps Lock is on, the
  typing screen says "Caps Lock is on" so the cause is never a mystery.
- **Dead keys.** A key that waits to combine with the next one (such as an
  accent on an international layout) shows a short message. On systems that
  report it as composition the run is flagged `composed`. Where the browser
  delivers the combined letter as one `insertText`, that letter is judged
  against the text like any key.
- **Number pad.** Its digits and marks arrive as ordinary `insertText` and
  are scored the same as the main row. Finger evidence assumes the main row.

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
