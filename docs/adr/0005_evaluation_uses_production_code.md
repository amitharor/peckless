# 0005: Evaluate the production model, on runs it never saw

Status: accepted

## Context

The ML needs evidence that it beats simple alternatives. An evaluation is
only worth something if it tests the code typists actually run, on data
the model hasn't already learned from.

## Decision

The experiment in `research/` imports the reducer and model from
`packages/core`, uses its own seeds, and scores every predictor on later
runs it never trained on.

## Alternatives

- **A separate research implementation:** easier to change, but it drifts
  from what ships, and its results stop describing the app.
- **Scoring on the same keys after training:** rewards memorising and
  overstates every model.

## Cost

The simulator shares the model's assumptions, which favours the model. The
results hold for the simulated typists; real typists need a test on
consented runs, split by date.
