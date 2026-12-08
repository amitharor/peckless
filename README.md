<div align="center">

<img src="docs/media/logo.svg" width="72" alt="" />

# Peckless

**Stop pecking, start flowing.**<br/>
A touch typing trainer that works out _why_ you slip, drills exactly that, and tells you why.

[![Live](https://img.shields.io/badge/live-peckless.vercel.app-FFB81C?style=flat-square&labelColor=1B1530)](https://peckless.vercel.app)
[![CI](https://github.com/amitharor/peckless/actions/workflows/ci.yml/badge.svg)](https://github.com/amitharor/peckless/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-1B1530?style=flat-square)

<img src="docs/media/demo-flow.gif" width="860" alt="A 30 second Flow run typed at double speed, ending on the result: the run drawn as a line with each slip marked, and what to practise next" />

<sub>A real run on the production build, typed by a script and played at 2× speed.</sub>

</div>

<br/>

**Contents** · [Why](#why-peckless) · [See it](#see-it) · [The model](#a-model-of-how-you-type) · [Engineering](#engineering) · [Run it](#run-it) · [Docs](#docs)

## Why Peckless

Typing trainers count which keys you get wrong. That's a list, not an
explanation. Peckless is built around five ideas:

- **It knows if you're really touch typing.** From timing alone, it works
  out which keys share a finger, spots pinkies that never get used, and
  retrains the keys on the wrong finger.
  [How](docs/ml.md#are-you-really-touch-typing)
- **Explain, don't just measure.** A small model of your typing, trained
  in your browser, separates the causes behind slow keys: one finger
  twice in a row, row jumps, the pinky, fading late in a run.
  [How it works](docs/ml.md)
- **Practice picks itself.** Drill builds from your weakest keys, the
  words you missed, or the habits the model found, and always says why it
  chose them. [Learning rules](docs/learning.md)
- **Stats that go deeper.** A margin of error on your speed, a forecast to
  your target, where your time really goes, every letter pair, warm up and
  time of day tested against noise, and each fix priced in wpm.
  [What it measures](docs/ml.md#the-statistics-and-why-each-one-matters)
- **Progress you can trust.** Scoring is a written contract and every run
  replays to the same result. Pasted or autocorrected runs don't count.
  [Scoring contract](docs/data_and_metrics.md)

## See it

<table>
  <tr>
    <td width="50%"><img src="docs/media/demo-drill.gif" alt="Drill explaining which keys it picked and why, with the finger guide on" /></td>
    <td width="50%"><img src="docs/media/demo-stats.gif" alt="Scrolling Stats: the learning curve forecast, speed against accuracy, rhythm, the typing model, letter pairs and warm up" /></td>
  </tr>
  <tr>
    <td><b>Drill</b> picks the practice and shows its reasons.</td>
    <td><b>Stats</b> goes deep: forecasts, margins of error, rhythm, letter pairs, and each fix priced in wpm.</td>
  </tr>
  <tr>
    <td><img src="docs/media/demo-code.gif" alt="Typing real looking TypeScript with symbols and indentation" /></td>
    <td><img src="docs/media/demo-learn.gif" alt="The Learn course map, then the first lesson's first screens" /></td>
  </tr>
  <tr>
    <td><b>Code</b> trains brackets, symbols and indents on real TypeScript, Python and Rust.</td>
    <td><b>Learn</b> starts from zero: 24 lessons, a guide that fades, stars and badges.</td>
  </tr>
</table>

<sub>Every clip is the real app. Stats shows a simulated month of practice from <a href="scripts/seed_typist.ts"><code>scripts/seed_typist.ts</code></a>: keystrokes from a typist with planted habits, run through the same scoring and model code. The rest is typed live by a script.</sub>

<details>
<summary><b>More screens</b></summary>
<br/>

| Your hands                                                                                                                                     | Stats                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ![The keyboard by the finger that really types each key, read from timing: the pinky keys are on the ring fingers](docs/media/stats-hands.png) | ![Typical speed with its margin, the vital numbers, and where the next wpm are](docs/media/stats.png)               |
| **What slows you down**                                                                                                                        | **Letter pairs**                                                                                                    |
| ![Each habit's effect on slips and time, and the model's calibration](docs/media/stats-model.png)                                              | ![Every letter pair shaded by speed, and the slowest pairs](docs/media/stats-pairs.png)                             |
| **Rhythm**                                                                                                                                     | **Result**                                                                                                          |
| ![The gap before every key, and how much time pauses cost](docs/media/stats-rhythm.png)                                                        | ![The run as a line with each slip marked, one strip of numbers, and what to practise next](docs/media/results.png) |

</details>

## A model of how you type

Two people can both type 55 wpm for completely different reasons: one
slips when a finger has to type twice in a row, the other just keeps
pausing. A generic trainer gives them the same lesson. Peckless doesn't.

After every run, two small models learn how much each habit changes your
chance of a slip and the time a key takes, **with every other habit held
equal**. That's what a per key count can't do.

> When one finger types two keys in a row (ed, un), a slip is **1.3 times**
> as likely and keys take **1.51 times** as long.

- **Readable by design.** Logistic and linear regression over 16 named
  habits. Every weight becomes a sentence like the one above.
- **Honest about itself.** Each key is predicted _before_ the model learns
  from it, and the score is measured against your own averages. It says
  nothing until it beats them.
- **Private and free.** Trained online in your browser in milliseconds.
  Only about 1 KB of weights syncs. New typists can start from an opt in
  average of other typists' models, so it's useful three times sooner.
- **Used everywhere.** On the Stats page, in Drill when no single key
  stands out, and in your own AI assistant through the MCP connector.

**[Read how Peckless learns you →](docs/ml.md)** Two typists with the same
score and different problems, why this kind of ML and not a neural net or
an LLM, how it checks itself, and what each statistic is for.

## Engineering

```mermaid
flowchart LR
  subgraph Browser
    K[Keystroke] --> C[Controller] --> R[Pure reducer<br/>packages/core]
    R --> P[One class change<br/>and a caret move]
    R -. run ends .-> M[Typing model<br/>trains on device]
  end
  subgraph Vercel
    A[One function: auth, sync, runs, MCP]
  end
  M --> V[(Vault: skills, history,<br/>learn, settings, model)]
  V <--> A <--> DB[(Neon Postgres<br/>restricted role)]
  A <--> AI[Your AI assistant<br/>OAuth 2.1 + MCP]
```

| Area            | What's there                                                                                                                                                                                                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hot path**    | React renders once. A key runs a pure reducer and touches one element. Handler p95 **0.3 ms**, 1.8 ms with the CPU slowed 4×. [Measured](docs/performance.md)                                                                                                                                                   |
| **Correctness** | Events carry timestamps, so any session replays exactly. Input from paste, IME composition and autocorrect is detected and kept out of scores.                                                                                                                                                                  |
| **ML**          | Online logistic and linear regression with L2 and a population prior, progressive validation and calibration, a finger map from timing (ICM with bootstrap stability), a Thompson sampling bandit, spaced review, bootstrap and Welch intervals. A [reproducible experiment](docs/experiment.md) checked in CI. |
| **Sync**        | Offline first. Additive per device counters merge without conflicts; versioned writes; live push between open devices.                                                                                                                                                                                          |
| **Auth**        | Passkeys and GitHub. An OAuth 2.1 server with consent, so assistants get read only access through MCP. [Connector](docs/mcp.md)                                                                                                                                                                                 |
| **Data**        | Postgres reached through a role that can only touch rows. Export, reset and delete from the app.                                                                                                                                                                                                                |
| **Quality**     | 132 unit tests, 26 browser tests in Chromium, Firefox and WebKit against a real database, strict TypeScript, Biome, a bundle budget, conventional commits.                                                                                                                                                      |
| **Design**      | A written [design system](docs/design.md) with templates every screen follows. Captures and clips are regenerated from the real app.                                                                                                                                                                            |

**Stack:** TypeScript · React 19 · Vite · CSS Modules · Vitest · Playwright ·
Better Auth · Model Context Protocol · Postgres (Neon) · Vercel · pnpm workspaces

## Run it

Needs Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev        # the app on localhost
pnpm check      # lint, types, tests, build
pnpm e2e        # browser tests; needs a built app and DATABASE_URL
pnpm capture    # regenerate the screenshots and demo clips
```

<details>
<summary><b>Repository layout</b></summary>

```text
apps/web          React app: practice, Learn, Stats, Settings, Account
packages/core     scoring, skill evidence, the typing model, drills, word lists
api               auth, sync, runs and the MCP server, as one Vercel function
db                SQL migrations
e2e               browser tests
scripts           capture, latency measurement, CI helpers
docs              contracts, decisions, design system
```

</details>

## Docs

| Read                                           | For                                                               |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| [The typing model](docs/ml.md)                 | Why a model, every choice behind it, and how it compares          |
| [Learning rules](docs/learning.md)             | How Drill, Learn and the target speed decide what's next          |
| [Scoring contract](docs/data_and_metrics.md)   | Exactly how speed, accuracy and every saved field are measured    |
| [Performance](docs/performance.md)             | Latency and bundle size, measured                                 |
| [Accounts and sync](docs/accounts_and_sync.md) | Sign in, offline first sync, and conflict handling                |
| [AI assistants (MCP)](docs/mcp.md)             | Connecting Claude or another assistant to your practice           |
| [Design system](docs/design.md)                | The look, the rules and the screen templates                      |
| [Decisions](docs/adr)                          | Architecture decision records                                     |
| [Experiment](docs/experiment.md)               | Does each piece of ML beat the simple thing? Reproducible numbers |
| [Roadmap](docs/roadmap.md)                     | What has shipped and what comes next                              |
| [Contributing](CONTRIBUTING.md)                | Branches, commits and checks                                      |

<br/>

<div align="center"><sub>The name comes from "hunt and peck", the habit it helps you leave behind. MIT licensed.</sub></div>
