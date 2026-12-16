# Release checks

The repository is public, so everything that reaches `main` is published.
Run these checks for every release, before it is tagged.

Record the candidate commit, the reviewer and the outcome of each step in
the release PR. Use a `release/` branch for the candidate. Its PR runs the
history scan and the Chromium, Firefox and WebKit suites. Record the results
alongside the manual checks below. If a step fails, fix it before tagging;
a credential that reached the public history must be rotated, not just
removed.

1. **History.** In a fresh full clone, fetch every branch and tag and run
   `gitleaks git --redact --log-opts="--all" .`. Look through old
   screenshots, fixtures, author emails and traces for personal data.
   Rotate any credential that ever appeared. Check fork and deployment
   settings separately.
2. **Build.** From a clean checkout run `pnpm install --frozen-lockfile`,
   `pnpm exec lefthook install` (see CONTRIBUTING.md), `pnpm check`,
   `pnpm experiment` and `git diff --exit-code`. Review dependency
   advisories, where the word lists come from, and the rights
   to every image and clip.
3. **Accounts.** Follow CONTRIBUTING.md with a throwaway database. Run the
   browser tests, then check with test accounts: guest data stays
   separate, offline writes retry, switching accounts doesn't mix data,
   MCP consent and revoking it work, and export and delete work.
4. **Claims.** Check every number quoted in the README and docs against
   docs/experiment.md, and give the metric, what it's compared with and
   the simulated population together. A "times as likely" needs a
   reference slip rate. A sum of typical key times is a planning estimate,
   not an expected finishing time. A drill's reward tracks the next run;
   it can't show that the practice caused the gain.
5. **Access.** In each supported browser, check keyboard navigation,
   visible focus and reduced motion. Attach only cleaned up evidence.
