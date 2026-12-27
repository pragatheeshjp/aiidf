# Testing patterns

## Vitest set-up for the monorepo
- One root `vitest.config.ts` with `test.projects` (one entry per app or package) and coverage with `@vitest/coverage-v8`, reporters `text` and `lcov`. Per-package `environment`: `jsdom` for `apps/web`, `node` elsewhere.
- Scripts: `test` = `vitest run`, `test:coverage` = `vitest run --coverage`. Run one file with `pnpm exec vitest run <path>`.

## Test data factories
```ts
let seq = 0;
export const aProject = (over: Partial<Project> = {}): Project => ({
  id: crypto.randomUUID(), ownerId: USER_A, name: `Project ${++seq}`, createdAt: new Date("2026-01-01T00:00:00Z"), ...over,
});
```
Tests state only what matters to them (`aProject({ name: "" })`); fixed dates, no `Date.now()` in assertions.

## Route test with faked dependencies (still a unit test)
```ts
import request from "supertest";
import { buildApp } from "../src/app";

const app = buildApp(testDeps());          // in-memory fakes for the repository and external HTTP: no database, no network

it("rejects an invoice with a negative amount", async () => {
  const res = await request(app).post("/v1/invoices").set(authAs(USER_A)).send({ customerId: CUSTOMER_1, amountCents: -5 });
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe("VALIDATION");
});
```
Use it only when an AC states a status code, a validation rule or the error shape. One test per AC.

## Mocking
- Outgoing HTTP: MSW (`msw/node`) in unit and API tests; never mock our own services or repositories in an API test.
- Time: `vi.useFakeTimers()` and `vi.setSystemTime(...)`; randomness and ids injected.

## Manual checks (integration and end-to-end)
An AC that needs a real database (RLS allowed and denied), a real external API or a browser journey is not automated: the team tests it by hand. Entry in `manual-checks.md`:
```md
### SMD-3-M1 · SMD-3 AC2 · integration
User sees only their own projects.
Preconditions: local stack (`supabase start`, `supabase db reset`), seeded users A and B.
Steps: 1. Sign in as B. 2. Open /projects. 3. Request /projects/<id of A's project>.
Expected: A's project is not listed; step 3 returns 404.
Status: pending from the developer
```

## Bug fixes
Write the regression unit test first, run it, show it failing for the reason in the bug report, then fix. Name it after the bug (`keeps the discount when the cart is re-opened (PROJ-123)`).
