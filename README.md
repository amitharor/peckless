# Peckless

**Stop pecking, start flowing.** Peckless teaches touch typing and adapts as
you learn: it watches where you slip, drills exactly that, and tells you why.

The name comes from "hunt and peck" typing, the habit it helps you leave behind.

![A 30 second test in progress, with one corrected and one uncorrected mistake](docs/media/typing.png)

## Status

Early development. Every capability is labeled so the README never claims
more than the code does.

| Capability                                                              | Status       |
| ----------------------------------------------------------------------- | ------------ |
| 30 second Flow test with corrections, results and local history         | Implemented  |
| Scoring contract with replayable fixtures                               | Implemented  |
| CI: lint, types, tests, build, bundle budget, commit convention         | Implemented  |
| Live deployment on Vercel, redeployed on every push                     | Implemented  |
| Adaptive Drill that explains its choice, on this device                 | Implemented  |
| Target speed per key, a forecast, and practice from missed words        | Implemented  |
| Code: timed practice on TypeScript, Python and Rust lines               | Implemented  |
| Browser tests in Chromium, Firefox and WebKit on every pull request     | Implemented  |
| Learn: a course map, guided lessons, stars, badges and a hands keyboard | Implemented  |
| Learn: named mistakes and a guide that fades                            | Implemented  |
| Learn: capitals with Shift side detection, numbers, symbols             | Implemented  |
| Rhythm: evenness score, hesitation feedback, optional beat              | Implemented  |
| Accounts: GitHub signup (Google ready), passkey sign in, guest mode     | Implemented  |
| Automatic sync across devices with conflict safe writes                 | Implemented  |
| Live push between open devices (Neon Realtime)                          | Implemented  |
| Data controls: complete history, export, reset, delete account          | Implemented  |
| MCP connector: read only insights for AI assistants, OAuth with consent | Implemented  |
| Reproducible ML experiment                                              | Planned (M5) |

![Learn teaches each key as a finger and a reach, and tracks mastery per key](docs/media/learn.png)

![A drill built from real mistakes, with its reason and the finger guide](docs/media/drill.png)

![Results after a test](docs/media/results.png)

Captures are real renders of the production build, typed by a script.

## What makes it different

Adaptive practice is not new; Keybr already adapts to weak keys. Peckless aims
for the combination: explained practice, trustworthy progress, insights you can
connect to your own AI assistants, and a reproducible ML experiment.

## How it works today

```mermaid
flowchart LR
  K[Keypress] --> C[Controller]
  C --> R[Pure reducer in packages/core]
  R --> C
  C --> D[One class change and a caret move]
  R -. on finish .-> S[Summary and local history]
```

- **The reducer is pure.** `packages/core` has no DOM, clock or storage access.
  Events carry their own timestamps, so any recorded session replays to the
  same result. That is what makes scoring testable.
- **React stays off the hot path.** React renders the screen once. A keystroke
  runs the reducer, changes one character's class and moves the caret. No
  React state, storage or network is touched while you type.
- **Scoring is a written contract.** See
  [docs/data_and_metrics.md](docs/data_and_metrics.md).

## Measured so far

| Metric                 | Budget                 | Measured                                                                                | How                                                     |
| ---------------------- | ---------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| First route JavaScript | 200 KB gzip            | 99 KB                                                                                   | `node scripts/bundle_budget.mjs` in CI                  |
| Input latency          | p95 handler under 4 ms | p95 0.3 ms per key, 1.8 ms with the CPU slowed 4x; key to paint median 10.4 ms at 60 Hz | [docs/performance.md](docs/performance.md), one machine |

## Develop

Requires Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev        # start the app
pnpm check      # lint, typecheck, test, build
pnpm e2e        # browser tests; needs a built app and DATABASE_URL
```

Browser tests run the real app and API against PostgreSQL in Chromium,
Firefox and WebKit on every pull request. They cover the typing rules, a
full timed test, lessons, sync between two devices and the menus.

## Repository

```text
apps/web          React app and the practice screen
packages/core     scoring, skill evidence, drill builder and word list
api               sign in, saved data and sync, as one Vercel function
db                SQL migrations
e2e               browser tests
docs              contracts, decisions and captures
scripts           CI helpers
```

## Docs

- [Scoring and metrics contract](docs/data_and_metrics.md)
- [First release issues](docs/first_release.md)
- [Performance, measured](docs/performance.md)
- [Connecting an AI assistant (MCP)](docs/mcp.md)
- [Design decisions](docs/adr)
- [Contributing and commit convention](CONTRIBUTING.md)

## License

MIT
