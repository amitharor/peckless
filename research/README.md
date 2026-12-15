# Research

`pnpm experiment` runs everything here and rewrites
[docs/experiment.md](../docs/experiment.md). Every number comes from seeded
simulations (`packages/core/src/simulate.ts`, shared with the Lab page) run
through the app's own code, so the same
commit always gives the same file, and CI fails if it doesn't.

- `packages/core/src/simulate.ts` makes typists with planted habits, types
  runs for them, and simulates the drill picker.
- `experiment.ts` compares the model with simpler predictors, measures how
  soon each becomes useful, switches habits off one at a time to see what
  the slip model leans on, and tests the drill bandit.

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
