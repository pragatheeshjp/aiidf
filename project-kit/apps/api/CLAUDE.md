# apps/api (Express)

- Layers: `routes/` → `controllers/` → `services/` → `repositories/`. Controllers never talk to the DB; repositories hold all queries.
- Validate every request with a zod schema in the route. Errors go through the central error middleware only.
- Config is read once in `config/` from environment variables and validated at startup. No `process.env` elsewhere.
- **Before any command:** the root setup in the root `CLAUDE.md` (install, local stack). Commands run from the repo root; `<path>` is relative to `apps/api`.
- pnpm: dev `pnpm --filter ./apps/api dev` · one test file `pnpm --filter ./apps/api exec vitest run <path>` · typecheck `pnpm --filter ./apps/api typecheck`
- npm: dev `npm run dev --workspace apps/api` · one test file `npm exec --workspace apps/api -- vitest run <path>` · typecheck `npm run typecheck --workspace apps/api`
- Detailed rules load automatically from the workspace `.claude/rules/backend-api.md` and `errors-logging.md`.
