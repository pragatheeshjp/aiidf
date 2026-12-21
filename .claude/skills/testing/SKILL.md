---
name: testing
description: Write and run tests: failing tests first from acceptance criteria, unit tests (Vitest/Jest, React Testing Library), API and database integration tests on the local stack, coverage on changed lines. Use when adding or changing behaviour, fixing a bug, or verifying a branch.
---

# testing

The testing standard loads from `.claude/rules/testing.md` when you open a test file; follow it.
1. **Map criteria to tests.** List each acceptance criterion in `plan.md` and the test(s) that prove it. For new behaviour and bug fixes write the test first, run it, and show it failing for the right reason.
2. **Unit tests.** Named by behaviour (`rejects an expired token`), one behaviour per test, Arrange-Act-Assert. Deterministic: inject clock, randomness and ids; no real network, filesystem or database. Mock only at boundaries; never mock the unit under test. Cover the happy path, each validation and error branch, boundaries (empty, one, many, maximum) and permission denials. Components: React Testing Library by role and label.
3. **Integration tests** (when the change touches the database or an HTTP contract, and always for HIGH risk). Local stack only (from the project folder: `cd repos/<project> && docker compose up -d`, `supabase start`). Each test creates and cleans its own data through factories; tests pass in any order. Drive the real Express app with supertest: status codes, response schema, 400/401/403/404/409, the single error shape. Run migrations from scratch and verify constraints and every RLS policy both ways. External services are faked at the HTTP boundary.
4. **Run.** Affected tests while iterating, then the full suite once. Report the exact commands and real results.
5. **Coverage.** Measure on changed lines against the risk level's target in `.claude/config/gates.json`. It is a floor: read the tests for missing assertions.
6. **Failures.** Classify each as product bug, test bug, environment or flaky, with evidence. Never weaken, skip or delete a failing test to get green; fix the cause or ask. Test data is dummy data only.
