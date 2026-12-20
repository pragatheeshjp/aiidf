# Testing standards
_Applies to: all test files and `e2e/`_
- Pyramid: many fast unit tests, fewer integration/API tests, a small set of E2E tests for critical journeys.
- Name tests by behaviour (`rejects expired token`); one behaviour per test; Arrange–Act–Assert.
- Deterministic: no real network, clock or randomness without injection or fakes.
- Mock only at boundaries (HTTP clients, queues, clock). Do not mock the unit under test or pure domain logic.
- API tests run against a local Supabase/Postgres with dummy data. Never against shared or production databases.
- Test data via factories/builders. Never copy production data.
- Every bug fix starts with a failing regression test that reproduces it.
- Coverage target: >= 80% on changed lines (enforced in CI). It is a floor, not proof of quality.
- Never weaken, skip or delete a failing test to get green; fix the cause or ask.
