# apps/web (Next.js)

- App Router. Pages/layouts/route handlers in `app/`; reusable UI in `components/`; data and API clients in `lib/`.
- Server components by default. Add `"use client"` only for state, effects or browser APIs, and keep client components small and leaf-level.
- Env: only `NEXT_PUBLIC_*` values reach the browser. Never put a service-role or secret key in client code.
- Run one test file: `<npx vitest run path>` · Typecheck: `<npm run typecheck -w apps/web>`
- Detailed rules load automatically from the workspace `.claude/rules/frontend.md` and `general-engineering.md`.
