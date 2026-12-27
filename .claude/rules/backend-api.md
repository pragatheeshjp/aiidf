---
paths:
  - "repos/*/apps/api/**/*.ts"
---

# Express API standards
- Resources are plural kebab-case nouns, versioned in the path: `/v1/invoice-items`.
- Layers: route → controller (parse/validate, map result) → service (business rules) → repository (queries). No business logic in controllers, no SQL outside repositories.
- Validate body, query and params with zod at the route; reject unknown fields. Never trust `req.*` unvalidated.
- One error shape: `{ "error": { "code": "STRING_CODE", "message": "...", "requestId": "..." } }`. Never leak stack traces or SQL.
- Status codes: 400 validation, 401 unauthenticated, 403 forbidden, 404, 409 conflict, 422 semantic, 5xx only for our faults.
- Every route is authenticated and authorised; new routes default to deny. Use rate limiting on auth and write endpoints.
- List endpoints paginate by default. Public contract changes update the OpenAPI spec in the same PR.
- Async handlers go through a wrapper (or Express 5 native) so rejected promises reach the error middleware.
- Config via validated env at startup; secrets never logged.
- Contract first: decide method, path, request/response schemas, status codes and error cases before writing code.
- Services are plain functions/classes that do not know about HTTP; dependencies are injected so tests can fake them.
- Multi-step writes run in a transaction; operations that can be retried are idempotent.
- Every external call has a timeout; bounded retries with backoff only for idempotent operations.
- An AC about status codes, validation or the error shape is proven by a route test with faked dependencies (supertest on the in-memory app, no database); one that needs the real database is an integration test on the project's one setup (`tests/integration/README.md`).
