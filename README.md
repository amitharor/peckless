<div align="center">

<img src="docs/media/logo.svg" width="72" alt="" />

# Peckless

**Stop pecking, start flowing.**<br/>
A touch typing trainer that finds the patterns behind your slips, drills exactly those, and tells you why.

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
explanation. Peckless is built around four ideas:

- **Explain, don't just measure.** A small model of your typing, trained
  in your browser, separates the patterns linked to slow keys: pairs like
  `ed` and `un`, row jumps, the outer keys, fading late in a run.
  [How it works](docs/ml.md)
- **Practice picks itself.** Drill builds from your weakest keys, the
  words you missed, or the habits the model found, and always says why it
  chose them. [Learning rules](docs/learning.md)
- **Stats that go deeper.** Bests at every length, best against average
  against the last 10, every run with rolling averages, wpm gained per hour
  of practice, a year of activity, every letter pair, warm up and time of
  day tested against noise, and each fix priced in wpm.
  [What it measures](docs/ml.md#the-statistics-and-why-each-one-matters)
- **Progress you can trust.** Scoring is a written contract and every run
  replays to the same result. Pasted or autocorrected runs don't count.
  [Scoring contract](docs/data_and_metrics.md)

## See it

<table>
  <tr>
    <td width="50%"><img src="docs/media/demo-drill.gif" alt="Drill explaining which keys it picked and why, with the finger guide on" /></td>
    <td width="50%"><img src="docs/media/demo-stats.gif" alt="Scrolling Stats: every run replayed with milestone flags, the race of then and now, the speed histogram, a year of practice, the day as a clock, letter pairs and the keyboard" /></td>
  </tr>
  <tr>
    <td><b>Drill</b> picks the practice and shows its reasons.</td>
    <td><b>Stats</b> leads with numbers: bests, averages, every run, a year of practice, then the patterns behind them.</td>
  </tr>
  <tr>
    <td><img src="docs/media/demo-code.gif" alt="Typing real looking TypeScript with symbols and indentation" /></td>
    <td><img src="docs/media/demo-learn.gif" alt="Learn: hands on the home row, then lessons of real words with every key's progress above" /></td>
  </tr>
  <tr>
    <td><b>Code</b> trains brackets, symbols and indents on real TypeScript, Python and Rust.</td>
    <td><b>Learn</b> teaches touch typing one key at a time, in real words, and only moves on when a key is fast <i>and</i> clean.</td>
  </tr>
</table>

<sub>Every clip is the real app. Stats shows four simulated months of practice from <a href="scripts/seed_typist.ts"><code>scripts/seed_typist.ts</code></a>: keystrokes from a typist with planted habits, run through the same scoring and model code. The rest is typed live by a script.</sub>

<details>
<summary><b>More screens</b></summary>
<br/>

| Stats                                                                                                                                                                                                                      | Progress                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ![Usual speed with its margin, bests at every length, and best against average against the last 10](docs/media/stats.png)                                                                                                  | ![Every run replayed from the first, with averages of 10 and 100, best so far, a flag where the average first reached each new ten, and first try accuracy below](docs/media/stats-progress.png) |
| **Activity**                                                                                                                                                                                                               | **What slows you down**                                                                                                                                                                          |
| ![A year of practice as a heatmap, and minutes and average speed by day](docs/media/stats-activity.png)                                                                                                                    | ![Each pattern's effect on slips and time, and the model's calibration](docs/media/stats-model.png)                                                                                              |
| **Letter pairs**                                                                                                                                                                                                           | **Rhythm**                                                                                                                                                                                       |
| ![Every letter pair shaded by speed, and the slowest pairs](docs/media/stats-pairs.png)                                                                                                                                    | ![The gap before every key, and how much time pauses cost](docs/media/stats-rhythm.png)                                                                                                          |
| **Then and now**                                                                                                                                                                                                           | **Hands**                                                                                                                                                                                        |
| ![Your first ten runs racing your last ten over the same words in real time](docs/media/stats-race.png)                                                                                                                    | ![Every letter's speed on the keyboard, and each finger's keys side by side](docs/media/stats-hands.png)                                                                                         |
| **Records**                                                                                                                                                                                                                | **Touch typing**                                                                                                                                                                                 |
| ![Fastest, cleanest and steadiest runs, best day and longest streak, each pinned to when it happened](docs/media/stats-records.png)                                                                                        | ![All 26 letters in the order Learn teaches them, and every Learn lesson with the lesson where each key arrived](docs/media/stats-touch.png)                                                     |
| **This week**                                                                                                                                                                                                              | **Problem words**                                                                                                                                                                                |
| ![The last seven days on one card: speed change, minutes, days practised and records, ready to save as an image](docs/media/stats-week.png)                                                                                | ![The words you slip on or slow down on most, with a button to practise them](docs/media/stats-words.png)                                                                                        |
| **Film: what it found, over the footage**                                                                                                                                                                                  | **Film: the last card is the page**                                                                                                                                                              |
| ![The film page mid way: the Stats habits in the footage on the left, and the page's own slab on the right saying it found a 2.1 times higher chance of a slip on pairs like ed, un, ki and ft](docs/media/film-habit.png) | ![The end of the film page: the bird, the name, Practise what slows you down, and buttons to start typing or watch again, with the app's header back](docs/media/film-end.png)                   |
| **Result**                                                                                                                                                                                                                 | **Settings**                                                                                                                                                                                     |
| ![Speed and accuracy beside the run second by second, one strip of numbers, and the words as typed](docs/media/results.png)                                                                                                | ![The typing settings beside one pinned line that types itself with every choice and names the last change](docs/media/settings.png)                                                             |

</details>

## A model of how you type

Two people can both type 55 wpm for completely different reasons: one
slips on pairs like `ed` and `un`, the other just keeps
pausing. A generic trainer gives them the same lesson. Peckless doesn't.

After every Flow, Drill and Code run, two small models learn how much each habit goes with a
higher chance of a slip and a longer time per key, **with every other habit
held equal**. That's what a per key count can't do. They find patterns, not
proof of cause, so drills test them: practise the habit and see whether it
shrinks.

> For one typist, at their usual slip rate: on pairs like ed, un, ki and
> ft, a slip is **2.1 times** as likely and keys take **1.50 times** as long.

- **Readable by design.** Logistic and linear regression over 15 named
  habits and a baseline. Every weight becomes a sentence like the one above.
- **Honest about itself.** Each key is predicted _before_ the model learns
  from it, and the score is measured against your own averages. It says
  nothing until it beats them.
- **Private and free.** Learned in your browser after every run, key by
  key and then by a refit on your recent runs, which stay on your
  device. The model is about 1 KB of weights, and it syncs with the rest of your
  progress when you sign in ([what syncs](docs/accounts_and_sync.md)).
  New typists can start from an opt in
  average of other typists' models (served once five typists share). In
  the [experiment](docs/experiment.md) that makes slip predictions beat
  your own average on later runs after a median of 1 run instead of 2.
  The app waits longer before it shows anything: slip habits show after a
  median of 6 runs (3 minutes) with the prior, and 17.5 without it.
- **Used everywhere.** On the Stats page, in Drill when no single key
  stands out, and in your own AI assistant through the MCP connector.
- **Out in the open.** The Film page shows it in half a minute: the real
  app on a demo account, with the page itself turning over between scenes
  and every number read from the app on screen.

### Every method, picked for one typist in a browser

| Job                           | Method                                                                    | Chosen over, because                                                                                |
| ----------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Why you slip, why you're slow | Logistic regression, and linear regression on log time                    | Trees and neural nets need more data, retrain slower, and explain through a second tool             |
| Learning after every run      | Online SGD with an L2 penalty, then a weighted refit on your last 30 runs | SGD alone was slow to learn and to let go of a fixed habit; lasso flips between habits that overlap |
| A useful model from day one   | Shrinkage toward an average of other typists                              | A shared model only knows the average typist; this one hands over to you                            |
| Knowing when it's right       | Progressive validation, calibration, your own averages as the bar         | A held out set wastes scarce data; accuracy alone can't check a stated chance                       |
| Which drill to give you       | Thompson sampling with a robust reward                                    | Epsilon greedy needs a tuned rate; RL needs thousands of episodes                                   |
| What to review, and when      | Beta prior, 14 day fading, a review half life per key                     | SM-2 and FSRS expect graded answers; typing gives clean or not                                      |
| When a Learn key is learned   | Wilson lower bound on accuracy                                            | 10 out of 10 isn't proof, and the normal interval breaks at 100%                                    |
| Whether a pattern is real     | Bootstrap medians, Welch and Student t, a power law of practice           | Means with fixed cutoffs call noise a trend on a handful of runs                                    |

**[Read how Peckless learns you →](docs/ml.md)** Two typists with the same
score and different problems, every method above against its alternatives,
how the model checks itself, and an experiment on 40 simulated typists.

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

| Area            | What's there                                                                                                                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Hot path**    | React renders once. A key runs a pure reducer and touches one element. Handler p95 **0.3 ms**, 1.8 ms with the CPU slowed 4×. [Measured](docs/performance.md)                                                                                                                                    |
| **Correctness** | Events carry timestamps, so any session replays exactly. Input from paste, IME composition and autocorrect is detected and kept out of scores.                                                                                                                                                   |
| **ML**          | Online logistic and linear regression with L2 and a population prior, refit after each run by Newton and ridge, progressive validation and calibration, a Thompson sampling bandit, spaced review, bootstrap and Welch intervals. A [reproducible experiment](docs/experiment.md) checked in CI. |
| **Sync**        | Offline first. Additive per device counters merge without conflicts; versioned writes; live push between open devices.                                                                                                                                                                           |
| **Auth**        | Passkeys and GitHub. An OAuth 2.1 server with consent, so assistants get read only access through MCP. [Connector](docs/mcp.md)                                                                                                                                                                  |
| **Data**        | Postgres reached through a role that can only touch rows. Export, reset and delete from the app. Page views are counted by Vercel Web Analytics, path only ([what is sent](docs/accounts_and_sync.md#page-views)).                                                                               |
| **Quality**     | 211 unit tests, 44 browser tests in Chromium, Firefox and WebKit against a real database, axe accessibility checks on every screen in both themes, strict TypeScript, Biome, a bundle budget, conventional commits.                                                                              |
| **Design**      | A written [design system](docs/design.md) with templates every screen follows. Captures and clips are regenerated from the real app.                                                                                                                                                             |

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
apps/web          React app: practice, Learn, Stats, Film, Settings, Account
packages/core     scoring, skill evidence, the typing model, drills, word lists
api               auth, sync, runs and the MCP server, as one Vercel function
db                SQL migrations
e2e               browser tests
scripts           capture, latency, the demo typist, CI helpers
research          the reproducible ML experiment
docs              contracts, decisions, design system
```

</details>

## Docs

| Read                                           | For                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| [The typing model](docs/ml.md)                 | Why a model, every choice behind it, and how it compares            |
| [Learning rules](docs/learning.md)             | How Drill, Learn and the target speed decide what's next            |
| [How Learn teaches](docs/learn.md)             | The research, what keybr and the school tutors get wrong, the rules |
| [Scoring contract](docs/data_and_metrics.md)   | Exactly how speed, accuracy and every saved field are measured      |
| [Performance](docs/performance.md)             | Latency and bundle size, measured                                   |
| [Accounts and sync](docs/accounts_and_sync.md) | Sign in, offline first sync, and conflict handling                  |
| [Phones and tablets](docs/mobile.md)           | The phone app, and why typing there needs a hardware keyboard       |
| [Stats on GitHub](docs/stats_repo.md)          | Long term stats in your own repository, after every run             |
| [AI assistants (MCP)](docs/mcp.md)             | Connecting Claude or another assistant to your practice             |
| [Design system](docs/design.md)                | The look, the rules and the screen templates                        |
| [The engine](packages/core/README.md)          | Using the reducer and typing model on their own, outside the app    |
| [Architecture](docs/architecture.md)           | From a keystroke to the next drill, and how devices merge counts    |
| [Decisions](docs/adr)                          | Architecture decision records                                       |
| [Experiment](docs/experiment.md)               | Does each piece of ML beat the simple thing? Reproducible numbers   |
| [Roadmap](docs/roadmap.md)                     | What has shipped and what comes next                                |
| [Changelog](CHANGELOG.md)                      | What changed in each release                                        |
| [Contributing](CONTRIBUTING.md)                | Branches, commits and checks                                        |
| [Release checks](docs/release_checks.md)       | What to verify before each release                                  |

<br/>

<div align="center"><sub>The name comes from "hunt and peck", the habit it helps you leave behind. MIT licensed.</sub></div>
