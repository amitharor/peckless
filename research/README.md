# Reproducing the evaluation

Run `pnpm experiment` for the primary comparison. Run `pnpm exec tsx research/sensitivity.ts > docs/sensitivity.md` and check the diff against the [committed chart](../docs/sensitivity.md). Seed 1000 × typist ID + run isolates the 25 draws per typist. The intercept stays active. Masking correlated inputs can create unusual examples.

## Prospective transfer study

No participant data is included. Obtain consent before collecting measurements. Randomize by typist within starting speed strata to equal practice minutes with random words, weakest keys, model targeting or adaptive drill selection. Reserve novel passages at baseline, day 7 and day 30. Pre-register day 30 change in correct WPM as primary, with accuracy and retention secondary. Estimate sample size from pilot variance and a prespecified meaningful difference. Report dropout by arm and participant-level intervals. Retain pseudonymous aggregates only and honor withdrawal. Never train on assessment runs.
