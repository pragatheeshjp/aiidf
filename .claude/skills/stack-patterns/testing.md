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

## Integration test setup (one per project; build only if `tests/integration/README.md` is missing)
Only for an AC that needs the real database. The first such AC builds this, as an approved plan step; later ones reuse it.
- `tests/integration/` at the repo root: `vitest.config.ts` (environment `node`, `include: ["tests/integration/**/*.int.test.ts"]`, `fileParallelism: false`), `setup.ts`, `README.md`. The unit config excludes `tests/integration/**`.
- Root script `test:integration` = `vitest run --config tests/integration/vitest.config.ts`. It needs `supabase start` (Docker) and reads the local URL and keys from `supabase status -o env`, never from `.env` files.
```ts
// tests/integration/setup.ts: the only helpers integration tests use
export const admin = createClient(LOCAL_URL, LOCAL_SERVICE_KEY);              // seeding only
export async function resetData() { for (const t of APP_TABLES_CHILD_FIRST) await admin.from(t).delete().not("id", "is", null); } // local data only
export async function signedInAs(user: TestUser) { /* sign in with the anon key, return a client with that session */ }
```
```ts
// tests/integration/projects-rls.int.test.ts
beforeEach(resetData);
it("user B cannot read user A's project (SMD-3 AC2)", async () => {
  const p = await seedProject({ ownerId: USER_A.id });
  const asB = await signedInAs(USER_B);
  const { data } = await asB.from("projects").select().eq("id", p.id);
  expect(data).toEqual([]);
});
```
README: how to start (`supabase start`), reset, the helpers, the run command, this example, and the ticket that built it.

## Manual checks (end-to-end)
An AC that needs a browser journey is not automated: the team tests it by hand. Entry in `manual-checks.md`:
```md
### SMD-4-M1 · SMD-4 AC3 · e2e
A new user can sign up and lands on an empty project list.
Preconditions: local stack running (`pnpm dev`), no user with the test email.
Steps: 1. Open /signup. 2. Sign up with a new email. 3. Confirm through the local mail page.
Expected: the user lands on /projects with "No projects yet".
Status: pending from the developer
```

## Bug fixes
Write the regression unit test first, run it, show it failing for the reason in the bug report, then fix. Name it after the bug (`keeps the discount when the cart is re-opened (PROJ-123)`).
