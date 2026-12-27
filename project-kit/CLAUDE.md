# <Project Name>

<One or two sentences: what this product does and who uses it.>

This project is developed inside the AIIDF workspace: Claude is launched from the workspace root, and the workflow, git and security rules come from there. This file holds only what is specific to this project.

## Stack
Next.js (App Router) + React + TypeScript (strict) in `apps/web`; Node.js + Express API in `apps/api`; shared types and schemas in `packages/shared`; Supabase / PostgreSQL in `supabase/`; Docker Compose for local development; GitHub Actions for CI.
<!-- Change this section if the project differs, and adjust the rule globs in the workspace .claude/rules/ if its folders are not apps/, packages/, supabase/ or src/. -->

## Commands
Run from this project's folder (from the workspace: `cd repos/<this-project> && ...`). **Package manager:** the committed lockfile decides: `pnpm-lock.yaml` → pnpm, `package-lock.json` → npm. Never commit both. Delete the column you do not use.

**Node:** the version in `.nvmrc` (kit default 24, the current LTS). If a ticket names another version, change `.nvmrc`, `engines.node` in `package.json` and this line together.

**Setup, once per clone:** install (below), then `docker compose up -d` and `supabase start` when the project has `supabase/config.toml`. The module `CLAUDE.md` files assume this is done.

| Task | pnpm | npm |
|---|---|---|
| Install | `pnpm install` (pnpm via `corepack enable`) | `npm install` |
| Root script (test, lint, format, typecheck, build, test:coverage) | `pnpm <script>` | `npm run <script>` |
| Script in one app | `pnpm --filter ./apps/web <script>` | `npm run <script> --workspace apps/web` |
| One test file | `pnpm exec vitest run <path>` | `npx vitest run <path>` |
| Web dev · API dev | `pnpm --filter ./apps/web dev` · `pnpm --filter ./apps/api dev` | `npm run dev --workspace apps/web` · `npm run dev --workspace apps/api` |

- New DB migration: `supabase migration new <name>`  ·  Reset local DB: `supabase db reset`

**Script contract** (CI calls these names; keep them in the root `package.json`): `format`, `format:check`, `lint`, `typecheck`, `test`, `test:coverage`, `build`. Optional, local only and not called by CI: `test:integration`, added by the first acceptance criterion that needs the real database (setup and helpers in `tests/integration/README.md`; reuse it, never build a second one). End-to-end criteria are manual checks the team runs.

## Architecture
- API layers: route → controller (parse, validate) → service (business rules) → repository (database). Dependencies point inward only.
- Web: server components by default; client components only where interaction needs them.
- Decisions that last are recorded as ADRs in `docs/adr/`.
- Team knowledge (glossary, how it works, pitfalls, decisions) is in `docs/knowledge.md`; read it before planning.

## Jira
Project key: `<KEY>`  ·  Board: `<url>`
