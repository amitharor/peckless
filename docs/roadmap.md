# Roadmap

What exists and what comes next. Every line is labeled so the README never
claims more than the code does.

## Shipped

| Capability                                                                                     | Status      |
| ---------------------------------------------------------------------------------------------- | ----------- |
| 30 second Flow test with corrections, results and local history                                | Implemented |
| Scoring contract with replayable fixtures                                                      | Implemented |
| CI: lint, types, tests, build, bundle budget, commit convention                                | Implemented |
| Live deployment on Vercel, redeployed on every push                                            | Implemented |
| Adaptive Drill that explains its choice, on this device                                        | Implemented |
| Target speed per key, a forecast, and practice from missed words                               | Implemented |
| Code: timed practice on TypeScript, Python and Rust lines                                      | Implemented |
| Browser tests: Chromium on every pull request, all three browsers on release branches and main | Implemented |
| Learn rebuilt: one key at a time in real words, fast and clean to pass                         | Implemented |
| Learn: a guide that appears only after a hesitation                                            | Implemented |
| Rhythm: evenness score, hesitation feedback, optional beat                                     | Implemented |
| Accounts: GitHub signup (Google ready), passkey sign in, guest mode                            | Implemented |
| Automatic sync across devices with conflict safe writes                                        | Implemented |
| Live push between open devices (Neon Realtime)                                                 | Implemented |
| Data controls: complete history, export, reset, delete account                                 | Implemented |
| Settings and Account pages: previews, synced preferences, guide on miss                        | Implemented |
| MCP connector: read only insights for AI assistants, OAuth with consent                        | Implemented |
| Stats: a report with intervals, forecasts, rhythm, pairs, warm up                              | Implemented |
| Where your next wpm are: each fix priced in wpm                                                | Implemented |
| Model calibration on the Stats page                                                            | Implemented |
| Spaced review: a half life per key and pair, due ones back in Drill                            | Implemented |
| A bandit that learns which kind of drill helps each typist most                                | Implemented |
| New models start from an opt in prior of other typists' models                                 | Implemented |
| A typing model trained in the browser, validated on unseen keys                                | Implemented |
| Drills from the model when no single key stands out                                            | Implemented |
| Phone header in two rows at 390 px                                                             | Implemented |
| The typing model on the MCP connector (`get_habits`)                                           | Implemented |
| Demo clips recorded from the real app by `pnpm capture`                                        | Implemented |
| Reproducible experiment on simulated typists, checked in CI                                    | Implemented |
| Run lengths of 15, 30, 60 and 120 seconds, each with its own best                              | Implemented |
| Results second by second: wpm, raw, slips, best, words as typed                                | Implemented |
| Stats numbers first: bests, matrix, every run, histogram, a year                               | Implemented |
| Run table: sortable, a chart per run, CSV export                                               | Implemented |
| Settings: search, live previews, slip and Backspace rules, pace caret                          | Implemented |
| Live speed and accuracy, time as a bar, caret shapes, text sizes, sound                        | Implemented |
| Settings export, import and reset                                                              | Implemented |
| Settings: one live preview for every typing setting                                            | Implemented |
| Stats that move: every chart animates in once, landing on real values                          | Implemented |
| Progress replay with flags where your average reached each new ten                             | Implemented |
| Then and now: first ten runs race your last ten in real time                                   | Implemented |
| Your day as a 24 hour clock, and each finger's keys side by side                               | Implemented |
| Records: fastest, cleanest, steadiest, best day, longest streak                                | Implemented |
| Touch typing on Stats: keys learned, lesson speed, the key in focus                            | Implemented |
| Pace caret Best replays your best run second by second                                         | Implemented |
| A run that beats a record says which, and by how much                                          | Implemented |
| Problem words: slipped on or slow against the same run, one click drill                        | Implemented |
| This week: the last seven days on one card, saved or shared as an image                        | Implemented |
| Stats, Settings and Account load on demand; every screen passes axe AA                         | Implemented |
| Film: the app in half a minute, the page itself as the film                                    | Implemented |
| Public repository                                                                              | Implemented |
| A refit on your recent runs after each one, with those keys kept on the device                 | Implemented |
| Stored models checked field by field before they are used                                      | Implemented |

## Coming next

In order. Each item moves up to Shipped when it ships.

| Next                                   | Why                                              |
| -------------------------------------- | ------------------------------------------------ |
| Google sign in                         | Ready in code; needs Google OAuth keys in Vercel |
| Illustrated hands for the finger guide | Needs real artwork, not drawn shapes             |
| The experiment on real, opt in data    | Every saved run already records per key data     |
