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
| Settings and Account pages: previews, synced preferences, guide on miss | Implemented  |
| MCP connector: read only insights for AI assistants, OAuth with consent | Implemented  |
| History as a report: learning curve forecast, fingers, slips, stamina   | Implemented  |
| A typing model trained in the browser, validated on unseen keys         | Implemented  |
| Drills from the model when no single key stands out                     | Implemented  |
| Phone header in two rows at 390 px                                      | Implemented  |
| Reproducible ML experiment on everyone's runs                           | Planned (M5) |

![Results: the run as a line with each slip marked, one strip of numbers, and one card of what to do next](docs/media/results.png)

![A drill built from real mistakes, with its reason and the finger guide](docs/media/drill.png)

![Code practice on real looking TypeScript, mid run](docs/media/code.png)

![Learn: a course map of six units and 24 lessons](docs/media/learn.png)

![History: what your typing says so far, and a forecast of when you reach your target](docs/media/history.png)

![What slows you down: each habit's effect on slips and on time, from a model of your typing](docs/media/history-model.png)

![Settings: each choice beside a preview of what it changes](docs/media/settings.png)

Every capture is a real render of the production build, typed by a script
that behaves like a person. `pnpm capture` regenerates all of them, and a
pull request that changes a captured screen runs it.

## Coming next

In order. Each item moves to the table above when it ships.

| Next                                                | Why                                              |
| --------------------------------------------------- | ------------------------------------------------ |
| Learn: next lesson and player bar as one card       | Mocked up                                        |
| The typing model on the MCP connector               | So an assistant can explain your habits too      |
| Calibration chart for the model on the History page | Predicted slip chance against what happened      |
| Google sign in                                      | Ready in code; needs Google OAuth keys in Vercel |
| Illustrated hands for the finger guide              | Needs real artwork, not drawn shapes             |
| Reproducible ML experiment on per key outcomes (M5) | Every saved run already records per key data     |
| Public repository                                   | After the items above                            |

## What makes it different

Adaptive practice is not new; Keybr already adapts to weak keys. Peckless aims
for the combination: explained practice, trustworthy progress, insights you can
connect to your own AI assistants, and a reproducible ML experiment.

Other apps count which keys are slow. Peckless trains a small model of each
typist in the browser that separates causes (same finger pairs, row jumps,
the pinky, fatigue late in a run), checks it on keys it has not seen yet,
and only shows what it can predict better than your averages. History reads
like a report: a learning curve forecast, each finger against your target,
slips sorted by what went wrong, and how your pace holds. See
[docs/ml.md](docs/ml.md).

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
pnpm capture    # regenerate README screenshots from the running app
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
- [The typing model and the History report](docs/ml.md)
- [Design decisions](docs/adr)
- [Design system: principles, rules and templates](docs/design.md)
- [Contributing and commit convention](CONTRIBUTING.md)

## License

MIT
