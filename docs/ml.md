# The typing model

> Most typing apps tell you **which** keys are slow. Peckless works out
> **why**, checks that it's right, and stays quiet when it isn't sure.

## Counting slow keys gets it wrong

Say your `e` is slow. A per key counter, which is what most trainers
keep, will drill `e`. But maybe `e` is only slow after `d`, because your
left middle finger has to jump up a row to hit both. Drilling `e` alone
won't fix that. The cause is the pair and the finger, not the letter.

Your slow keys share causes like that: one finger twice in a row, jumps
from the top row to the bottom, the pinky, getting tired late in a run.
A count can't tell them apart because they overlap. A model can.

## What runs after every run

```mermaid
flowchart LR
  R[Finished run] --> K[Every first try at a key]
  K --> F[16 yes or no habits]
  F --> S[Slip model<br/>logistic regression]
  F --> T[Time model<br/>linear regression on log ms]
  S --> V{Beats your own<br/>averages on keys<br/>it hasn't seen?}
  T --> V
  V -- yes --> H[Stats: what slows you down]
  V -- yes --> D[Drill: words full of those habits]
  V -- yes --> M[Your AI assistant, over MCP]
  V -- not yet --> W[Says how many more keys it needs]
```

Each keystroke is described by habits such as _one finger twice in a row_,
_a two row jump_, _a pinky key_, _the key right after a slip_ or _the last
third of a run_. Two small models learn how much each habit changes your
chance of a slip and the time a key takes, **with every other habit held
equal**. That last part is what a counter can't do.

The output is a sentence you can act on:

> A slip is **1.6 times** as likely when one finger types two keys in a row
> (ed, un). Keys take **1.29 times** as long on jumps between the top and
> bottom rows.

## Choices, and why

| Choice                                             | Why                                                                                                                                                                                                                                  | Given up                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| **Two linear models, not a neural net**            | A typist gives you thousands of keys, not millions. With 16 inputs, every weight turns into a sentence ("1.6 times as likely"). A model you can't explain can't tell you what to practise.                                           | Interactions between habits, unless a feature names them              |
| **16 features picked by hand**                     | Each one has a fix: a finger, a row, a rhythm. If nobody could act on a feature, it isn't in the model.                                                                                                                              | Patterns no one thought to name                                       |
| **Time on a log scale**                            | Typing effects multiply (a pinky on a row jump is slow twice over), and one 2 second pause shouldn't outweigh a hundred normal keys. On a log scale, each weight reads as "times as long".                                           | An average in milliseconds                                            |
| **Learns online, one key at a time (SGD with L2)** | It updates in a few milliseconds when a run ends and follows you as you improve. No training job, no server, no cost. The learning rate falls slowly so it settles once it knows you, and L2 keeps rarely seen habits from swinging. | Some accuracy compared with refitting on everything after each run    |
| **Each key is scored before it's learned from**    | Progressive validation: the model is always tested on a key it hasn't seen yet, so its score is honest without setting aside a test set from a small pile of data.                                                                   | Nothing                                                               |
| **The baseline is your own averages**              | The bar it has to clear is what a counter already knows: your overall slip rate and your typical key time. If it can't beat that, it has nothing to add, and it says so.                                                             | Bigger looking numbers against a weaker baseline                      |
| **Silent until it's earned it**                    | Findings only show after 1,500 keys and once the model beats your averages. A habit only shows after the model has seen it 80 times. Wrong advice is worse than none.                                                                | A few days of practice before it has anything to say                  |
| **Trained in your browser**                        | Your keystrokes never leave the device to train it. The result is about 1 KB of weights that syncs with your progress, and when two devices disagree, the copy that has seen more keys wins, because weights can't be averaged.      | A model shared between typists (that's what the M5 experiment is for) |

## The rest of the Stats page

Most of Stats needs no model, just honest statistics. Every number that
could be noise says how sure it is, and stays quiet when the noise wins.

| Question                         | How it's answered                                                                                                                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **How fast am I, really?**       | The median of your last ten Flow runs with a 90% bootstrap interval ("54 wpm, give or take 2"). One lucky run moves a best score; it barely moves a median.                            |
| **When will I reach my target?** | The power law of practice: speed grows as a power of practice time. Fitted by least squares on log speed against log total minutes; it won't forecast past 100 hours or through noise. |
| **Where are my next wpm?**       | Each fix priced in wpm, one at a time: no pauses over 400 ms, half as many slips, your slowest finger at your average. Speed scales with time per key, so each is a ratio of times.    |
| **Does speed cost me accuracy?** | A line through every run's speed and first try accuracy, with its correlation. Negative means you're rushing; positive means your good runs are good on both counts.                   |
| **Where does my time go?**       | Every run saves a histogram of the gaps between clean keys. Added up, it shows the share of keys, and of time, lost to pauses.                                                         |
| **Which transitions?**           | Every letter pair among your most used letters, shaded by time against your typical pair and crossed where you slip.                                                                   |
| **When am I fastest?**           | Warm up: speed by run of the day, against that day's first run, so good and bad days compare. Time of day: called faster only when a 95% Welch interval clears zero.                   |
| **Do I fade?**                   | Each run's pace in thirds, middle against last; the start is left out because it's slow for everyone.                                                                                  |
| **Is the model right?**          | Its predictions grouped and plotted against what happened, plus the expected calibration error: how far off its odds are, on average.                                                  |

## How it compares

| What you get                                         | A typical trainer | Peckless |
| ---------------------------------------------------- | :---------------: | :------: |
| Speed and accuracy for each key                      |         ✓         |    ✓     |
| Lessons built around weak keys                       |     ✓ (Keybr)     |    ✓     |
| Causes separated, each with the others held equal    |                   |    ✓     |
| Tested on keys it hasn't seen, against your averages |                   |    ✓     |
| Says when it doesn't know yet                        |                   |    ✓     |
| Forecast to your target from a fitted curve          |                   |    ✓     |
| Readable by your own AI assistant                    |                   |    ✓     |

## Does it work?

The tests in `packages/core/test/model.test.ts` give a made up typist
known habits: slips on same finger pairs and slowness on two row jumps.
The tests check four things:

- the model finds both habits and nothing that wasn't planted;
- it beats the baseline on keys it hasn't seen yet, for both slips and time;
- it says it isn't ready after one run;
- it learns nothing from a pasted run.

The Stats captures in the README come from `scripts/seed_typist.ts`: a
simulated month from a typist with planted habits (slips on same finger
pairs, slow row jumps and pinky, slower mornings, a warm up), whose
keystrokes go through the app's own scoring and model code. The page finds
the habits that were planted.

## Honest limits

- **Habits overlap.** One finger twice in a row often means a row move
  too, so early on the model can split the credit between the two. It
  sorts itself out with more keys.
- **QWERTY only, for now.** The features read finger and row positions
  from the QWERTY layout.
- **One model per typist.** It can't borrow what other typists have shown
  about the same habit. The M5 experiment is where that gets tested.

## Next

- Choose drills by how much predicted time and slips a minute of practice
  removes, not by the single largest habit.
- Learn an embedding for letter pairs, so similar pairs share evidence.

Code: `packages/core/src/model.ts` and `analysis.ts`. How runs are
measured: [data_and_metrics.md](data_and_metrics.md).
