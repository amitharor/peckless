# From a keystroke to the next drill

How a key press travels through Peckless, and where each step lives.

```mermaid
flowchart TD
  A[Browser input] --> B[Interpret the edit<br/>input.ts]
  B --> C[Session reducer<br/>session.ts]
  C --> D[Render feedback]
  C --> E[Finished run]
  E --> F[Summary and local history]
  E --> G{Eligible for training?<br/>no paste, IME or autocorrect}
  G -->|yes| H[Predict the key, record the loss]
  H --> I[Update the regression weights]
  I -->|next key| H
  I --> R[Refit on your recent runs<br/>refit.ts]
  R --> J[Check lift against your averages]
  J --> K[Stats and drill choice]
```

The reducer in `packages/core/src/session.ts` is the replay boundary: the
same events always give the same state, so nothing that varies, like the
network, sits on the input path. The two sides of the model in `model.ts`
earn trust separately. Timing can be useful even while slip prediction
adds little, so each shows its findings only once it beats your averages.
After the keys, `refit.ts` fits both models again on the runs this device
keeps, and every stored model is checked by `stored.ts` before it is used
([ADR 0008](adr/0008_refit_after_each_run.md)).

## Two devices, one count

Learning totals are counted per writer and merged by taking each writer's
largest value, so a resent write never counts twice and two devices
practising at once both count.

```mermaid
sequenceDiagram
  participant A as Device A
  participant S as Account store
  participant B as Device B
  A->>A: Add to its own counter
  B->>B: Add to its own counter
  A->>S: Sync the learning document
  B->>S: Sync the learning document
  S-->>A: Current state on next sync
  A->>A: Take each writer's maximum, then sum
```

This covers additive learning totals only. Other documents use versioned
writes; see [accounts and sync](accounts_and_sync.md) for every rule.

See also: [decisions](adr), [the typing model](ml.md),
[release checks](release_checks.md).
