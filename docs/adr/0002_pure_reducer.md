# 0002: A pure session reducer in its own package

Status: accepted

## Context

Scoring has many edge cases: corrections, deadlines, pauses, paste and focus
loss. Bugs here silently corrupt every statistic and every later ML feature.

## Decision

All scoring lives in `packages/core` as a pure reducer. It has no DOM, clock or
storage access, and every event carries its own timestamp.

## Alternatives

- **Scoring inside the React component:** quick to write, hard to test, and
  tied to rendering.
- **Deriving scores from the final text only:** loses first attempts, which
  are the signal the adaptive features need.

## Benefit here

A recorded list of events replays to the same state, so each rule in
`docs/data_and_metrics.md` has a fixture. The same package will later run in
Edge Functions and the MCP server.

## Cost

Each keystroke allocates a new state object. Measured cost is planned in
`docs/performance.md`; a mutable buffer is the fallback if it matters.

## Revisit when

Profiling shows the reducer is a meaningful share of the input handler budget.
