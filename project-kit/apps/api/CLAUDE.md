# apps/api (Express)

- Layers: `routes/` → `controllers/` → `services/` → `repositories/`. Controllers never talk to the DB; repositories hold all queries.
- Validate every request with a zod schema in the route. Errors go through the central error middleware only.
- Config is read once in `config/` from environment variables and validated at startup. No `process.env` elsewhere.
- Run one test file: `<npx vitest run path>` · Typecheck: `<npm run typecheck -w apps/api>`
- Detailed rules load automatically from the workspace `.claude/rules/backend-api.md` and `errors-logging.md`.
