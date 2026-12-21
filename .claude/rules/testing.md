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
- Deterministic: no real network, clock or randomness without injection or fakes.
- Mock only at boundaries (HTTP clients, queues, clock). Do not mock the unit under test or pure domain logic.
- API tests run against a local Supabase/Postgres with dummy data. Never against shared or production databases.
- Test data via factories/builders. Never copy production data.
- Every bug fix starts with a failing regression test that reproduces it.
- Coverage on **changed lines** by risk level (`.claude/config/gates.json`): STANDARD 80%, HIGH 85%; overall coverage must not fall. It is a floor, not proof of quality.
- Levels: unit (pure logic, no I/O); integration (services with a real local database, isolated data per test, verify constraints and RLS both ways); API (supertest: status codes, schema, 401/403/404/409, error shape); E2E (Playwright, critical journeys only, required for HIGH risk changes that touch a journey); regression (every bug fix starts with a failing test).
- In CI: every PR runs lint, typecheck, unit, integration and build; E2E on `main` and for PRs touching a critical journey; a failing required check blocks the merge. Flaky tests are fixed or quarantined with a ticket within a sprint.
- Never weaken, skip or delete a failing test to get green; fix the cause or ask.
