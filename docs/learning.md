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

## Learn mode: teaching the keys

Drill and Flow assume you know where your fingers go. Learn teaches it.

- **18 lessons**, starting with the F and J bumps, then the rest of the home
  row, the top row and the bottom row. Review lessons sit between rows.
- Each lesson introduces two keys, one per hand where possible, and says in
  plain words which finger presses them and where it rests.
- Each lesson has **three steps**: meet the keys alone, mix them with keys
  already learned, then type real words that use only known keys.
- A step is passed at **90% first try accuracy**. There is no clock in Learn,
  because accuracy comes before speed.
- The finger guide is always on in Learn.
- Lessons never ask for a key that has not been taught, which a test enforces.
- Everything typed in Learn also feeds the evidence above, so Drill already
  knows your weak keys when you finish the lessons.

## The finger guide

The optional guide highlights the next key and names the recommended finger.
It is guidance only. Peckless can not see which finger you actually use.

## Known limits

- Speed is recorded but does not yet affect ranking. Only misses do.
- Which wrong key you hit is not yet used (the plan's confusion pairs).
- The word list is small, so rare pairs can lack enough words for a drill.
- One person's results are an observation, not proof the method works.
