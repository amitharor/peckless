# Contributing

## Setup

```sh
pnpm install     # usually installs the git hooks too; see below
pnpm check       # lint, dead code, typecheck, test, build
pnpm dev         # the app on localhost, without an account
```

lefthook installs the git hooks the first time pnpm builds it. On a
machine where pnpm has built it before, pnpm reuses that build and the
hooks are skipped, and `pnpm check` then reports lefthook as an unused
dependency. Install them yourself with `pnpm exec lefthook install`;
`ls .git/hooks` should list `pre-commit` and `commit-msg`.

### Browser tests and accounts

Signing in, sync and the browser tests need Postgres 16. Make a database, a
restricted role for the app, and run the migrations in order, as CI does:

```sh
createdb peckless
psql peckless -c "create role peckless_app login password 'local-only'"
for file in db/*.sql; do psql peckless -v ON_ERROR_STOP=1 -q -f "$file"; done

pnpm build
DATABASE_URL=postgres://peckless_app:local-only@localhost:5432/peckless pnpm e2e
```

`BROWSERS=chromium` runs one browser instead of three, and
`BROWSERS=mobile-webkit` (or `mobile-chromium`) runs the phone suite
([phones and tablets](docs/mobile.md#tests)). `.env.example` lists
every variable the API reads; sign in providers switch on only when both of
their values are set.

To see Stats full, `pnpm exec tsx scripts/seed_typist.ts you@example.com`
(with `DATABASE_URL` as the database owner) gives an account four simulated
months of practice.

## Commits

Peckless uses [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/).
A local hook and CI both validate every commit, and CI validates the PR title
because it becomes the squash commit.

```text
type(scope): summary in the imperative, lowercase, 72 characters or fewer

The body explains why, when the reason is not obvious.
```

| Type          | Use for                    |
| ------------- | -------------------------- |
| `feat`        | New behavior               |
| `fix`         | A bug fix                  |
| `perf`        | Faster, same behavior      |
| `refactor`    | Restructure, same behavior |
| `test`        | Tests only                 |
| `docs`        | Documentation only         |
| `build`, `ci` | Tooling and pipelines      |
| `chore`       | Maintenance                |

Scopes: `typing`, `learning`, `research`, `ml`, `sync`, `auth`, `api`, `mcp`,
`insights`, `db`, `ui`, `docs`, `ci`, `deps`, `repo`.

Breaking changes use `!` and a `BREAKING CHANGE:` footer.

## Branches

- Short branches named `type/short_name`.
- Squash merge into `main` with a conventional title.
- `main` always passes `pnpm check`.

## Rules that protect the product

- Change `docs/data_and_metrics.md` before changing a scoring rule, and bump
  `SCORER_VERSION`.
- Nothing on the keystroke path may touch React state, storage or the network.
- Private research data and model artifacts never go in Git.
- Update captures and docs in the same PR that changes behavior: run
  `pnpm capture` when a captured screen or demo clip changes, and keep
  [docs/roadmap.md](docs/roadmap.md) true. The README stays short: details
  belong in docs and get a link.
- Interface changes follow [docs/design.md](docs/design.md). A change that
  breaks one of its rules changes that file in the same PR.
