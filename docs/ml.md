# How Peckless learns you

> Two people can type at the same speed for completely different reasons.
> A generic trainer gives them the same lesson. Peckless works out what's
> actually holding each of them back.

## Two typists, one score

Maya and Theo both type **55 wpm at 96%**. On most typing sites they're
the same person, and they get the same lessons.

After a week in Peckless, the model has seen a few thousand keystrokes from
each of them, and the two pictures look nothing alike:

|                              | Maya                                                     | Theo                                                           |
| ---------------------------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| **What the model found**     | Slips 2.3× as often when one finger types twice (ed, un) | Pinky keys take 1.4× as long; first letters of words lag       |
| **What Stats tells them**    | "Every 10 wpm faster costs you 1.8 points of accuracy."  | "Pauses over 400 ms are 6% of your keys but 19% of your time." |
| **What Drill gives them**    | Words packed with same finger pairs: _cede, number, fun_ | Pinky heavy words, typed to a steady beat                      |
| **Where their next wpm are** | +3.1 from half as many slips                             | +4.2 from no long pauses                                       |
| **When they're fastest**     | Evenings, by 5 wpm, and the interval clears zero         | No clear time of day; peaks on the 3rd run, so warm up first   |

Maya and Theo are made up, but every row is something Peckless does today.
Same score, different problems, different practice. That's the whole idea.

## Are you really touch typing?

Plenty of people who think they touch type don't. They use three or four
fingers per hand, and their pinkies never touch a key. No typing site can
tell, because none of them can see your hands. Peckless can't either, but
it doesn't need to.

**A finger can't press two keys at once.** When one finger types both keys
of a pair, it has to travel, so the pair is slow, and slower the further it
goes. When two fingers share the work, the second one gets ready during the
first. So the pairs that are slow, for their distance, give away which keys
share a finger.

From that, Peckless rebuilds your keyboard as you really use it:

```mermaid
flowchart LR
  P[Time of every letter pair] --> S[Start from the<br/>touch typing map]
  S --> M[Move one key, or merge<br/>two fingers, when the<br/>timing fits better]
  M --> B{Does the move repeat<br/>in 10 resamples<br/>of your data?}
  B -- yes --> K[Keep it]
  B -- no --> D[Drop it as noise]
```

- **The search.** A small model of pair time (same finger, how far it
  travels, same hand, distance) is fitted under the touch typing finger
  map. Then keys move one at a time, and whole fingers merge, whenever that
  explains your timings better: iterated conditional modes, a hard form of
  expectation maximisation. Every key moved away from the touch typing map
  pays a penalty, so a key only moves when the evidence is strong.
- **Stability.** The search runs again on 10 bootstrap resamples of your
  pairs. A key only counts as moved if it lands with the same partner keys
  in most of them. Moves that come from noise don't repeat.
- **Names.** Timing says which keys share a finger, not which finger it is.
  Each group is named after the strongest finger among its keys, because
  nobody reaches for a pinky to cover an index finger's keys.

On a simulated typist whose ring fingers cover for unused pinkies, it finds
exactly `a`, `q`, `z` and `p` on the ring fingers and nothing else, and on a
real touch typist it moves nothing. The result drives three things: the
**Your hands** section of Stats draws your keyboard by finger, every other
**Drill** retrains the keys on the wrong finger, and your **AI assistant**
can read it too. As you learn, you watch the map fill back in.

## Why counting isn't enough

Most trainers keep a tally per key. Say your `e` is slow. A tally will drill
`e`. But maybe `e` is only slow after `d`, because one finger has to jump a
row to reach both. Drilling `e` alone won't fix that. The cause is the
finger, not the letter.

Habits overlap: a pinky key is often off the home row, and a same finger
pair often jumps a row. A tally blames whichever letter happens to be
there. A model can pull them apart, by weighing every habit **with all the
others held equal**.

## What happens after every run

```mermaid
flowchart LR
  R[Your run] --> K[Every first try at a key]
  K --> F[16 habits it could involve]
  F --> S[Slip model]
  F --> T[Time model]
  S & T --> V{Better than your<br/>own averages, on keys<br/>it hasn't seen yet?}
  V -- yes --> U[Stats, Drill,<br/>your AI assistant]
  V -- not yet --> W[It says how many<br/>more keys it needs]
```

Each keystroke is described by sixteen habits it might involve: one finger
twice, a jump from the top row to the bottom, a pinky or ring finger, a
capital, a symbol, the first letter of a word, the key right after a slip,
the start or the tired end of a run. Two small models learn, for you alone,
how much each habit changes **the chance you slip** and **the time the key
takes**.

What comes out is a sentence you can act on:

> When one finger types two keys in a row (ed, un), a slip is **1.3 times**
> as likely and keys take **1.51 times** as long.

## Why this kind of machine learning

The goal wasn't the most powerful model. It was the one that fits the
problem: one person, a few thousand keystrokes, a browser, and an answer
that has to explain itself.

| Option                             | Why not, or why                                                                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A neural network                   | Needs far more data than one typist produces, and its reasons can't be read off. If it can't tell you _why_, it can't tell you what to practise.                                                 |
| Gradient boosted trees             | Strong on big tables, but heavy to retrain after every run, and they rank habits rather than giving each one an effect you can put a number on.                                                  |
| A large language model             | Writes fluent advice about anyone. Can't measure _you_, and costs a server call per run.                                                                                                         |
| One model trained on everyone      | Learns the average typist, and you aren't one. That's the generic trainer again. It does make a good _starting point_; see below.                                                                |
| Full reinforcement learning        | Learning a policy needs thousands of episodes; a typist gives a few runs a day. A bandit (below) is the right size.                                                                              |
| **Two linear models per typist** ✓ | Logistic regression for slips, linear regression on log time. Each of the 16 weights is one habit's effect, read straight off as "1.3 times as likely". Trains in milliseconds, in your browser. |

Some smaller choices matter just as much:

- **Time on a log scale.** Effects multiply (a pinky on a row jump is slow
  twice over), and one long pause shouldn't outweigh a hundred normal keys.
  On a log scale each weight reads as "times as long".
- **Online learning, one key at a time.** Stochastic gradient descent
  updates the model as soon as a run ends, so it follows you as you
  improve. The learning rate falls slowly, so it settles once it knows you.
- **L2 regularisation.** Habits you rarely hit, like symbols and capitals,
  can't swing to extreme values on thin evidence.
- **Hand picked habits.** Every feature has a fix: a finger, a row, a
  rhythm. If nobody could act on a feature, it isn't in the model.
- **On your device.** Your keystrokes never leave the browser to train it.
  About 1 KB of weights syncs with your account; when two devices disagree,
  the one that has seen more keys wins.

## Starting from everyone, ending with you

A brand new model knows nothing, so it stays quiet for your first 1,500
keys. That's a long time to wait. But typists share a lot: almost everyone
is slower on two row jumps and slips more on the pinky. So a new model can
start from **what typists in general look like**, and let your own evidence
take over.

- **The prior** is the average of the weights of typists who chose to
  share (Account, "Help new typists start faster"), counted only once
  their models are ready.
- **Shrinkage.** Your model starts at the prior, and its regularisation
  pulls toward the prior instead of toward zero. Where your evidence is
  thin, you look like typists in general; where it's strong, you look like
  you. This is the classic hierarchical idea, done online.
- **Sooner.** A model that started from the prior is ready after 500 keys
  instead of 1,500. In the tests, a new typist with a prior from five
  others predicts better from the first run, and is ready after three runs
  when a cold model isn't.
- **Privacy.** Sharing is off unless you turn it on. Only the average is
  ever served, never a single model, and only once at least five typists
  are in it, so no one model can be read back out. It's 32 numbers: no
  runs, no text, no ids.

## Which drill helps you most

Some people improve fastest on their single weakest key, some on words full
of their habits, some on plain variety. Peckless finds out, per typist,
with a **multi armed bandit**: each kind of drill is an arm, and the reward
is the Flow run that follows it, scored against your last ten runs in units
of your usual spread.

**Thompson sampling** picks the next drill: draw a plausible payoff for each
arm from what's known about it, and play the highest. Arms with little
evidence get wide draws, so they still get tried; arms that keep helping
win more and more often. In the tests, a simulated typist for whom weak
spot drills help plays them in over 70% of drills after 200 rounds, having
tried every arm early on.

One thing is deliberately left out: **finger retraining isn't an arm.**
Using the right finger is slower at first, so a bandit chasing next run
speed would learn to skip it, the opposite of what a touch typing trainer
should do. Retraining keeps its fixed place in every other drill.

## How it knows it's right

A model that's wrong but confident is worse than no model. Four checks keep
it honest, and each one shows on the Stats page.

| Check                         | What it does                                                                                    | Why it matters                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **Tested before it learns**   | Every key is predicted _before_ the model learns from it (progressive validation).              | Its score is always on keys it hasn't seen, without setting aside a test set.             |
| **The bar is you**            | It's compared with your own slip rate and your own typical key time.                            | A tally already knows your averages. If the model can't beat them, it has nothing to add. |
| **Calibration**               | Predictions are grouped and checked against what happened; the gap is the calibration error.    | When it says a 3% chance, it should be 3%. Stats plots this so you can check.             |
| **Silence until it's earned** | No findings before 1,500 keys and a win over your averages; no habit before it's seen 80 times. | Wrong advice wastes practice. Saying "not yet" is part of the product.                    |

## Where it changes your practice

- **When no single key stands out.** Most trainers fall back to random
  words. Drill asks the model which words _you_ are most likely to slip on,
  builds the drill from those, and names the habit they share.
- **When you're rushing.** Stats fits your speed against your accuracy. If
  faster runs cost you accuracy, it says how much and tells you to slow
  down. Drill already ranks keys you slip on ahead of keys that are slow.
- **When you stall.** The learning curve tells a normal slowdown from a
  real plateau. A plateau sends you to your slowest letter pairs, not more
  of the same.
- **When you fade.** Stamina compares the middle of each run with its end.
  If you fade, it points you to the beat in Settings, not harder text.
- **When a fix starts to fade.** Every key and pair has a half life that
  doubles each time you type it cleanly and halves when you slip. Rare ones
  that go past it come back in Drill before you lose them.
- **When you need a different kind of drill.** The bandit shifts toward
  whichever kind of drill your next Flow runs say is working.
- **When you warm up slowly.** If your third run of the day is reliably
  your best, Stats tells you to warm up before the runs that count.
- **When you ask your assistant.** Over MCP, Claude or another assistant
  reads the same habits and numbers, so its advice is about you, not about
  typists in general.

## The statistics, and why each one matters

Not everything needs a model. These are plain statistics, each chosen
because it answers a question that leads to a different kind of practice,
and each says how sure it is.

| Question                         | How it's measured                                                                                       | Why it matters                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **How fast am I, really?**       | The median of your last ten Flow runs, with a 90% bootstrap interval.                                   | One lucky run moves a "best". A median with a margin tells you whether this week was really better.                |
| **When will I hit my target?**   | The power law of practice, fitted to speed against total practice time, then projected.                 | Skill grows fast, then slower. The curve tells a normal slowdown from a plateau, and turns a goal into hours.      |
| **Where are my next wpm?**       | Each fix (no long pauses, half the slips, your slowest finger at average) priced in wpm, one at a time. | Practice time is limited. This says where it pays most.                                                            |
| **Does speed cost me accuracy?** | A line through every run's speed and accuracy, with its correlation.                                    | Negative means you're rushing. Positive means your good runs are good on both counts.                              |
| **Where does my time go?**       | A histogram of the gap before every clean key, added up over your runs.                                 | Fast typists aren't fast everywhere; they just never stop. Pauses usually cost more than slow fingers.             |
| **Which transitions?**           | Every letter pair among your most used letters, against your typical pair.                              | Speed lives between keys. A pair grid shows the slow motions a per key view hides.                                 |
| **When am I fastest?**           | Speed by run of the day against that day's first run; time of day with a 95% Welch interval.            | Comparing within a day cancels out good and bad days. A time of day is only called faster when it beats the noise. |
| **Do I fade?**                   | Each run's pace in thirds, middle against end.                                                          | The start is slow for everyone, so it's left out. What's left is stamina.                                          |

## How it compares

| What you get                                      | A typical trainer | Peckless |
| ------------------------------------------------- | :---------------: | :------: |
| Speed and accuracy per key                        |         ✓         |    ✓     |
| Lessons built around weak keys                    |     ✓ (Keybr)     |    ✓     |
| Causes separated, each with the others held equal |                   |    ✓     |
| Spots that you're not really touch typing         |                   |    ✓     |
| A model of you, tested on keys it hasn't seen     |                   |    ✓     |
| Margins of error, and silence when it's noise     |                   |    ✓     |
| A forecast to your target from a fitted curve     |                   |    ✓     |
| Each possible fix priced in wpm                   |                   |    ✓     |
| Readable by your own AI assistant                 |                   |    ✓     |

## Does it actually work?

`pnpm experiment` runs a reproducible experiment on 40 simulated typists
with hidden habits and different hands, through the app's own code, and CI
checks that it gives the same numbers on every commit. The full table is in
[experiment.md](experiment.md). In short:

- **Predicting unseen runs.** After 20 runs the typing model predicts key
  times 11% better than your own average, ahead of per key counts. After
  only 3 runs, counts are _worse_ than your average while the model with a
  prior is already about 9% better.
- **Wrong fingers.** When it says a key is on the wrong finger it's right
  84% of the time, and it calls touch typist or not correctly for 79% of
  typists. It's most careful with pinkies, which have the fewest pairs.
- **Choosing drills.** Thompson sampling cuts regret by more than half
  against picking at random, and plays the best kind of drill in about
  70% of the last 50 drills.

The unit tests in `packages/core/test` check the pieces one at a time:
planted habits are found and nothing else, the model is well calibrated, a
pasted run teaches nothing.

The Stats captures in the README come from `scripts/seed_typist.ts`: a
simulated month from a typist whose ring fingers cover for unused pinkies.
The page finds exactly that.

## Honest limits

- **Habits overlap.** Early on, the model can split credit between two
  habits that usually come together, like a same finger pair and a row
  jump. More keys sort it out.
- **QWERTY only, for now.** The habits are read from QWERTY positions.
- **The prior needs people.** Until five typists opt in, new models start
  from zero as before.

## Next

- Choose drills by how much predicted time and slips a minute of practice
  removes, not by the single biggest habit.
- An embedding for letter pairs, so similar motions share evidence.

Code: `packages/core/src/model.ts`, `fingers.ts`, `bandit.ts`, `analysis.ts` and `stats.ts`. How each
run is measured: [data_and_metrics.md](data_and_metrics.md).
