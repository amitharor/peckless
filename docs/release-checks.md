# Public release checks

Record the candidate SHA, reviewer and outcome for each step in the release PR. Keep visibility private until all checks pass.

1. In a disposable full clone fetch all branches and tags. Run `gitleaks git --redact --log-opts="--all" .` and inspect historical screenshots, fixtures, author emails and traces for personal data. Rotate any exposed credentials before publishing. Review fork and deployment settings separately.
2. From a clean checkout run `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm experiment` and `git diff --exit-code`. Review dependency advisories, corpus provenance and media permissions.
3. Follow CONTRIBUTING.md with a disposable database. Run browser tests, then check guest isolation, offline retries, account switching, MCP consent and revocation, export and deletion with synthetic accounts.
4. Check every quoted lift against docs/experiment.md. Report the metric, comparator and simulated population together. A relative risk uses a reference slip rate. A sum of typical gaps is a planning estimate, not an expected completion time. Drill reward measures subsequent performance and cannot establish that practice caused a gain.
5. Verify keyboard navigation, focus visibility and reduced motion in each supported browser. Attach only sanitized evidence.
