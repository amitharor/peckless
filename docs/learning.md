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

Every other drill retrains keys your timing says are typed by the wrong
finger ([how](ml.md#are-you-really-touch-typing)). The rest are chosen by a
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
estimate. Peckless never shows a mastery percentage.

## Learn mode: a course with a coach underneath

Learn is a course you can see, built on the mastery engine described below.
Its shape follows what works in the lesson sites people learn on: many tiny
steps and a reward after each one.

**A lesson is ten screens**

| Screen                          | What you do                                         |
| ------------------------------- | --------------------------------------------------- |
| Find the key (once per new key) | Press it once, guided by the finger name            |
| Just that key                   | The key alone, with the space bar between presses   |
| Both together                   | The two new keys alternating, then in pairs         |
| Short groups                    | Reaches from the home keys                          |
| Real words, twice               | Words built from the keys learned so far            |
| Mix in the old keys             | A review that keeps earlier keys sharp              |
| Checkpoint                      | From memory: the keyboard is hidden unless you miss |

- **Tiles, not a line.** Lesson text is a strip of tiles, one key each. The
  next tile is lit, finished tiles turn green, and the strip slides so the
  next key is always in the same place.
- **A reward after every screen**: up to three stars for accuracy, experience
  points, a level bar, a ring for today's ten minute goal, and how many of
  the lesson's screens are done. Redo is one click.
- **Sound**: a soft click for a right key, a low note for a wrong one and a
  chime per star. It can be muted from the lesson screen.
- **Stop on error**: a wrong key is counted, and the tile waits for the
  right one.
- **Lively in lessons, quiet elsewhere.** Flow and Drill fade everything but
  the text while you type.
- The course map shows six units and 24 lessons with stars, locks and
  "review" marks from the mastery engine.

**The player bar**

Every Learn screen between runs shows the same strip, so progress is always
in view and never in the way of typing:

- **Level**: Egg, Hatchling, Fledgling, Flier, Peckless. A level is 4,000
  experience points. A finished screen pays 100 plus 200 per star.
- **Speed and accuracy**: averages over every lesson screen typed.
- **Day streak**: days in a row with at least one finished screen.
- **Today's goal**: a ring that fills over ten minutes of practice.

Experience, totals and today's minutes add up across devices instead of the
larger copy winning. See [accounts and sync](accounts_and_sync.md).

**Peck Drop**

An arcade game on the course map. Keys fall and each one typed before it
lands is caught.

- It only uses letters from lessons already passed, so it is practice that
  happens to be a game. With nothing passed yet it uses F and J.
- Three lives. A key that lands costs one.
- It speeds up with the score, and from 150 points whole words fall instead
  of single keys.
- A game pays half its score in experience, up to 600, and its time counts
  toward today's goal. It never feeds the skill profile: only lessons,
  drills and tests are evidence.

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
