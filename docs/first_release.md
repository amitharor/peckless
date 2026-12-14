# First release: M0 and M1

The plan for the first release, kept as it was written. Learn has since been
rebuilt as a touch typing course: [learn.md](learn.md) describes it as it is.

Nine scoped issues that take Peckless from an empty repo to a usable 30 second
Flow test on a live URL. Each has a user outcome, acceptance criteria and the
evidence it must produce.

| #   | Issue                                                                       | Status |
| --- | --------------------------------------------------------------------------- | ------ |
| 1   | Define the scoring, timing, interruption and input scope contracts          | Done   |
| 2   | Bootstrap the repo and pin the toolchain                                    | Done   |
| 3   | Implement the pure session reducer with error and correction fixtures       | Done   |
| 4   | Connect the minimal practice view                                           | Done   |
| 5   | Publish a live preview (Vercel, on every push to main)                      | Done   |
| 6   | Harden input: reconcile `beforeinput` with `input`, measure timer precision | Done   |
| 7   | Measure and record input latency                                            | Done   |
| 8   | Adaptive Drill with stated reasons (pulled forward from M3)                 | Done   |
| 9   | Learn: mastery per key, placement, stop on error (pulled forward from M6)   | Done   |

## 1. Scoring contract

- **Outcome:** a number on the results screen always means the same thing.
- **Accepted when:** `docs/data_and_metrics.md` defines first attempts,
  corrections, timing, metrics and comparability.
- **Evidence:** the document, linked from the README.

## 2. Repo and toolchain

- **Outcome:** a fresh machine can install and pass every check with two commands.
- **Accepted when:** `pnpm install && pnpm check` passes; Node and pnpm are
  pinned; the lockfile is committed; commit messages are validated.
- **Evidence:** a green CI run.

## 3. Session reducer

- **Outcome:** mistakes, corrections and timing are scored exactly as the
  contract says.
- **Accepted when:** fixtures cover a clean run, a corrected error, an
  uncorrected error, the deadline, pauses, paste, composition, blur and replay.
- **Evidence:** `packages/core/test/session.test.ts`, 17 tests.

## 4. Practice view

- **Outcome:** open the app, type, see an honest result, press Enter to go again.
- **Accepted when:** the clock starts on the first key; errors show without
  relying on color alone; results save locally; Esc restarts.
- **Evidence:** `docs/media/typing.png`, `docs/media/results.png` and a
  recorded input trace: `packages/core/test/fixtures/flow_trace.json` holds
  every event of a 30 second run in Chrome, and `trace.test.ts` replays it to
  the exact result the browser showed. Open the app with `?trace` to record
  another.

## 5. Live preview

- **Outcome:** every change has a live link.
- **Accepted when:** a push to `main` deploys the built app to Vercel, a pull
  request gets its own preview link, and a fresh cloud workspace can
  reproduce it.
- **Evidence:** the live URL in the README.

## 6. Input hardening

- **Outcome:** extensions, autocorrect and odd browsers can not corrupt a score.
- **Accepted when:** `input` events that arrive without a matching
  `beforeinput` are reconciled or flagged; timer precision is measured and
  saved with each session; Caps Lock and dead keys have fixtures or a clear
  message.
- **Evidence:** `packages/core/test/input.test.ts` (11 fixtures) and the
  sections "Input sources", "Timer precision" and "Caps Lock, dead keys and
  the number pad" in `docs/data_and_metrics.md`.

## 7. Input latency

- **Outcome:** "it feels instant" becomes a number.
- **Accepted when:** handler CPU time and input to paint are measured on a
  stated reference machine, with the method written down.
- **Evidence:** `docs/performance.md` with measured values, not targets, and
  `scripts/measure_latency.mjs` to measure again.
