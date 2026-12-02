# 0004: Neon Postgres and self hosted Better Auth

Status: accepted

## Context

Accounts need Google and GitHub signup, passkey sign in, and data that
follows the typist across devices, at no cost.

## Options

| Option                           | Passkeys          | Free projects | Verdict                      |
| -------------------------------- | ----------------- | ------------- | ---------------------------- |
| Supabase                         | Experimental      | 2 active      | Blocked by the project limit |
| Neon with its hosted auth        | Not supported     | 100           | No passkeys                  |
| Neon with Better Auth in our API | Supported plugin  | 100           | Chosen                       |
| Firebase                         | No native support | n/a           | Rejected                     |

## Decision

Postgres on Neon. Better Auth runs inside one Vercel function next to a
small data API.

## Consequences

- Passkeys, Google and GitHub come from one library that we configure.
- We own the API and its access checks, instead of database row policies.
- Sync is request based with versioned writes; live push can be added later.
