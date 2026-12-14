# From a keystroke to the next drill

```mermaid
flowchart TD
 A[Browser input] --> B[Interpret edit]
 B --> C[Session reducer]
 C --> D[Render feedback]
 C --> E[Completed run]
 E --> F[Summary and local history]
 E --> G[Eligible training session]
 G --> H[Predict key and record loss]
 H --> I[Update regression weights]
 I -->|Next key| H
 I --> J[Check lift against baseline]
 J --> K[Stats and drill selection]
```

The reducer in packages/core/src/session.ts is the replay boundary. Keep network work off the input path. The two heads in model.ts earn trust separately. Timing can provide a signal even when slip prediction adds little.

```mermaid
sequenceDiagram
 participant A as Device A
 participant S as Account store
 participant B as Device B
 A->>A: Increment local writer component
 B->>B: Increment independent component
 A->>S: Sync learning document
 B->>S: Sync learning document
 S-->>A: Return current state on sync
 A->>A: Join writer maxima and derive totals
```

This example covers additive learning totals only. See [sync](accounts_and_sync.md) for other conflict rules.

## Decision record • Keep evaluation independent of practice

Use the production reducer and model in controlled experiments, with independent seeds and future runs reserved for scoring. A separate model implementation risks drift. Evaluating on the same keys after updating rewards memorization. Sharing the generator's feature assumptions still favours the model, so validate on consented chronological data before generalizing.

## Decision record • Keep the lab separate

Build the lab as a second browser entry. Import the same core while isolating ephemeral practice from account state. This costs an additional page and requires its own accessibility tests. It avoids inserting experimental sessions into real progress. Reconsider when users need saved lab comparisons.

[Existing decisions](adr) · [Release checks](release-checks.md) · [Model card and methods](ml.md)
