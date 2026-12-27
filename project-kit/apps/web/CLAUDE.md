# apps/web (Next.js)

- App Router. Pages/layouts/route handlers in `app/`; reusable UI in `components/`; data and API clients in `lib/`.
- Server components by default. Add `"use client"` only for state, effects or browser APIs, and keep client components small and leaf-level.
- Env: only `NEXT_PUBLIC_*` values reach the browser. Never put a service-role or secret key in client code.
- **Before any command:** the root setup in the root `CLAUDE.md` (install, local stack). Commands run from the repo root; `<path>` is relative to `apps/web`.
- pnpm: dev `pnpm --filter ./apps/web dev` · one test file `pnpm --filter ./apps/web exec vitest run <path>` · typecheck `pnpm --filter ./apps/web typecheck`
- npm: dev `npm run dev --workspace apps/web` · one test file `npm exec --workspace apps/web -- vitest run <path>` · typecheck `npm run typecheck --workspace apps/web`
- Detailed rules load automatically from the workspace `.claude/rules/frontend.md` and `general-engineering.md`.
