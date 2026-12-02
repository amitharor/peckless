# How Peckless learns

Status: **implemented** on this device (learner version `learner_1`), enforced
by `packages/core/test/learning.test.ts`. Cloud sync of the profile is planned
for M2. A trained prediction model is a later experiment, not part of this.

The goal of Peckless is to teach touch typing and to adapt as you improve.
This page explains, in plain terms, how it decides what you practice next.

## The loop

```mermaid
flowchart LR
  T[You type] --> E[Evidence per key and pair]
  E --> R[Rank weak spots]
  R --> D[Build the next drill]
  D --> W[Show the reason]
  W --> T
```

## 1. Evidence

After every session Peckless looks at your **first attempt** at each character.
For each key and each pair of neighboring keys inside a word it keeps:

- how many first attempts were right and how many were wrong
- a running average of how long clean transitions take
- when it last saw that key or pair

A mistake you corrected still counts as a miss, because the first attempt is
the honest signal. Spaces are skipped, pairs never cross a space, and a pasted
or composed session teaches nothing.

## 2. Smoothing and fading

Two rules stop the numbers from lying:

- **A weak prior.** Every key starts as if it had 9 right and 1 wrong. Three
  attempts can not swing the estimate far.
- **A half life of 14 days.** Old evidence counts for half as much every two
  weeks, so a habit you fixed stops counting against you.

```text
decay      = 0.5 ^ (days since last seen / 14)
error rate = (1 + misses x decay) / (10 + attempts x decay)
```

**Worked example.** 28 right and 4 wrong on `qu` gives 5 / 42 = 11.9%.
Twenty more clean attempts bring it to 5 / 62 = 8.1%, below the 10% starting
point, and `qu` drops off the list.

## 3. Ranking weak spots

A key or pair is a weak spot only when all three are true:

| Rule                     | Value               | Why                             |
| ------------------------ | ------------------- | ------------------------------- |
| Enough attempts          | at least 8          | Thin evidence is not a weakness |
| Enough misses            | at least 2          | One slip is noise               |
| Above the starting point | error rate over 10% | It must be worse than the prior |

Weak spots are ordered by error rate, worst first. A pair wins a tie with a
key, because a pair is the more specific explanation.

## 4. Building the drill

A drill is 36 words:

- about **60%** contain the worst weak spot
- about **20%** contain the next two weak spots, as review
- about **20%** are drawn from the whole word list, so nothing gets rusty

The words are shuffled so the weak spot is spread through the drill. With no
weak spot yet, the drill is a broad warm up and says so.

## 5. Showing the reason

Every drill and every results screen states the evidence in counts, for
example "7 first try errors in your last 22 attempts", and adds that it is an
estimate. Peckless never shows a mastery percentage.

## Learn mode: a course with a coach underneath

Learn is a course you can see, built on the mastery engine described below.

**What you see**

| Screen             | Purpose                                                           |
| ------------------ | ----------------------------------------------------------------- |
| Course map         | Six units and 24 lessons, with stars, locks and "review" marks    |
| Lesson intro       | Which finger presses each new key, shown on a keyboard with hands |
| Five short screens | Meet each key, put them together, use them, then a checkpoint     |
| Finish             | Stars, accuracy, evenness, the most common miss and any new badge |

- **Stars** come from first try accuracy across the whole lesson: 98% for
  three, 94% for two, 88% for one. Under 88% the lesson is repeated.
- **The checkpoint hides the keyboard.** It returns only while a missed key
  is waiting, so the last screen is typed from memory.
- **Review marks** come from the mastery engine: a finished lesson whose
  keys are no longer solid is flagged, and offered once new lessons run out.
- **Rewards live between lessons**: a day streak, stars and eight badges.
- **Typing is quiet.** Once a key is pressed, everything except the line and
  the keyboard fades. Nothing counts, moves or flashes while you type.
- **The keyboard is color coded by finger** and two hands light the finger
  to use, plus the pinky that holds Shift.
- A metronome is available under Options on the course map; it is off by
  default.

## Learn mode: mastery per key

Learn teaches where each finger goes. It is not a fixed list of lessons:
it works on the first key you do not own yet, for as long as that takes.

**The path.** Keys come in 15 pairs, one key per hand where possible. F and
J come first because their bumps anchor both hands. After that the order
follows usefulness (E I, A O, T N and so on), so real words arrive by the
fourth pair instead of after a whole row.

**What "solid" means.** A key is solid when all three hold:

| Rule                            | Value          | Why                                 |
| ------------------------------- | -------------- | ----------------------------------- |
| Enough recent first tries       | 24             | A few lucky presses prove nothing   |
| Smoothed first try error rate   | 8% or less     | Accuracy before speed               |
| Average clean time into the key | 700 ms or less | Hunting for a key is not knowing it |

A key practiced on two separate days is marked **proven**. One good sitting
is not retention.

**Review happens on its own.** Evidence fades with the 14 day half life
above. When a solid key has not been typed for long enough, it stops being
solid and Learn returns to it. There is no separate review schedule to
maintain.

**Placement check.** A typist who already knows some keys can type one
short text (about 34 words, every key at least four times). Keys typed with
almost no misses and a median gap of 450 ms or less are skipped. Skipped
keys still need a little fresh evidence and return if you start missing them.

**Stop on error.** In Learn a wrong key is scored as a first try miss, but
the cursor waits for the right key. Typing on past a mistake rehearses the
wrong motion.

**Named mistakes.** Each miss is sorted by which key was hit instead:
ran ahead, stuck on the last key, wrong hand, wrong row, neighbor key,
spacing, or lost your place. The results name the most common kind and its
fix. This is a best guess from the key pressed.

**Fading guide.** The keyboard guide is fully visible until a key has 12
tries. After that it hides, and reappears only while a missed key is waiting
to be corrected. Help shows up when it is needed and never becomes a crutch.

**First contact.** A new key starts with three short reach groups, then
moves straight to words. Before the fourth pair there are too few real words,
so those early rounds use short letter groups.

**Capitals, numbers and symbols.** After the 15 letter pairs the path goes
on: both Shift keys, the number row from the index fingers outward, then the
remaining symbol keys. That is 24 steps and 48 skills in total.

- Shift is a skill of its own, one per side. The rule taught is that Shift
  is held by the hand that is not typing the key.
- A physical keyboard reports which Shift was pressed. Peckless uses that:
  the right letter with the wrong Shift counts against that Shift skill and
  is named in the results as "Same hand Shift". This is the one piece of
  finger technique a browser can actually observe.
- Characters such as `!` and `?` are practiced as their key plus the correct
  Shift, mixed into number and symbol rounds once Shift is known.
- Capitals keep appearing in small amounts in later rounds.

**Rhythm.** Every run reports **evenness**: one minus the spread of the
gaps between clean keystrokes relative to their average. 100% is a
metronome. The results also name the keys you paused longest before (a gap
of at least twice your typical one). Breaks over two seconds are ignored.
Learn has an optional **beat**: one soft tick per key, set about 10% slower
than your own typical pace from the last run, so you practice an even flow
instead of bursts and stalls.

### What Learn can not do

- It can not see which finger pressed a key. No keyboard reports that. The
  placement check and "solid" measure accuracy and fluency only.

## The finger guide

The optional guide highlights the next key and names the recommended finger.
It is guidance only. Peckless can not see which finger you actually use.

## Known limits

- Speed is recorded but does not yet affect ranking. Only misses do.
- Which wrong key you hit is not yet used (the plan's confusion pairs).
- The word list is small, so rare pairs can lack enough words for a drill.
- One person's results are an observation, not proof the method works.
