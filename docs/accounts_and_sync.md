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

| Data                      | Kind      | Shape               |
| ------------------------- | --------- | ------------------- |
| Evidence per key and pair | `skills`  | The skill profile   |
| Recent Flow results       | `history` | Up to 200 summaries |
| Keys skipped by placement | `learn`   | A list of keys      |

Each is one JSON document per typist in the `user_data` table in Postgres
(Neon). Raw keystrokes are never sent.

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
  same key at the same moment, the later round wins for that key.
- **Offline.** Changes are kept on the device and sent when it reconnects.
- **Typing never waits.** Sync runs after a run ends, never during one.

## Security notes

- Data routes require a session and only ever read or write the signed in
  typist's rows.
- Writes must come from the app's own origin.
- Signing out removes the cached copy from the device.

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
