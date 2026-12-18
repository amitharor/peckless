# How Peckless learns you

> Two people can type at the same speed for completely different reasons.
> A generic trainer gives them the same lesson. Peckless works out what's
> actually holding each of them back.

## Two typists, one score

Maya and Theo both type **55 wpm at 96%**. On most typing sites they're
the same person, and they get the same lessons.

After a week in Peckless, the model has seen a few thousand keystrokes from
each of them, and the two pictures look nothing alike:

|                              | Maya                                                    | Theo                                                           |
| ---------------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| **What the model found**     | Slips 2.3× as often on pairs like ed and un             | Outer keys (q, a, z, p) take 1.4× as long; first letters lag   |
| **What Stats tells them**    | "Every 10 wpm faster costs you 1.8 points of accuracy." | "Pauses over 400 ms are 6% of your keys but 19% of your time." |
| **What Drill gives them**    | Words packed with those pairs: _cede, number, fun_      | Words heavy in the outer keys, typed to a steady beat          |
| **Where their next wpm are** | +3.1 from half as many slips                            | +4.2 from no long pauses                                       |
| **When they're fastest**     | Evenings, by 5 wpm, and the interval clears zero        | No clear time of day; peaks on the 3rd run, so warm up first   |

Maya and Theo are made up, but every row is something Peckless does today.
Same score, different problems, different practice. That's the whole idea.

## Why counting isn't enough

Most trainers keep a tally per key. Say your `e` is slow. A tally will drill
`e`. But maybe `e` is only slow after `d`, two keys stacked in one column,
and fine everywhere else. Drilling `e` alone won't fix that. The problem
is the pair, not the letter.

Patterns overlap: the outer keys are often off the middle row, and pairs
like `ed` often jump a row. A tally blames whichever letter happens to be
there. A model can pull them apart, by weighing every pattern **with all
the others held equal**.

**What it doesn't do: guess your fingers.** No keyboard reports which
finger pressed a key, and timing can't tell reliably, so Peckless never
claims to know. Every pattern is described by keys and where they sit.

## What happens after every run

```mermaid
flowchart LR
  R[Your run] --> K[Every first try at a key]
  K --> F[15 habits it could involve]
  F --> S[Slip model]
  F --> T[Time model]
  S & T --> V{Better than your<br/>own averages, on keys<br/>it hasn't seen yet?}
  V -- yes --> U[Stats, Drill,<br/>your AI assistant]
  V -- not yet --> W[It says how many<br/>more keys it needs]
```

Each keystroke is described by fifteen patterns it might involve: a pair
like `ed` or `un`, a jump from the top row to the bottom, the outer keys, a
capital, a symbol, the first letter of a word, the key right after a slip,
the start or the tired end of a run. Two small models learn, for you alone,
how much each habit changes **the chance you slip** and **the time the key
takes**.

What comes out is a sentence you can act on:

> On pairs like ed, un, ki and ft, a slip is **2.1 times** as likely and
> keys take **1.50 times** as long.

## Why this kind of machine learning

The goal wasn't the most powerful model. It was the one that fits the
problem: one person, a few thousand keystrokes, a browser, and an answer
that has to explain itself.

| Option                             | Why not, or why                                                                                                                                                                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A neural network                   | In the experiment a small one (8 hidden units) did a little worse than the app's model on both slips and key times after 20 runs, at about ten times the cost of taking in a run. Explanation tools like SHAP approximate it after the fact; a linear weight _is_ the effect.                                                  |
| Gradient boosted trees             | In the experiment, close to the app on key times after 20 runs (16.0% better than your average, against 16.7%), but 10% _worse_ than your own average on slips after 3 runs, about 25 times slower to take in a run, and they rank habits rather than giving each one an effect you can put a number on.                       |
| A large language model             | Writes fluent advice about anyone. Can't measure _you_, and costs a server call per run.                                                                                                                                                                                                                                       |
| One model trained on everyone      | Learns the average typist, and you aren't one. That's the generic trainer again. It does make a good _starting point_; see below.                                                                                                                                                                                              |
| Full reinforcement learning        | Learning a policy needs thousands of episodes; a typist gives a few runs a day. A bandit (below) is the right size.                                                                                                                                                                                                            |
| **Two linear models per typist** ✓ | Logistic regression for slips, linear regression on log time. Each of the 15 habit weights is that habit's effect on the odds of a slip (and on log time); a 16th is the baseline. The app turns odds into a change in chance at your own slip rate before it says "times as likely". Trains in milliseconds, in your browser. |

Some smaller choices matter just as much:

- **Time on a log scale.** Effects multiply (an outer key on a row jump is
  slow twice over), and one long pause shouldn't outweigh a hundred normal keys.
  On a log scale each weight reads as "times as long".
- **Key by key, then a refit.** Stochastic gradient descent learns each
  key as it comes, which is cheap but converges slowly: on its own, after
  20 runs it gave pairs like `ed` odds of 1.19 when the simulated typists'
  real median is 2.31, and a fixed habit barely faded in 20 more runs. So
  after every run the app also fits both regressions again on the last
  30 runs (at most 6,000 keys), each run counting half as much as one 12
  runs newer, with a light ridge pull. Key times are solved exactly; slips
  by Newton's method with a line search, which settles in 3 or 4 steps
  (experiment section 7). That takes about 7 ms. The same habit then
  reads 1.72, a fixed habit's effect halves in 14 runs, and
  predictions on unseen runs improve (experiment sections 5 and 6).
- **L2 regularisation.** Habits you rarely hit, like symbols and capitals,
  can't swing to extreme values on thin evidence.
- **Hand picked patterns.** Every feature has a fix: a pair, a row, a
  rhythm. If nobody could act on a feature, it isn't in the model.
- **On your device.** Your keystrokes never leave the browser to train it.
  The recent keys the refit uses are kept on that device only, as habit
  flags, outcomes and timings, not letters. About 1 KB of weights syncs
  with your account. When the model has learned on another device since
  this one last practised (a new laptop, or switching between two), the
  keys kept here no longer tell its recent story: they are dropped, and the
  model learns key by key until this device has 30 runs of its own. So a
  few local runs can't overwrite what another device learned. Each window
  records the model it belongs to by a mark of the model's counts and
  weights, so two models that learned the same number of keys can't be
  mistaken for each other. The cost falls on anyone who switches often:
  switching every 10 runs, a fixed habit no longer fades within 30 runs
  and key times are predicted 13.1% better than your average instead of
  15.6% ([devices.md](devices.md)).
- **Stored models are checked.** Every field of a model read from the
  browser or the database is checked before it is used: weights, counts,
  the per habit counts, the score and its calibration, the prior and the
  drill choices. What can be put right is; what is still sound is kept. When two devices disagree,
  the one that has seen more keys wins.

## Starting from everyone, ending with you

A brand new model knows nothing, so it stays quiet for your first 1,500
keys. That's a long time to wait. But typists share a lot: almost everyone
is slower on two row jumps and slips more on the outer keys. So a new model can
start from **what typists in general look like**, and let your own evidence
take over.

- **The prior** is the average of the weights of typists who chose to
  share (Account, "Help new typists start faster"), counted only once
  their models are ready.
- **Shrinkage.** Your model starts at the prior, and its regularisation
  pulls toward the prior instead of toward zero. Where your evidence is
  thin, you look like typists in general; where it's strong, you look like
  you. This is the classic hierarchical idea, done online.
- **Sooner.** A model that started from the prior needs 500 keys instead
  of 1,500 before it shows anything. In the experiment, a new typist with
  a prior from the other typists predicts later runs better after a median
  of 1 run instead of 2, and the app shows their slip habits after a
  median of 6 runs (3 minutes). Without a prior it takes a median of 17.5
  runs, and 15 of 40 simulated typists don't get there within 20, partly
  because 1,500 keys is about 16 of their 30 second runs.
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
spot drills help plays them in more than 70 of the last 100 drills out of
300, having tried every arm in the first 30.

## How it knows it's right

A model that's wrong but confident is worse than no model. Five checks keep
it honest, and each one shows on the Stats page.

| Check                         | What it does                                                                                    | Why it matters                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **Tested before it learns**   | Every key is predicted _before_ the model learns from it (progressive validation).              | Its score is always on keys it hasn't seen, without setting aside a test set.             |
| **The bar is you**            | It's compared with your own slip rate and your own typical key time.                            | A tally already knows your averages. If the model can't beat them, it has nothing to add. |
| **Calibration**               | Predictions are grouped and checked against what happened; the gap is the calibration error.    | When it says a 3% chance, it should be 3%. Stats plots this so you can check.             |
| **Silence until it's earned** | No findings before 1,500 keys and a win over your averages; no habit before it's seen 80 times. | Wrong advice wastes practice. Saying "not yet" is part of the product.                    |
| **Each side earns its own**   | Slip factors only show if the slip model beats your average by 1%; time factors likewise.       | One model can be useful while the other is guessing. Only the useful one gets to speak.   |

The statistics are held to the same bar. A forecast needs a curve that
explains at least half the spread across three days or more. Speed against
accuracy is only called a trade off when the correlation clears noise for
that many runs (a t test, at least eight runs). A run of the day is only
your peak when its gain repeats across at least five days (a one sample t
test). Stamina needs ten runs and a 90% interval that
leaves out zero. Anything short of that says so, with the numbers.

What the model learns from matters as much. Guided Learn lessons on brand
new keys don't show how you type, so only Flow and Drill train it, and a
Learn screen to find one key isn't saved as a run at all. Models trained
before that change were reset.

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

| Question                         | How it's measured                                                                                     | Why it matters                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **How fast am I, really?**       | The median of your last ten Flow runs, with a 90% bootstrap interval.                                 | One lucky run moves a "best". A median with a margin tells you whether this week was really better.                |
| **When will I hit my target?**   | The power law of practice, fitted to speed against total practice time, then projected.               | Skill grows fast, then slower. The curve tells a normal slowdown from a plateau, and turns a goal into hours.      |
| **Where are my next wpm?**       | Each fix (no long pauses, half the slips, your slowest keys at average) priced in wpm, one at a time. | Practice time is limited. This says where it pays most.                                                            |
| **Does speed cost me accuracy?** | A line through every run's speed and accuracy, with its correlation.                                  | Negative means you're rushing. Positive means your good runs are good on both counts.                              |
| **Where does my time go?**       | A histogram of the gap before every clean key, added up over your runs.                               | Fast typists aren't fast everywhere; they just never stop. Pauses usually cost more than slow keys.                |
| **Which transitions?**           | Every letter pair among your most used letters, against your typical pair.                            | Speed lives between keys. A pair grid shows the slow motions a per key view hides.                                 |
| **When am I fastest?**           | Speed by run of the day against that day's first run; time of day with a 95% Welch interval.          | Comparing within a day cancels out good and bad days. A time of day is only called faster when it beats the noise. |
| **Do I fade?**                   | Each run's pace in thirds, middle against end.                                                        | The start is slow for everyone, so it's left out. What's left is stamina.                                          |

## Every method, and why

Each piece below was picked against the alternatives for this exact
situation: one person, a few runs a day, a browser with no server doing
the training, and advice that has to say why. The best known method isn't
always the right one here, so each row says what it beat and the reason.

### The typing model

| Chosen                                                                                                               | Over                                                            | Why it fits here                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Logistic regression** for slips                                                                                    | Per key slip rates, naive Bayes, trees, a neural network        | Gives a real probability, so "3% chance" can be checked. Each weight is an odds ratio with every other habit held equal (shown as a change in chance at your own slip rate), which per key rates and naive Bayes can't do: naive Bayes assumes the habits are independent, and here they overlap.                                                                                                                                                         |
| **Linear regression on log time**                                                                                    | Regression on raw milliseconds, a per key median, a Gamma model | Key times are skewed and effects multiply. On a log scale a weight reads as "1.5 times as long" and one long pause can't drag the fit. A Gamma model would say much the same with a harder update.                                                                                                                                                                                                                                                        |
| **Online SGD**, one key at a time, rate falling as `0.05 / sqrt(1 + n / 2000)`, **then a refit** on the last 30 runs | SGD alone, refitting on everything, Adam                        | SGD alone was measured to converge too slowly and to let go of a fixed habit too slowly (experiment section 6). The refit is Newton's method with a line search for slips and a closed form ridge solve for time, on recent keys weighted by age, so it runs to convergence, is quick (about 7 ms) and needs no learning rate. The slip baseline has a weak ridge too, because a window with no slips has no finite best baseline. Only the weights sync. |
| **L2 (ridge) penalty**                                                                                               | L1 (lasso), no penalty                                          | Habits overlap (pairs like `ed` often jump a row). Lasso tends to keep one of two overlapping habits and zero the other, and to flip between them run to run. Ridge shares the credit smoothly and keeps rare habits from swinging.                                                                                                                                                                                                                       |
| **15 hand built habits** plus a baseline                                                                             | One hot letters and pairs, learned embeddings                   | Every habit has a fix you can practise. A feature per letter pair is about 700 weights, far more than one typist's data can pin down.                                                                                                                                                                                                                                                                                                                     |

### Starting point

| Chosen                                                     | Over                                                                                  | Why it fits here                                                                                                                                                                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shrinkage toward an average of other typists**           | Starting from zero, one shared model for everyone, a full hierarchical Bayesian model | Gets the benefit of a hierarchical model (thin evidence borrows from the group, strong evidence wins) inside the same online update, with no sampling and no server. A shared model would only ever describe the average typist. |
| **Only an average of at least five models** is ever served | Sharing individual models                                                             | No one typist's habits can be read back out.                                                                                                                                                                                     |

### Knowing when to speak

| Chosen                                                                 | Over                                         | Why it fits here                                                                                                                                         |
| ---------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Progressive validation** (predict each key, then learn from it)      | A held out test set, k fold cross validation | Every key is both test and training data, nothing is wasted, and it fits a model that learns online. The score is always on unseen keys.                 |
| **Your own averages as the bar**                                       | Beating zero, beating a random guess         | A tally already knows your averages, so that's the bar a model has to clear to add anything. Each side (slips, time) must win by at least 1% on its own. |
| **Calibration in ten buckets**                                         | Accuracy or AUC alone                        | AUC checks ranking, not whether "3%" means 3%. Stats shows chances as numbers, so the numbers have to be right.                                          |
| **Minimums** (1,500 keys, or 500 from a prior; 80 sightings per habit) | Showing results from the first run           | Wrong advice costs practice time. Saying "not yet" is cheaper.                                                                                           |

### Choosing drills

| Chosen                                                                                                                            | Over                                                               | Why it fits here                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Thompson sampling**, normal prior and unit noise                                                                                | Epsilon greedy, UCB, a fixed rotation, full reinforcement learning | No exploration rate to tune; it explores as much as it's unsure and no more. Its random draws stop it locking onto an arm after two lucky runs, which matters with a few rewards a day. Reinforcement learning needs thousands of episodes. |
| **Robust z score reward**: next Flow run against the median of your last ten, over their median absolute deviation, clipped to ±3 | Raw wpm gain, a mean and standard deviation z score                | A 30 wpm typist and a 90 wpm typist land on one scale, and one interrupted run can't outweigh ten normal ones.                                                                                                                              |

### Per key evidence and review

| Chosen                                                                                                                      | Over                            | Why it fits here                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Beta(9, 1) prior** on each key's error rate                                                                               | The raw share of slips          | One slip in two tries reads as about 17%, not 50%. Ten tries of evidence pull it to your real rate.                                                                                                            |
| **Exponential fading**, half life 14 days                                                                                   | All time totals, a fixed window | A habit you fixed stops counting gradually. A fixed window drops a month of evidence all at once the day it falls out.                                                                                         |
| **Review half life** that doubles after a clean session and halves after a slip (0.5 to 90 days, at least 3 tries to count) | A fixed schedule, SM-2, FSRS    | It's the Leitner box idea in continuous time. SM-2 and FSRS expect a self graded answer per card and many reviews to fit; typing gives a plain clean or not per session, which is exactly what this rule uses. |

### Learn

| Chosen                                                                                  | Over                                       | Why it fits here                                                                                                                                                            |
| --------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Wilson lower bound** (one standard error) on a key's accuracy, with at least 25 tries | Raw accuracy, the textbook normal interval | 10 out of 10 isn't proof yet. The normal interval collapses to nothing at 100%; Wilson's doesn't. One standard error, not two, so the alphabet keeps moving for a beginner. |

### Statistics on the Stats page

| Chosen                                                                                                                                  | Over                                         | Why it fits here                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Median of ten runs with a 90% bootstrap interval**                                                                                    | Mean with a standard deviation, a t interval | Bad runs skew speed. A median shrugs them off, and the bootstrap gives a median an interval without needing a formula for one.                                             |
| **Welch t interval** for time of day                                                                                                    | A pooled t test, a z interval                | Mornings and evenings differ in run count and spread, so each keeps its own variance. Student's t, with Welch's degrees of freedom, because a few runs per slot is normal. |
| **t tests** for warm up (one sample) and speed against accuracy (correlation)                                                           | Comparing to a fixed 2                       | With five days or eight runs the normal curve is too generous. t needs a bigger effect from a smaller sample.                                                              |
| **Power law of practice**, fitted on log speed against log practice time, shown only with a fit of 0.5 or more over at least three days | A straight line, an exponential curve        | Practice gains follow a power law in study after study (Newell and Rosenbloom, 1981). A straight line promises too much; the gate stops a forecast from a week of noise.   |
| **Stamina** as the median change from the middle third of a run to the last, with a bootstrap interval, after ten runs                  | First third against last                     | Everyone starts slow, so the first third measures getting going, not stamina.                                                                                              |
| **Problem words** scored against the run they were typed in, per letter, Learn runs left out                                            | Raw time per word                            | A word typed on a slow day isn't a hard word, and a long word isn't slow for being long. Learn lessons repeat a few new words on purpose.                                  |
| **Consistency** as the coefficient of variation through a smooth curve                                                                  | Standard deviation in wpm                    | Scales with your speed, and matches Monkeytype's score, so the two can be compared.                                                                                        |

## How it compares

| What you get                                        | A typical trainer | Peckless |
| --------------------------------------------------- | :---------------: | :------: |
| Speed and accuracy per key                          |         ✓         |    ✓     |
| Lessons built around weak keys                      |     ✓ (Keybr)     |    ✓     |
| Patterns separated, each with the others held equal |                   |    ✓     |
| A model of you, tested on keys it hasn't seen       |                   |    ✓     |
| Margins of error, and silence when it's noise       |                   |    ✓     |
| A forecast to your target from a fitted curve       |                   |    ✓     |
| Each possible fix priced in wpm                     |                   |    ✓     |
| Readable by your own AI assistant                   |                   |    ✓     |

## Does it actually work?

`pnpm experiment` runs a reproducible experiment on 40 simulated typists
with hidden habits and different hands, through the app's own code, and CI
checks that it gives the same numbers on every commit. The full table is in
[experiment.md](experiment.md). In short:

- **Predicting unseen runs.** After 20 runs the typing model predicts key
  times 16.7% better than your own average (90% interval 15.4% to
  18.1%), and slips 4.8% better, ahead of per key counts. After only 3
  runs, counts are _worse_ than your average while the model with a prior
  is already about 13% better on times.
- **What each habit adds.** Switching one habit off, and training again
  without it, both show the slip model gets most from pairs like `ed`,
  the outer keys, the space bar and row jumps. Two keys on the same side,
  keys off the middle row and the last third of a run matter switched off
  but not clearly once the model is trained without them: other habits
  carry the same information.
- **Other kinds of model.** On the same keys, a well fitted version of the
  same linear model, naive Bayes, a decision tree, 100 boosted trees and a
  small neural network. With the refit, the app's model is the best or
  within the margin of the best on both sides at 3 and at 20 runs. Key by
  key alone, it was behind the trees and the network on key times (11.2%
  against 15 to 16%) and behind the offline fit on slips (3.1% against
  5.0%). The boosted trees and naive Bayes are worse than your own
  average on slips after 3 runs.
- **When a habit goes away.** A typist fixes one habit after 20 runs.
  With the refit, the app's learned effect halves in 14 runs; key by key
  alone, it barely moved in 20. Refitting on only the last 10 runs halves
  it in 7 but wobbles half again as much when nothing changed, and
  predicts later runs worse. A rate that never falls, and a change
  detector that restarts the rate, didn't help.
- **Starting sooner.** With the prior, slip predictions beat your average
  on later runs by 1% after a median of 1 run instead of 2, and for 39 of
  40 typists by run 3 instead of 28. Under the app's own rule, which also
  waits for enough keys, slip habits show after a median of 6 runs with
  the prior and 17.5 without; 15 of 40 typists without a prior don't see
  them within 20 runs.
- **Choosing drills.** Thompson sampling cuts regret by more than half
  against picking at random, and plays the best kind of drill in about
  70% of the last 50 drills.

The unit tests in `packages/core/test` check the pieces one at a time:
planted habits are found and nothing else, the model is well calibrated, a
pasted run teaches nothing.

The Stats captures in the README come from `scripts/seed_typist.ts`:
four simulated months from a typist with planted habits, run through the
app's own code.

## See it for yourself

The Film page (`/film` in the app) shows these pieces at work in half a
minute, filmed in the real app on a demo account seeded with four
simulated months of practice: the run, the habits Stats found, how well
the model times keys it has never seen, and the drill it writes. Every
number in it was read from the app on screen while it was filmed. To see
the model checked against habits we planted, where the right answer is
known, run the experiment (`pnpm experiment`, written up in
[experiment.md](experiment.md)).

## Model card

**What it's for.** Telling one typist which keyboard patterns go with
their slips and slow keys, so practice can target them, and choosing which
kind of drill to give them. Not for comparing typists, grading anyone, or
any decision beyond what to practise next.

**Input.** Each Flow, Drill and Code keystroke: the key, the key before it,
how long it took, whether it slipped, and how far into the run it came.
Learn lessons, pasted text and autocorrected input are left out.

**Output.** For each of 15 habits, how many times as likely a slip is and
how many times as long a key takes, with every other habit held equal;
each habit is shown only after 80 sightings. Slip effects are learned as
odds ratios and shown as a change in chance at the typist's own slip rate.
Time effects scale the typical (median) key time.

**Evaluation.** Progressive validation on the typist's own keys, against
their own averages, with calibration in ten buckets. Offline, the
[experiment](experiment.md) on 40 simulated typists, with 90% intervals.

**Privacy.** Trained in the browser. The recent keys for the refit stay
on the device, as habit flags, outcomes and timings, never letters. Only
about 1 KB of weights leaves it, to sync between the typist's devices. The shared prior is an average of at
least five opted in models, so no one model can be read back out.

**Limits.**

- **Patterns, not proof of cause.** A habit that goes with slow keys might
  share a cause the model can't see, like a word that's rare as well as
  awkward. Drills are how a pattern gets tested: if practising it doesn't
  shrink it, the advice was wrong.
- **Habits overlap.** Early on, the model can split credit between two
  habits that usually come together, like a pair such as `ed` and a row
  jump. More keys sort it out.
- **Validated on simulated typists.** The simulator assumes the same kind
  of relationships the models do. Real typists may not follow them, and no
  test on real runs has been done yet.
- **Slow to let go.** Even with the refit, a habit a typist has fixed
  takes about 14 runs to halve, and keeps a smaller effect for a while
  after that (experiment section 6). A shorter memory lets go faster but
  wobbles more and predicts worse.
- **Switching devices costs the refit.** Recent keys stay on each device,
  so a typist who switches every 10 runs or more often gets key by key
  learning only ([devices.md](devices.md)).
- **QWERTY only, for now.** The habits are read from QWERTY positions.
- **The prior needs people.** Until five typists opt in, new models start
  from zero.

## Next

- Choose drills by how much predicted time and slips a minute of practice
  removes, not by the single biggest habit.
- An embedding for letter pairs, so similar motions share evidence.

Code: `packages/core/src/model.ts` (typing model), `refit.ts` (the refit
after each run), `stored.ts` (checking stored models), `bandit.ts` (drill
choice), `skills.ts` (per key evidence and review), `touch.ts` (Learn),
`analysis.ts` and `stats.ts` (statistics). How each run is measured:
[data_and_metrics.md](data_and_metrics.md).
