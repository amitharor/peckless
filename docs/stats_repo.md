# Long term stats in a GitHub repository

Peckless can keep one typist's stats in a GitHub repository of their own,
updated after every finished run. The repository keeps the whole story,
including how the typing model changed, for as long as it exists.

It is off by default, and it is built for one account: the person running
the deployment. Code: `api/_lib/statsRepo.ts`.

## What the repository holds

| File                   | What's in it                                                                                                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`            | The latest run in words (mode, wpm, first try, when), then the poster.                                                                                                                                                                                                                                        |
| `progress.svg`         | The poster: the latest run, Flow speed run by run with its median, best and target, a practice calendar, streaks, runs by hour, how the typing model's predictions improved, what each habit does now and whether it grew or faded, and totals. Animated where the browser allows; still with reduced motion. |
| `data/runs.csv`        | Every run long enough to measure, newest first: when, mode, wpm, raw wpm, accuracy, seconds, and whether it counts.                                                                                                                                                                                           |
| `data/snapshots.jsonl` | One line per update: everything above at that moment, including each habit's effect, the model's lift and calibration, the learning curve and the drill bandit.                                                                                                                                               |

`runs.csv`, the README and the poster are rebuilt each time.
`snapshots.jsonl` only grows: it is the record of how the model and your
numbers changed, which the account itself doesn't keep. A snapshot is
added only when something other than the time changed.

## When it updates

After a run that is new to the server (a run sent twice doesn't count),
the API waits 10 seconds, so the model and Learn progress from the same
sync arrive first, then commits all three files as one commit, such as
`stats: flow run, 74 wpm`. This happens after the response is sent:
saving a run never waits for GitHub, and a failure only writes a line to
the function's log. If two updates race, the later one reads again and
tries once more.

A run finished offline is counted when the device sends it, so its
snapshot carries the time it arrived, not the time it was typed. Its row in
`runs.csv` has the real time.

`runs.csv` lists what the account stores. With "Keep my complete history"
off, the account keeps only the 200 most recent Flow results, so older
rows would drop out of the CSV; `snapshots.jsonl` keeps its lines either
way.

## Setting it up

1. Create a **private** repository on GitHub. An empty one is fine.
2. Create a fine grained personal access token: GitHub, Settings,
   Developer settings, Personal access tokens, Fine grained tokens. Give it
   access to that one repository only, with **Contents: Read and write**
   and nothing else. Choose an expiry and note it: when it expires, updates
   stop until it is replaced.
3. In the Vercel project's environment variables (Production), add:
   - `STATS_GITHUB_TOKEN`: the token. Paste it into Vercel only; it never
     belongs in the code, a commit or a chat.
   - `STATS_REPO`: the repository, as `owner/name`.
   - `STATS_USER_ID`: your Peckless account's id.
   - `STATS_BRANCH`: optional, `main` by default.
   - `STATS_TIME_ZONE`: optional, your time zone (`America/Toronto`, say)
     for dates, the calendar and streaks; UTC by default.
4. Redeploy. The next finished run writes the first commit.

If nothing appears after a run, look in the project's runtime logs for
"stats repository update failed". "GitHub can't find ... with this token"
means the token was given access to a different repository: edit the
token on GitHub and select the stats repository. The token itself doesn't
change, so nothing in Vercel does either.

To stop, remove `STATS_GITHUB_TOKEN` and revoke the token on GitHub.

## Privacy

The repository gets the same numbers the Stats page and the MCP connector
already show, never the text you typed or single keystrokes. Keep it
private unless you mean to publish your practice.

## The poster

GitHub shows README images through a proxy that runs no scripts and loads
no web fonts, so the poster can't be clicked, and it carries its own
fonts: Bricolage Grotesque and Atkinson Hyperlegible Mono, both under the
SIL Open Font License, cut down to the characters it uses
(`api/_lib/posterFonts.ts` says how). Its two series colours, orange for
slips and violet for key times, pass contrast and colour blindness checks
on its paper. Code: `api/_lib/statsPoster.ts`.
