# 0008: Refit the typing model after each run

Status: accepted

## Context

The typing model learned only key by key, by stochastic gradient descent
with a falling rate. The experiment showed what that costs. After 20 runs
it gave pairs like `ed` odds of 1.19 when the simulated typists' real
median is 2.31. A habit the typist had fixed barely faded in 20 more runs.
The same model fitted offline on the same keys predicted slips better (5.0%
better than the typist's average, against 3.1%), and trees and a small
neural network predicted key times better (15 to 16%, against 11.2%).

## Decision

After every run the app still learns the run key by key, which keeps the
honest score (each key predicted before it is learned) and the counts.
Then it fits both regressions again on the device's recent keys:

- The last 30 runs, at most 6,000 keys, each kept as habit bits, whether
  it slipped and its timing. No letters.
- Each run counts half as much as one 12 runs newer.
- Newton's method with a backtracking line search for slips, run to
  convergence (at most 25 steps; 3 or 4 in practice), and a closed form
  ridge solve for log time. A ridge of 3 keys pulls each habit toward the
  prior the model started from, or toward no effect, and a ridge of 1 key
  pulls the slip baseline toward where it started.
- A fit with any weight that isn't finite or is above 20 is thrown away
  for the weights learned key by key.
- About 7 ms a run (docs/model_speed.md).

The recent keys stay on the device. Only the weights sync, as before.
The kept keys record which model they belong to, by a mark of its counts
and weights (`modelMark`). If the model has changed since this device last
learned from a run, it learned on another device, so the kept keys are dropped and the model
learns key by key until this device has 30 runs of its own. A few runs on
one laptop can't overwrite what the other learned. A pasted, composed or
unverified run changes nothing, not even by setting off a refit.

## Evidence

From docs/experiment.md, on 40 simulated typists:

- Unseen runs after 20 runs: slips 4.8% and key times 16.7% better than
  the typist's average, against 3.1% and 11.2% before. Best or within the
  margin of the best of every model tried, at 3 runs and at 20.
- A fixed habit's learned effect halves in 14 runs, against not at all
  in 20. A 10 run window halves it in 7 but wobbles half again as much
  when nothing changed, and predicts later runs worse.
- Slip habits show after a median of 17.5 runs without a prior, against
  more than 20 for most typists before.

## Alternatives

- **A shorter window or a faster forgetting rate:** lets go sooner, at
  the price of habits that jump around from run to run.
- **A change detector that restarts the learning rate:** didn't help in
  the experiment.
- **Trees or a neural network:** no better once the linear model is
  fitted well, slower, and they can't say "2.1× as likely on pairs like ed".

## Cost

Up to about 120 KB of recent keys in the browser's storage, and a few
milliseconds after each run. A new device learns key by key only until
it has 30 runs of its own.

## Revision: the slip fit could run away

The first version took plain Newton steps, 8 of them, with almost no
ridge on the slip baseline. A window with no slips has no finite best
baseline, and the curvature there is near zero, so one run with a slip
after two perfect runs set the baseline weight to about minus 965,000:
every key a 0% slip chance. An outside review reproduced it with perfect
runs; the experiment's simulated typists always slip now and then, so it
never came up there.

The fix is in the decision above: the line search, so every step lowers
the loss; the baseline's ridge, so the best baseline is always finite; a
convergence test; the weight check with a fallback; and a repair when a
stored model is loaded, which resets weights that can't be right to where
the model started and keeps its counts and score. Experiment section 7
now runs typists through 2 to 20 perfect runs and then an ordinary one,
and every fit settles. The only model stored in production was checked
and was sound.

## Revision: stale keys, flagged runs, damaged priors

A second review found three more problems, each reproduced here first:

- The refit only checked that the model had started on this device. A
  laptop holding 4 old runs refit a model the other laptop had trained to
  3,648 keys from those 4 runs alone. The kept keys now record the model
  they belong to, as above.
- A pasted or unverified run taught nothing key by key, but still set off
  a refit, which could move the weights. It now returns before learning.
- The repair checked the weights but not the prior a model was pulled
  toward, so a damaged prior kept pulling. A prior that can't be right is
  now dropped, when a model is loaded and when a new one starts.

A slip fit that doesn't converge now keeps the weights learned key by
key; none of the experiment's fits has failed to converge.

## Revision: marks, stored models, switching devices

A third review found that two models with the same number of keys
learned, from different runs, passed the check above, and that a stored
weight that was a string of the right length crashed the repair. The
kept keys now record a mark of the model (a hash of its counts and
weights, in a fixed order, leaving out the drill choices), and every field
of a stored model is checked before use (`readModel`, `readBandit`).

It also asked what switching devices costs. docs/devices.md measures it:
on one device or switching every 30 runs, nothing; switching every 10
runs or more often, a fixed habit no longer fades within 30 runs and key
times are predicted 13.1% better than the typist's average instead of
15.6%. The rule stays as it is for now. Syncing the recent keys would give
frequent switchers the refit, at the cost of them leaving the device.
