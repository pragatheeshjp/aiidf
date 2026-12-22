---
paths:
  - "repos/**/*.test.{ts,tsx}"
  - "repos/**/*.spec.{ts,tsx}"
  - "repos/**/__tests__/**"
  - "repos/*/tests/**"
  - "repos/*/e2e/**"
---

# Testing standards
- Pyramid: many fast unit tests, fewer integration/API tests, a small set of E2E tests for critical journeys.
- Name tests by behaviour (`rejects expired token`); one behaviour per test; Arrange–Act–Assert.
- **Test behaviour, not text.** A test must fail when the behaviour it covers is removed or broken. Never assert on source code, file contents or config text (reading a `.ts`/`.yml` file and matching strings), and no snapshots of config. If something can only be checked as text, it belongs in lint or CI, not in a unit test.
- **Break-it check** (required for HIGH risk, good practice always): for the core change, delete or invert the key line, confirm at least one test fails, restore. Note the result in the test evidence.
- Deterministic: no real network, clock or randomness without injection or fakes.
- Mock only at boundaries (HTTP clients, queues, clock). Do not mock the unit under test or pure domain logic.
- API tests run against a local Supabase/Postgres with dummy data. Never against shared or production databases.
- Test data via factories/builders. Never copy production data.
- Every bug fix starts with a failing regression test that reproduces it.
- Coverage on **changed lines** by risk level (`.claude/config/gates.json`): lines STANDARD 80% / HIGH 85%, branches STANDARD 75% / HIGH 80%; overall coverage must not fall. It is a floor, not proof of quality.
- What each layer needs: `apps/web` component and hook tests (Testing Library) for logic and states, Playwright only for journeys; `apps/api` service unit tests plus supertest per route (success, validation 400, 401/403, 404, error shape); `packages/` pure unit tests; `supabase/` an RLS test per table policy (allowed user can, other user cannot) against local Supabase. Patterns: the `stack-patterns` skill.
- Levels: unit (pure logic, no I/O); integration (services with a real local database, isolated data per test, verify constraints and RLS both ways); API (supertest: status codes, schema, 401/403/404/409, error shape); E2E (Playwright, critical journeys only, required for HIGH risk changes that touch a journey); regression (every bug fix starts with a failing test).
- In CI: every PR runs lint, typecheck, unit, integration and build; E2E on `main` and for PRs touching a critical journey; a failing required check blocks the merge. Flaky tests are fixed or quarantined with a ticket within a sprint.
- Never weaken, skip or delete a failing test to get green; fix the cause or ask.
