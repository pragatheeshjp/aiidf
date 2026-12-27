---
paths:
  - "repos/**/*.test.{ts,tsx}"
  - "repos/**/*.spec.{ts,tsx}"
  - "repos/**/__tests__/**"
  - "repos/*/tests/**"
---

# Testing standards
- **Prove the acceptance criteria, nothing more.** Each AC has exactly one proof: a **unit test** (Vitest, Testing Library for components); an **integration test** only when the AC cannot be proven without a real boundary (database queries, constraints, RLS, migrations, a route against the real database); or a **manual check** for a browser journey (end-to-end). No coverage targets, no extra edge-case tests, no break-it checks.
- **One integration setup per project.** Read `repos/<project>/tests/integration/README.md` first. If it exists, reuse its start, reset, seed and helpers, and only add test files. If it does not, the first AC that demands an integration test builds it as a planned, approved step and writes that README. Never build a second setup or change it without a plan line approved by the developer. Integration tests run with `pnpm test:integration`, locally only, never in CI.
- **Claude never writes Playwright tests.** A manual check gets written steps and an expected result, is recorded with `eng-state.mjs manual-add`, is commented on the Jira ticket and is reported to the developer as pending from them (`testing` skill).
- Name tests by behaviour (`rejects expired token`); one behaviour per test; Arrange–Act–Assert. Write the AC test first and see it fail for the right reason.
- **Test behaviour, not text.** A test must fail when the behaviour it proves is removed. Never assert on source code, file contents or config text, and no snapshots of config.
- Unit tests are deterministic: no real network, clock, randomness, filesystem or database; inject or fake them. Integration tests reset and seed their own data through the setup's helpers. Mock only at boundaries; never mock the unit under test.
- Test data via factories or builders, dummy data only. Never copy production data.
- Every bug fix starts with a failing unit test that reproduces it (that test is the bug's proof).
- **Before each commit** run the whole unit suite (`pnpm test`), lint, typecheck and build; with an integration AC in the story or ticket, also `pnpm test:integration`. **CI must be green** (format, lint, typecheck, unit tests, build, audit, secret scan, CodeQL). A CI failure: read the log and fix the cause; if it looks random (flaky), tell the developer: only they re-run a check.
- **Never delete, skip or loosen an existing test to get green.** Change one only when the AC deliberately changes that behaviour, and say so in the commit and the review.
