# The typing model

Most typing apps tell you which keys are slow. That is a count, and it
mixes causes: `e` looks slow because it often follows `d` with the same
finger, not because `e` is hard. Peckless trains a small model of each
typist that separates those causes, and uses what it finds to pick drills.

Code: `packages/core/src/model.ts` and `analysis.ts`. Tests:
`packages/core/test/model.test.ts`.

## What it predicts

For every first try at a key, two things:

- **Will it slip?** Logistic regression on the chance the key is wrong.
- **How long will it take?** Linear regression on the log of the clean gap
  since the previous key. Logs make the weights multipliers, and a 2 second
  pause does not swamp a hundred normal keys.

## Features

Each keystroke is described by sixteen yes or no features, the same for
both models: same finger twice in a row, a double letter, same hand, a
jump of one or two rows, off the home row, pinky, ring finger, shifted,
digit or symbol, first letter of a word, right after a slip, the first
sixth of a run, the last third, and the space bar. A bias term covers the
rest.

They are deliberately few and readable. Every weight turns into a sentence
on the History page ("a slip is 3.1 times as likely on one finger twice in
a row"), so a feature nobody can act on does not belong here.

## Training

Online stochastic gradient descent, one keystroke at a time, after every
Flow, Code, Drill and Learn run. The learning rate falls slowly with the
number of keys seen, and L2 regularisation (not on the bias) keeps rare
features from swinging. Pasted, composed or unverified runs teach nothing.

Online learning fits the product: the model updates in a few milliseconds
after each run, needs no server, and follows you as you change. The state
is 16 weights per model, a count per feature and the running score, a
document of about 1 KB synced like every other piece of progress (vault
kind `model`; when two devices disagree, the one that has seen more keys
wins).

## Is it any good?

Every keystroke is predicted **before** the model learns from it
(progressive validation), so the score is always on data it has not seen.
It is compared with a baseline that only knows your running averages: your
slip rate, and your mean log gap.

- `slipLift` is the share of the baseline's log loss the model removes.
- `timeLift` is the share of the baseline's squared error it removes.

The History page shows its findings only after 1,500 keys and only if it
beats the baseline on at least one of the two. A factor is shown only once
the model has seen it 80 times. Below that it says how far along it is.

The test suite plants habits in a simulated typist (slips on same finger
pairs, slowness on row jumps) and checks the model finds those and nothing
else, beats the baseline on unseen keys, and refuses to learn from a pasted
run.

## Where it is used

- **History, What slows you down:** each habit as two bars around 1×, one
  for slips and one for time, with the validation score in plain words.
- **Drill:** when no single key stands out, Drill ranks the word list by
  the model's predicted slip chance per letter and drills the hardest
  fifth, naming the habit those words share.

## The other reads

These are in `analysis.ts`. None of them need a model; each answers one
question that leads to a different kind of practice.

- **Learning curve.** The power law of practice: speed grows as practice
  time to some power. Fitted by least squares on log speed against log
  cumulative practice minutes (every mode counts as practice; speed comes
  from Flow only). It gives the exponent, how well it fits, and the
  practice time to your target. Beyond 100 hours it says the target is out
  of reach at the current rate rather than guessing.
- **Fingers.** Speed and first try accuracy per finger, hand and row, pooled
  from the per key evidence.
- **Slip anatomy.** Each slip is classified when the run ends (ran ahead,
  wrong row, wrong hand, neighbour key and so on) and saved with the run,
  so History can sum them over every run. Each kind has its own fix.
- **Stamina.** Speed in each third of a Flow run is saved with it. Stamina is
  the median change from the middle third to the last over your runs. The
  first third is left out because it includes the start.

## Privacy

The model trains in your browser. Signed in, its weights sync with the rest
of your progress; nothing else about your typing is sent anywhere to train
it.

## Next

- A per typist bigram embedding, learned the same way, so similar pairs
  share evidence.
- Drills chosen to reduce the model's predicted cost the most per minute,
  instead of by the largest single factor.
- Calibration plots on the History page, so you can see the predicted slip
  chance against what happened.
