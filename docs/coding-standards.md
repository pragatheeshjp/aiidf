# Engineering coding standards

Company standards for Next.js / React / TypeScript, Node.js + Express, Supabase / PostgreSQL, Docker and GitHub. This is the full, human-readable text. Claude reads the condensed, machine-checkable subset in `.claude/rules/` (loaded automatically when matching files are touched), and CI enforces what can be enforced deterministically. **Rule of thumb for any rule:** can a tool check it? Then it lives in lint, types, a hook or CI. If not, it is here and in code review. When a rule changes, update this file and the matching rule file in the same pull request.

## Part 1. Coding standards

### 1.1 Principles
- **Separation of concerns.** Transport (HTTP, UI) → application/domain (business rules) → infrastructure (database, external services). Dependencies point inward only; the domain knows nothing about Express, Next.js or Supabase.
- **Clean architecture, applied lightly.** API: `route → controller → service → repository`. Web: server components fetch and compose; client components handle interaction. A rule that can be tested without a server or database belongs in a plain function.
- **SOLID in practice.**
  - *Single responsibility:* a module has one reason to change; if its name needs "and", split it.
  - *Open/closed:* extend by adding a strategy or handler, not by growing an `if/else` chain over types.
  - *Liskov:* a substitute (fake repository, alternative provider) honours the same contract and error behaviour.
  - *Interface segregation:* small, role-specific types (`OrderReader`, `OrderWriter`), not one wide interface.
  - *Dependency inversion:* services receive their dependencies (constructor or parameters); only the composition root wires concrete ones.
- **Design patterns, only when they pay for themselves.** Repository (data access), service layer, adapter (external APIs), strategy (varying rules), factory (complex construction), dependency injection, result/typed-error return for expected failures. Avoid: global singletons, deep inheritance, premature abstraction. *Rule of three:* abstract on the third real duplicate, not the first.
- **Reusability.** Shared types and validation schemas live in one package (`packages/shared`) and are imported, never copied. Search for an existing module before writing a new one.
- **Maintainability.** Small functions (target under 40 lines, lint limit 60), shallow nesting (max 3), cyclomatic complexity at most 10, files under about 400 lines, no dead code, no commented-out code, no TODO without a ticket key. Prefer boring and explicit over clever.

### 1.2 TypeScript and JavaScript
- `strict: true` everywhere; also `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes` for new projects. No `any` (use `unknown` and narrow); no `@ts-ignore` (use `@ts-expect-error` with a reason and ticket); no non-null `!` without a comment.
- Types: `interface` for object shapes that may be extended, `type` for unions and utilities. Prefer string-literal unions over `enum`. Derive types from schemas (`z.infer`) so runtime and compile-time agree.
- Immutability by default (`const`, `readonly`, copy-on-update). No mutation of function arguments.
- `async/await` only; never an unhandled promise (lint `no-floating-promises`); run independent awaits with `Promise.all`.
- `null` means "known to be absent", `undefined` means "not provided"; do not return both from one function.
- ES modules, named exports (default exports only where a framework requires them), no circular imports, no barrel files that hide the dependency graph.
- Dates are UTC ISO-8601 strings or `Date` at the edge only; money is integer minor units, never floating point.
- Equality `===`; no implicit coercion; no `==`.

### 1.3 React and Next.js
- Server components by default; `"use client"` only for state, effects or browser APIs, kept small and at the leaves.
- One exported component per file; props typed with an explicit interface; hooks named `useX`, called unconditionally; effects only for synchronisation with external systems.
- Server Actions and route handlers validate input with zod and check authorisation. Never expose secrets: only `NEXT_PUBLIC_*` reaches the browser.
- Every screen handles loading, empty, error and success; forms show field errors and block double submit.
- Accessibility is a requirement: semantic HTML, labelled controls, keyboard operation, visible focus, contrast, `alt` text; `next/image`, `next/link`. No `dangerouslySetInnerHTML` without sanitisation.

### 1.4 SQL, Docker, configuration
- SQL: lowercase keywords or consistently uppercase (pick one per repo), snake_case, explicit column lists (no `select *` in application code), parameterised queries only.
- Docker: pinned base image versions, multi-stage builds, non-root user, `.dockerignore`, no secrets in images; Compose is for local development only.
- Configuration comes from environment variables, read and validated once at startup (zod); `.env.example` documents every variable without values; no secret in code, image, log or CI output.

### 1.5 Naming conventions

| Thing | Convention | Example |
|---|---|---|
| Files and folders | kebab-case (React components: PascalCase file matching the export) | `order-service.ts`, `OrderList.tsx` |
| Variables, functions | camelCase, verb for functions | `findOrderById` |
| Booleans | `is/has/can/should` prefix | `isActive` |
| Types, interfaces, classes, components | PascalCase, no `I` prefix | `OrderRepository` |
| Constants | UPPER_SNAKE_CASE for true constants | `MAX_PAGE_SIZE` |
| Hooks | `useX` | `useOrders` |
| Test files | `*.test.ts(x)` next to the code or in `tests/` mirroring `src/` | `order-service.test.ts` |
| REST paths | plural kebab-case nouns, versioned | `/v1/order-items` |
| JSON fields | camelCase | `createdAt` |
| DB tables, columns | snake_case, tables plural | `order_items.created_at` |
| Env vars | UPPER_SNAKE_CASE, prefix by system | `SUPABASE_URL` |
| Branches, commits | see Part 2 | `feature/PROJ-123-order-export` |

### 1.6 Folder structure (monorepo)
```
apps/web        Next.js app (app/, components/, lib/)
apps/api        Express API (routes/, controllers/, services/, repositories/, config/, middleware/)
packages/shared types, zod schemas, constants used by both
supabase/       migrations/, seed.sql, config.toml, tests/
docs/ .github/ docker-compose.yml
```
Tests mirror `src/` (or sit beside the file). No business logic in `routes/` or `app/` pages.

### 1.7 Error handling
- Expected failures (validation, not found, conflict) are **typed domain errors** (`NotFoundError`, `ConflictError`, `ValidationError`) carrying a stable code; unexpected failures propagate as exceptions with the original error as `cause`.
- Translate to HTTP **only** in the central error middleware, producing one shape: `{ "error": { "code": "STRING_CODE", "message": "...", "requestId": "..." } }`. Never leak stack traces, SQL or internal paths.
- Never swallow an exception (`catch {}`) and never catch just to log and continue. Catch only what you can handle.
- Async handlers must reach the error middleware (Express 5 does this natively; otherwise wrap).
- Retries only for idempotent operations, with backoff, jitter and a cap; every outbound call has a timeout.
- UI errors: error boundaries per route segment, user-readable messages, no raw error text.

### 1.8 Logging
- Structured JSON through the project logger; never `console.log` in application code. Levels: `error` (needs action), `warn` (unexpected but handled), `info` (business events), `debug` (off in production).
- Every request gets a correlation id, present in all log lines and in error responses.
- **Never log** secrets, tokens, passwords, full card numbers, session ids or personal data; mask identifiers. Log events and ids, not whole payloads.
- Log once, at the boundary that handles the error; do not log and rethrow at every layer.

### 1.9 Security practices (OWASP-aligned)
| Risk | Standard |
|---|---|
| Broken access control | Every route authenticated and authorised; new routes default to deny; check ownership on every record access; RLS enabled with real policies on every table; test denials. |
| Injection | Parameterised queries only; validate every input at the edge with a schema; no string-built SQL, shell commands or HTML. |
| Authentication | Use the platform's auth (Supabase Auth); no custom crypto; short-lived tokens; rate-limit sign-in and write endpoints. |
| Sensitive data | Minimise collection; encrypt in transit; mask in logs; never in URLs; classify new fields. |
| Secrets | Environment variables or a secret manager; never committed; `.env*` blocked from agents; rotate on exposure. |
| Misconfiguration | Secure headers, strict CORS allowlist, no debug in production, least-privilege service roles; the service-role key is server-only and never reaches `apps/web`. |
| Vulnerable components | Dependabot, `npm audit`, dependency review on PRs; pin lockfiles; justify every new dependency. |
| SSRF, XSS, CSRF | Allowlist outbound hosts; escape/sanitise output; anti-CSRF for cookie auth. |
| Supply chain | Pin GitHub Actions to commit SHAs and images to versions or digests. |

### 1.10 API standards
- Resources are plural kebab-case nouns, versioned (`/v1/...`); verbs via HTTP methods. Correct status codes: 200, 201, 204, 400 validation, 401, 403, 404, 409 conflict, 422 semantic, 5xx only for our faults.
- Validate body, query and params; reject unknown fields. List endpoints paginate by default (cursor preferred), with a maximum page size.
- Idempotency for unsafe retries (idempotency key on POSTs that create money or irreversible effects).
- Health checks: `GET /health` (liveness) and, if dependencies matter, `GET /ready`, at the root and outside the versioned API path; unauthenticated, no sensitive data, excluded from rate limits. They are the one documented exception to "every route is authenticated".
- The OpenAPI spec is the contract: breaking changes need a new version path and a deprecation period.

### 1.11 Database standards
- Schema changes only through versioned migrations (`supabase migration new`); never edit a merged migration.
- Backward compatible: expand → migrate → contract; destructive changes in a separate later migration.
- Every table: RLS on, explicit policies, primary key, `created_at`, `updated_at`; constraints carry invariants (NOT NULL, CHECK, UNIQUE, FK); index foreign keys and hot filters, justified in the PR.
- Multi-step writes in a transaction. No production data in seeds or tests. Local database only for development and tests.

### 1.12 Anti-patterns (reject in review)
Business logic in controllers or components; SQL outside repositories; `any` and `@ts-ignore`; swallowed errors; `console.log` and secrets in logs; unvalidated input; unauthenticated routes; `select *`; N+1 queries and unbounded lists; floating-point money; copy-pasted types; shared mutable state; tests that assert implementation details; skipped or weakened tests; commented-out code; magic numbers; "temporary" flags with no owner; unrelated refactors in a feature PR.

## Part 2. GitHub standards

- **Branching:** trunk-based. `main` is always releasable and protected. Short-lived branches (merge within days): `feature/<KEY>-short-desc`, `bugfix/<KEY>-short-desc`, `hotfix/<KEY>-short-desc` (from the latest release tag). No long-lived `develop`; unfinished work hides behind a flag.
- **Commits:** Conventional Commits with the Jira key: `feat(PROJ-123): add invoice export`. Types: feat, fix, docs, refactor, test, chore, perf, ci, build. Imperative, under 72 characters; body explains why; `BREAKING CHANGE:` footer when needed. Small logical commits.
- **Pull requests:** one concern per PR, reviewable in under 30 minutes (target under about 400 changed lines). Title follows the commit convention (it becomes the squash commit). Use the project's PR template (`.github/pull_request_template.md`, from `project-kit/`): what and why, how tested with real results, risk level and gate status, data/contract changes, rollback, reviewer focus.
- **CODEOWNERS:** every path has an owner team; `/.github/`, `/.claude/`, `/supabase/` and auth code need their owners' approval.
- **Mandatory reviews by risk level** (same as `.claude/config/gates.json`): one human reviewer for both STANDARD and HIGH; the developer approves the plan. The author never approves their own PR. A new commit dismisses stale approvals.
- **Branch protection / rulesets on `main`:** pull request required; required status checks (CI verify, CodeQL, dependency review); branches up to date before merge; CODEOWNERS review required; conversations resolved; no force-push, no deletion, no direct pushes (admins included); linear history; signed commits recommended. Checklist: `docs/branch-protection.md`.
- **Merge strategy:** **squash merge** (one commit per PR on `main`, message = PR title plus Jira key). Humans merge; AI never does.
- **Releases and tags:** semantic versioning, annotated tags `vMAJOR.MINOR.PATCH` created from `main` only after the release readiness check; release notes generated from Conventional Commits and reviewed. Hotfix: branch from the tag, fix, PR, tag a patch release, merge back.
- **Repository hygiene:** `.gitignore` covers `.env*`, `node_modules`, build output, `CLAUDE.local.md`, `.claude/settings.local.json`; secret scanning and push protection on; Dependabot on; Actions pinned to SHAs, minimal `permissions:`, no `pull_request_target` with untrusted checkout.

## Part 3. Testing standards

| Level | Purpose | Tools | Rules |
|---|---|---|---|
**Rule: each acceptance criterion has exactly one proof, and nothing more is written.**

| Proof | When | Tools | Rules |
|---|---|---|---|
| **Unit test** | Every AC that can be shown without a real database, API or browser (including route tests with faked dependencies) | Vitest, React Testing Library, supertest on the in-memory app | Written first; fast, deterministic, no network or database; one behaviour per test; Arrange-Act-Assert. |
| **Integration test** | Only an AC that cannot be proven without the real database (RLS both ways, constraints, a migration, a route against the database) | Vitest on the project's **one** setup (`tests/integration/`, Supabase local), `pnpm test:integration` | The first such AC builds the setup as an approved plan step and records it in `tests/integration/README.md` and the knowledge base; every later one reuses it. Runs locally before commit, not in CI. A second setup is a review BLOCKER. |
| **Manual check** (end-to-end) | An AC that needs a browser journey | The team, on the local stack | Claude writes preconditions, steps and expected result, records it and comments on the Jira ticket; the developer runs it and reports the result; the PR lists it as a checkbox. |
| **Regression** | A fixed bug stays fixed | Unit test | Every bug fix starts with a test that fails first. |

- **Not required:** coverage targets, extra edge-case tests, break-it checks, Playwright suites, integration tests an AC does not demand.
- **Test data:** factories/builders with dummy data; no production data, ever; seeds are deterministic; secrets for tests are fake and clearly labelled.
- **Mocking:** mock only at the boundary (HTTP clients, queues, clock, randomness); prefer small fakes over mocks; never mock the unit under test or domain logic; contract-test the fakes against the real service where it matters.
- **Quality of tests:** named by behaviour, independent, no `sleep`, no order dependence; flaky tests are fixed or quarantined with a ticket within a sprint. Never skip, weaken or delete a failing test to get green.
- **In CI:** on every push and PR run format, lint, typecheck, the unit suite, build, dependency audit, secret scan and CodeQL. A failing required check blocks the merge. Existing tests are never deleted, skipped or loosened to get green.

## Part 4. Quality standards

| Area | Standard | Enforced by |
|---|---|---|
| Linting | ESLint with `typescript-eslint` strict, React, a11y and import rules; complexity, depth and function-length limits as in 1.1 | CI (`npm run lint`), editor, hook-formatted |
| Formatting | Prettier, no debate | CI check, `format-on-edit` hook |
| Static analysis | `tsc --noEmit` strict; CodeQL (`javascript-typescript`); Semgrep optional | CI |
| Dependency scanning | Dependabot (npm, Actions, Docker), `npm audit --audit-level=high`, dependency review on PRs | CI, weekly |
| Secret scanning | GitHub secret scanning with push protection; Gitleaks optional | Repo settings, CI |
| SAST | CodeQL on PRs, `main` and weekly | CI |
| Vulnerability management | Proposed SLAs (security owner to confirm): Critical mitigate in 48 h, fix in 7 days; High 30 days; Medium 90 days; Low backlog. Exceptions need a written risk acceptance with an owner and expiry. | Tickets, review |
| Build validation | Clean install from the lockfile (`npm ci`), build, Docker image builds, migrations apply from scratch (`supabase db reset`) | CI |
| AI-assisted checks | Code, security and architecture reviewer agents prepare review; they never replace the above or the human reviewers | Agents, `gates.json` |

## Quick reference card
1. Validate at the edge, authorise every route, RLS on every table, parameterised queries.
2. Layers inward only; business rules in services; no SQL outside repositories.
3. Typed errors, one error shape, no swallowed exceptions, structured logs with a correlation id, no secrets in logs.
4. `strict` TypeScript, no `any`, schemas as the source of types.
5. One proof per acceptance criterion (unit test first, or a manual check); a failing test first for every bug; never skip a failing test.
6. Branch `feature|bugfix|hotfix/<KEY>-...`, Conventional Commits with the key, squash merge, humans merge and release.
7. Pin Actions to SHAs, Dependabot on, no secrets in code, `.env*` never read by agents.
8. Evidence before "done": quote the real lint, typecheck, test and build output.
