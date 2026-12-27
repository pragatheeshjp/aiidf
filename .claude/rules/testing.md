---
paths:
  - "repos/**/*.test.{ts,tsx}"
  - "repos/**/*.spec.{ts,tsx}"
  - "repos/**/__tests__/**"
  - "repos/*/tests/**"
---

# Testing standards
- **Prove the acceptance criteria, nothing more.** Each AC has exactly one proof: a **unit test** (Vitest, Testing Library for components), or a **manual check** when the AC needs a real database, a real API or a browser (integration or end-to-end). No coverage targets, no extra edge-case tests, no break-it checks.
- **Claude never writes integration or Playwright tests.** A manual check gets written steps and an expected result, is recorded with `eng-state.mjs manual-add`, is commented on the Jira ticket and is reported to the developer as pending from them (`testing` skill).
- Name tests by behaviour (`rejects expired token`); one behaviour per test; Arrange–Act–Assert. Write the AC test first and see it fail for the right reason.
- **Test behaviour, not text.** A test must fail when the behaviour it proves is removed. Never assert on source code, file contents or config text, and no snapshots of config.
- Deterministic: no real network, clock, randomness, filesystem or database; inject or fake them. Mock only at boundaries; never mock the unit under test.
- Test data via factories or builders, dummy data only. Never copy production data.
- Every bug fix starts with a failing unit test that reproduces it (that test is the bug's proof).
- **Before each commit** run the whole unit suite (`pnpm test`), lint, typecheck and build. **CI must be green** (format, lint, typecheck, unit tests, build, audit, secret scan, CodeQL). A CI failure: read the log and fix the cause; if it looks random (flaky), tell the developer: only they re-run a check.
- **Never delete, skip or loosen an existing test to get green.** Change one only when the AC deliberately changes that behaviour, and say so in the commit and the review.
