# Accounts and sync

Peckless works fully without an account. Signing in adds one thing: your
progress is saved and stays the same on every device.

## Guests

A guest's progress lives in memory. It is gone when the tab closes, and the
results screen says so. Practice done as a guest is carried into the account
if you sign in during the same visit.

## Signing in

| Step               | Method           | Why                                         |
| ------------------ | ---------------- | ------------------------------------------- |
| Create the account | Google or GitHub | Proves who you are and recovers the account |
| Every day after    | Passkey          | One touch, nothing to remember or leak      |

There are no passwords. A passkey is bound to the site's domain, so the
social sign in is what keeps an account reachable if the domain changes.

Sign in is [Better Auth](https://better-auth.com) running in the project's
own API, with its passkey plugin. See `api/_lib/auth.ts`.

## Where data lives

| Data                        | Kind       | Shape                                  |
| --------------------------- | ---------- | -------------------------------------- |
| Evidence per key and pair   | `skills`   | The skill profile                      |
| Recent Flow results         | `history`  | Up to 200 summaries                    |
| The touch typing course     | `learn`    | Keys in play, their evidence, counters |
| Settings and typing choices | `settings` | One object                             |
| Your personal typing model  | `model`    | Its weights and the drill choices      |

Each is one JSON document per typist in the `user_data` table in Postgres
(Neon). Every finished run is also kept as a row in `runs`: its summary,
speed second by second, and per key and per word counts. Raw keystrokes are
never sent.

One thing stays on the device and never syncs: the recent keys the model
refits on after each run, up to the last 30 runs. Each is kept as the
habits that applied, whether it slipped and how long it took, not which
letter it was. If the model learns on another device in the meantime,
they are dropped and start again, so someone who switches devices often
gets less from the refit ([devices.md](devices.md)). Signing out, resetting progress or
deleting the account removes them.

## How sync works

```mermaid
sequenceDiagram
  participant A as Device A
  participant S as API and Postgres
  participant B as Device B
  A->>S: PUT skills (based on version 4)
  S-->>A: version 5
  B->>S: PUT skills (based on version 4)
  S-->>B: 409 stale, here is version 5
  B->>B: merge version 5 with local changes
  B->>S: PUT skills (based on version 5)
  S-->>B: version 6
  Note over A: comes back into view
  A->>S: GET data
  S-->>A: version 6
```

- **No sync button.** A change is sent the moment a run ends. A device
  refreshes whenever it comes back into view or back online.
- **No silent overwrites.** Every write names the version it was based on.
  A stale write is refused with the current copy, merged, and sent again.
- **Merging.** Skills keep the most recently practiced copy of each key and
  pair. History is joined without duplicates. If two devices practice the
  same key at the same moment, the later round wins for that key. Two
  copies of the typing model aren't combined: both are checked, and the one
  that has learned from more keys is kept.
- **Offline.** Changes are kept on the device and sent when it reconnects.
- **Typing never waits.** Sync runs after a run ends, never during one.

## Security notes

- Data routes require a session and only ever read or write the signed in
  typist's rows.
- Writes must come from the app's own origin.
- Signing out removes the cached copy from the device.
- **Switching accounts.** Signing in as another account without signing
  out first cancels every request still running for the first account and
  ignores any late answers to them. The first account's unsent changes wait
  on the device until it signs in again; they never carry over. Each write
  names the account it is meant for, and the server refuses one that
  doesn't match the account signed in.
- **The app connects as a restricted role.** `peckless_app` can read and
  change rows in the app's seven tables and nothing else: it can not create,
  alter or drop anything, create roles, or see tables a later migration adds
  until that migration grants access. Migrations run as the owner, by hand.
  The grants are `db/0004_app_role.sql`, and the browser tests run as this
  role in CI, so a missing grant fails a pull request, not production.

## Page views

The live site counts page views with Vercel Web Analytics, to see how
many people visit and which screens they use. It is not part of your
account and has nothing to do with typing.

- **What the app sends:** the page's address without its query string or
  fragment, so `/connect?client_id=...` is sent as `/connect`. Never what
  you type, your runs, or which account is signed in.
- **What Vercel adds:** the referring site, country, device type,
  browser and operating system, as its Web Analytics reports them.
- **Opting out:** a browser with Global Privacy Control or Do Not Track
  on sends nothing.
- **Where:** only the deployed site. Local development and the tests send
  nothing. The code is `apps/web/src/analytics.ts`.

## Your data, your controls

All of these are in the account panel.

| Control                  | What it does                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Keep my complete history | On by default. Every finished run (Flow, Drill, Learn) is stored in the `run` table. Off keeps only the 200 most recent Flow results. |
| Download my history      | Saves every stored run as a JSON file.                                                                                                |
| Reset progress           | Erases progress and history on every device. The account and its passkeys stay.                                                       |
| Delete account           | Removes the account, passkeys, progress and history. Database cascades guarantee nothing is left behind.                              |

Reset and delete ask for a second confirmation and can not be undone. Runs
finished while offline wait in a small outbox on the device and are sent
with the next sync; sending a run twice is harmless.

## Live push

While the app is in view, a signed in device also watches for changes made
elsewhere, using Neon Realtime.

- The API seals one small query, the versions of this typist's own
  documents, with the user id fixed inside it. The browser can subscribe to
  the sealed query but can not read or alter it, and it expires after about
  a minute, so the browser renews it while the tab is visible.
- When a watched version is newer than the local one, the device pulls.
- Watching stops when the tab is hidden and on sign out.
- It is strictly optional. If Realtime is unreachable or not configured,
  nothing breaks: devices still sync after every run and on focus.

### Additive learning progress

Learning documents lazily acquire a `learnCountersV1` field on the first new
reward. No SQL migration or historical rewrite is required. The existing
top-level XP, lifetime totals and latest practice day are still stored for old
readers. The ledger holds one legacy baseline and one cumulative component per
writer. Joining a component takes its maximum, so resending a write after a
lost response is harmless; summing independent components retains concurrent
rewards. Daily time sums only the latest local calendar date represented; this
is not a new daily history feature.

The last pre-upgrade server snapshot seeds the baseline. An unattributed legacy
copy encountered after migration is treated as a lower bound, not added. If
old clients already collapsed different rewards into one total, the missing
increments cannot be inferred. An offline legacy total above the modern
projection can temporarily mask new increments until the modern sum catches
up. Old readers can display the projected values, but once a document is
migrated the server refuses an old-format PUT instead of silently dropping the
ledger. Reload older tabs into the new build before relying on their progress
sync. Do not roll back this write guard after documents have migrated.

In browsers with Web Locks and local storage, tabs claim distinct persistent
writer slots and a future tab reuses a vacant slot. Each writer has its own
local cache so a second tab's writes cannot overwrite a pending first tab's
snapshot. Without Web Locks, a fresh ID per tab preserves correctness at the
cost of more ledger entries. Practice done while signed out is counted under
a fresh writer, so signing back in adds it to the account instead of reading
it as a resend of the account's own count. Anyone can clear local storage or open more
browser profiles, so the number of writers is not globally bounded. Monitor
payload sizes before a large rollout. Never delete or fold in old components
on just one device: a stale offline copy can reintroduce them. An explicit
server-coordinated compaction protocol would be a separate change.
