# Contributing

## Setup

```sh
pnpm install     # also installs the git hooks
pnpm check       # lint, typecheck, test, build
```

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
