# <Project Name>

<One or two sentences: what this product does and who uses it.>

This project is developed inside the AIIDF workspace: Claude is launched from the workspace root, and the workflow, git and security rules come from there. This file holds only what is specific to this project.

## Stack
Next.js (App Router) + React + TypeScript (strict) in `apps/web`; Node.js + Express API in `apps/api`; shared types and schemas in `packages/shared`; Supabase / PostgreSQL in `supabase/`; Docker Compose for local development; GitHub Actions for CI.
<!-- Change this section if the project differs, and adjust the rule globs in the workspace .claude/rules/ if its folders are not apps/, packages/, supabase/ or src/. -->

## Commands
<!-- Exact and copy-pasteable; run from this project's folder (from the workspace: cd repos/<this-project> && ...). -->
- Install: `pnpm install` (Node version in `.nvmrc`; pnpm via `corepack enable`)
- Start local stack: `docker compose up -d` and `supabase start`
- Web dev: `<pnpm --filter web dev>`  ·  API dev: `<pnpm --filter api dev>`
- Test (all): `pnpm test`  ·  Test (one file): `pnpm exec vitest run path/to/file`  ·  Coverage: `pnpm test:coverage`
- Lint / format / typecheck / build: `pnpm lint` / `pnpm format` / `pnpm typecheck` / `pnpm build`
- New DB migration: `supabase migration new <name>`  ·  Reset local DB: `supabase db reset`

**Script contract** (CI calls these names; keep them in the root `package.json`): `format`, `format:check`, `lint`, `typecheck`, `test`, `test:coverage`, `build`; optional `test:integration`, `test:e2e`; and `"prepare": "husky"`.

**Local git hooks** (`.husky/`, from the AIIDF project kit): pre-commit runs lint-staged and, if installed, a gitleaks scan of staged changes; pre-push runs typecheck and tests. Set up once: `pnpm add -D husky lint-staged` and the `prepare` script above. Never skip them with `--no-verify`.

## Architecture
- API layers: route → controller (parse, validate) → service (business rules) → repository (database). Dependencies point inward only.
- Web: server components by default; client components only where interaction needs them.
- Decisions that last are recorded as ADRs in `docs/adr/`.
- Team knowledge (glossary, how it works, pitfalls, decisions) is in `docs/knowledge.md`; read it before planning.

## Jira
Project key: `<KEY>`  ·  Board: `<url>`
