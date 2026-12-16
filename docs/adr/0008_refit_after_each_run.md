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
Then it fits both regressions exactly on the device's recent keys:

- The last 30 runs, at most 6,000 keys, each kept as habit bits, whether
  it slipped and its timing. No letters.
- Each run counts half as much as one 12 runs newer.
- Newton's method for slips and a closed form ridge solve for log time,
  with a ridge of 3 keys pulling toward the prior the model started from,
  or toward no effect.
- About 8 ms a run (docs/model_speed.md).

The recent keys stay on the device. Only the weights sync, as before. A
device that didn't learn the model itself leaves the refit off until it
has 30 runs of its own, so a few runs on a new laptop can't overwrite
months of learning.

## Evidence

From docs/experiment.md, on 40 simulated typists:

- Unseen runs after 20 runs: slips 4.8% and key times 16.7% better than
  the typist's average, against 3.1% and 11.2% before. Best or within the
  margin of the best of every model tried, at 3 runs and at 20.
- A fixed habit's learned effect halves in 14 runs, against not at all
  in 20. A 10 run window halves it in 7 but wobbles half again as much
  when nothing changed, and predicts later runs worse.
- Slip habits show after a median of 18 runs without a prior, against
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
