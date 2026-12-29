---
name: stack-patterns
description: "Code patterns for our stack: Next.js server actions and Supabase auth, Express layers, zod config and errors, Supabase migrations and RLS, Vitest unit tests, the integration test setup and manual checks, Docker images. Use when writing or reviewing code in these areas and the project has no pattern yet."
---

# stack-patterns

The rules (`.claude/rules/`) say what is required; these files show how. Read **only** the file for the area you are working in:

| Area | File |
|---|---|
| Next.js pages, server actions, Supabase in the web app | `nextjs.md` |
| Express routes, validation, errors, logging, config | `express-api.md` |
| Migrations, RLS policies, typed client, seed data | `supabase.md` |
| Unit tests, route tests with fakes, the integration test setup, manual checks, test data | `testing.md` |
| Dockerfile and Compose | `docker.md` |

1. **The project wins.** If the project already has a pattern for this (look first in a neighbouring file), follow it; use these only to fill a gap. If you deviate from a pattern here, say why in the plan.
2. **Adapt, do not paste.** Names, paths and package names are examples. Check the installed versions in `package.json` before using an API: when the installed version differs, follow its documentation and note the difference.
3. A pattern that turns out wrong or outdated is fixed here through a PR (`/eng-learn` proposes it).
