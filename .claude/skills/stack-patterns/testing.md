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

## API test (supertest) against the real app
```ts
import request from "supertest";
import { buildApp } from "../src/app";

const app = buildApp(testDeps());          // fakes only at the boundary (e.g. external HTTP)

it("rejects an invoice with a negative amount", async () => {
  const res = await request(app).post("/v1/invoices").set(authAs(USER_A)).send({ customerId: CUSTOMER_1, amountCents: -5 });
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe("VALIDATION");
});
```
Per route: success, validation 400, unauthenticated 401, other user's resource 403/404, missing 404, error shape.

## RLS test: allowed and denied
```ts
const asUser = (jwt: string) => createClient<Database>(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${jwt}` } } });

it("a user cannot read another user's projects", async () => {
  const { data } = await asUser(JWT_USER_B).from("projects").select("id").eq("id", PROJECT_OF_A);
  expect(data).toEqual([]);                                   // RLS hides the row
});
it("the owner can read their project", async () => {
  const { data } = await asUser(JWT_USER_A).from("projects").select("id").eq("id", PROJECT_OF_A);
  expect(data).toHaveLength(1);
});
```
Runs against local Supabase (`supabase start`, `supabase db reset`); users and JWTs come from the seed or a test helper. Never a hosted project.

## Mocking
- Outgoing HTTP: MSW (`msw/node`) in unit and API tests; never mock our own services or repositories in an API test.
- Time: `vi.useFakeTimers()` and `vi.setSystemTime(...)`; randomness and ids injected.

## Playwright E2E
- Only critical journeys (sign-in, the main create/pay flow). Locate by role and label (`getByRole("button", { name: "Save" })`), no CSS selectors or waits by time.
- Runs against the local stack with seeded users; in CI only with `RUN_E2E` and on `main` or PRs labelled `e2e`.

## Bug fixes
Write the regression test first, run it, show it failing for the reason in the bug report, then fix. Name it after the bug (`keeps the discount when the cart is re-opened (PROJ-123)`).
