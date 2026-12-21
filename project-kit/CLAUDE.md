# <Project Name>

<One or two sentences: what this product does and who uses it.>

This project is developed inside the AIIDF workspace: Claude is launched from the workspace root, and the workflow, git and security rules come from there. This file holds only what is specific to this project.

## Stack
Next.js (App Router) + React + TypeScript (strict) in `apps/web`; Node.js + Express API in `apps/api`; shared types and schemas in `packages/shared`; Supabase / PostgreSQL in `supabase/`; Docker Compose for local development; GitHub Actions for CI.
<!-- Change this section if the project differs, and adjust the rule globs in the workspace .claude/rules/ if its folders are not apps/, packages/, supabase/ or src/. -->

## Commands
<!-- Exact and copy-pasteable; run from this project's folder (from the workspace: cd repos/<this-project> && ...). -->
- Install: `<npm ci>`
- Start local stack: `docker compose up -d` and `supabase start`
- Web dev: `<npm run dev -w apps/web>`  ·  API dev: `<npm run dev -w apps/api>`
- Test (all): `<npm test>`  ·  Test (one file): `<npx vitest run path/to/file>`
- Lint / format / typecheck / build: `<npm run lint>` / `<npm run format>` / `<npm run typecheck>` / `<npm run build>`
- New DB migration: `supabase migration new <name>`  ·  Reset local DB: `supabase db reset`

## Architecture
- API layers: route → controller (parse, validate) → service (business rules) → repository (database). Dependencies point inward only.
- Web: server components by default; client components only where interaction needs them.
- Decisions that last are recorded as ADRs in `docs/adr/`.

## Jira
Project key: `<KEY>`  ·  Board: `<url>`
