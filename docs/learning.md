# How Peckless learns

Status: **implemented** (learner version `learner_1`), enforced by
`packages/core/test/learning.test.ts`, and synced with your account. The
typing model that sits on top of this evidence is described in
[ml.md](ml.md).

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

### Slow keys come second

Accuracy comes before speed. Once nothing above qualifies, Drill turns to
what is slow:

- **The target speed** is what "fast enough" means for one typist. By default
  it follows them: a tenth above the median of their last ten comparable Flow
  tests, to the nearest 5, and 40 words per minute before there is any
  history. It can be fixed in Settings instead.
- A key or pair with at least 8 attempts is **slow** when its usual clean
  time is more than 15% over the target's time per key. At 80 words per
  minute a key should take 150 ms, so anything over 172 ms is slow.
- Slow spots are ordered slowest first, after every accuracy weak spot.

Because the default target moves with the typist, there is always something
just out of reach, and it is always the slowest thing they do.

### The forecast

Each key keeps its mean clean time for each of the last 12 sessions in which
it was typed cleanly at least 3 times. A straight line through those points
(least squares) says where the key is today and how fast it is improving.
The forecast is the number of sessions until that line reaches the target.

It stays silent with fewer than 4 sessions, when the key is not getting
faster, and when the answer is more than 40 sessions away. A straight line
is a simple model of a curve that flattens, so the number is "about", and
the app says "at your current rate".

### Missed words

After a run, the words that had a first try error can be practiced on their
own: each several times, in shuffled order, never twice in a row. This is
the fastest loop in the app, from a mistake to practice on exactly that.

## 4. Building the drill

A drill is 36 words:

- about **60%** contain the worst weak spot
- about **20%** are review: skills due back first (below), then the next
  weak spots
- about **20%** are drawn from the whole word list, so nothing gets rusty

The words are shuffled so the weak spot is spread through the drill. With no
weak spot yet, the drill is a broad warm up and says so.

Drills are chosen by a
bandit that learns which kind of drill (your weakest spot, the typing
model's words, or a broad mix) lifts your next Flow run the most
([how](ml.md#which-drill-helps-you-most)).

### Spaced review

Fixing a weak spot once isn't the same as keeping it. Each key and pair has
a **half life**: how many days it holds without practice. It starts at a
day, doubles after every session with at least three clean tries on it, and
halves after a session with a slip, the way flashcard schedulers work. When
a skill goes longer than its half life without practice, it's **due**, and
it comes back in the next drill's review words, with the drill saying so.

Common letters come up in every run, so they are never due. This is for the
rare ones (q, z, x) and pairs that used to be weak.

## 5. Showing the reason

Every drill and every results screen states the evidence in counts, for
example "7 first try errors in your last 22 attempts", and adds that it is an
estimate. Drills never show a mastery percentage; Learn shows how far each
key has come toward its target, worked out from the same counts.

## Learn mode

Learn is the touch typing course. It has its own page, with the evidence
behind it and every rule: [learn.md](learn.md). In short, the alphabet
starts on the home row and grows by one key when every key in play is at
your Learn target with 96% first try accuracy, and each lesson is real
words with the focus key in every one. Learn keeps its own per key record,
so typing in Flow never counts as touch typing.

## Code

A 30 second test on lines of real looking code, in TypeScript, Python or
Rust. Prose almost never asks for brackets, operators, semicolons or
camelCase, and those are where touch typists who code still look down.

- Every line was written for Peckless and uses only keys on a standard US
  keyboard. A test is whole lines in a shuffled order.
- Indentation and line breaks become single spaces, so the scoring rules are
  exactly the ones every other mode uses.
- Code runs are saved as their own mode. Their speed is never mixed with
  Flow's, since symbols are slower for everyone.
- Symbols and Shift feed the same skill evidence as lessons, so a slow
  bracket shows up wherever evidence is used.

## The finger guide

The optional guide highlights the next key and names the recommended finger.
It is guidance only. Peckless can not see which finger you actually use.

## Known limits

- Speed is recorded but does not yet affect ranking. Only misses do.
- Which wrong key you hit is not yet used (the plan's confusion pairs).
- The word list is small, so rare pairs can lack enough words for a drill.
- One person's results are an observation, not proof the method works.
