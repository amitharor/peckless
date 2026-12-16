# Research

`pnpm experiment` runs everything here and rewrites
[docs/experiment.md](../docs/experiment.md). Every number comes from seeded
simulations (`packages/core/src/simulate.ts`) run
through the app's own code, so the same
commit always gives the same file, and CI fails if it doesn't.

- `packages/core/src/simulate.ts` makes typists with planted habits, types
  runs for them, and simulates the drill picker.
- `experiment.ts` compares the model with simpler predictors, measures how
  soon each becomes useful (on later runs, and by the app's own rule), takes
  each habit away when predicting and when training, tests the drill
  bandit, compares other kinds of model, and follows a habit that goes away.
- `learners.ts` writes the app's online regressions out so they can be
  varied, plus the models they are compared with: the same regressions
  fitted offline, naive Bayes, a tree, boosted trees and a small neural
  network. The experiment stops if its copy of the app's model ever gives
  different weights from the app's own code.
- `drift.ts` is the study of a habit that goes away.
- `speed.ts` (`pnpm research:speed`) times each model on this machine and
  writes [docs/model_speed.md](../docs/model_speed.md). Timings vary, so
  CI doesn't compare them.
- `devices.ts` (`pnpm research:devices`) measures what switching between
  two devices costs the refit, and writes
  [docs/devices.md](../docs/devices.md). Seeded and reproducible, but it
  takes a minute, so it runs by hand rather than in CI.

## A study with real typists

Nothing here uses real typists yet. This is the plan for when there are
volunteers, so the result can't be bent after the fact.

- **Consent first.** Nothing is collected without it, only pseudonymous
  totals are kept, and anyone can withdraw.
- **Arms.** Typists are randomised within bands of starting speed to equal
  minutes of random words, weakest keys, model targeted words, or the
  adaptive drill choice.
- **Measures.** Fresh passages at the start, day 7 and day 30, never used
  for training. The main result, fixed before the study starts: the change
  in correct wpm at day 30. Accuracy and retention come second.
- **Size.** Set from a pilot's spread and the smallest difference worth
  finding.
- **Reporting.** Dropout per arm, and intervals per typist as well as per
  arm.
