# Adoption kit (standalone repos)

For a repo that is launched **on its own** (Claude opened in the repo root), not through this workspace. In that case everything is inside the launch folder, so path-scoped rules and nested `CLAUDE.md` files work.

| From | To (in the target repo) |
|---|---|
| `CLAUDE.md` | `CLAUDE.md` (fill the `<placeholders>`, keep under ~150 lines) |
| `module-claude-md/web`, `api`, `supabase` | `apps/web/CLAUDE.md`, `apps/api/CLAUDE.md`, `supabase/CLAUDE.md` |
| `settings.json` | `.claude/settings.json` |
| `../../.claude/hooks/*.mjs` | `.claude/hooks/` |
| `mcp.json` | `.mcp.json` |
| `gitignore-additions.txt` | append to `.gitignore` |
| `CLAUDE.local.md.example`, `settings.local.json.example` | developers copy to `CLAUDE.local.md`, `.claude/settings.local.json` |
| `../../.claude/reference/*.md` | `.claude/rules/*.md`, **adding `paths:` frontmatter** (below) |

Rule frontmatter (key is exactly `paths`; patterns relative to the repo root):
```
---
paths:
  - "apps/web/**/*.{ts,tsx,css}"
---
```
| Reference file | Suggested `paths` |
|---|---|
| frontend-nextjs-react | `apps/web/**/*.{ts,tsx,css}` |
| backend-express-api, backend-errors-logging | `apps/api/**/*.ts` |
| database-supabase-postgres | `supabase/**`, `**/*.sql` |
| infra-docker-ci | `**/Dockerfile*`, `**/docker-compose*.yml`, `.github/workflows/**` |
| quality-testing | `**/*.test.{ts,tsx}`, `**/*.spec.{ts,tsx}`, `tests/**`, `e2e/**` |

Also copy the three short rules from `../../.claude/rules/` (core-workflow without the `../` lines, git-and-jira, security) into the root `CLAUDE.md` or `.claude/rules/`.
Without `paths:` a rule loads every session, so add it for anything stack-specific.
