# engineering-framework

You are launched in the framework folder. Its siblings are reachable as relative paths (listed in `additionalDirectories`):
- `../repos/<project>/`: product code, one git repo per project. **Work happens here.**
- `../product-knowledge/docs/`: curated product/domain knowledge (architecture, contracts, databases, journeys, operations, services, ui). Read-mostly.
- `../source-material/`: raw inputs (Jira exports, BRDs, specs). **Read-only.** Never edit.

Always-on guardrails are in `.claude/rules/` (`core-workflow`, `git-and-jira`, `security`). Per-stack coding standards are in `.claude/reference/` and are read on demand (see `core-workflow`).

## Working in ../repos
- Git: `git -C ../repos/<project> <subcommand> ...` (exact path). Other tools: `cd ../repos/<project> && <command>` (npm, docker, supabase). Do not use `cd ... && git ...`: Claude Code always asks for approval on it.
- `CLAUDE.md` files inside `../repos/*` are **not** loaded (tested), and path-scoped rules cannot match files outside this folder. Project-specific facts belong in `../product-knowledge/docs/services/<project>.md`.

## Editing the framework itself
- Do not state Claude Code behaviour (config keys, hook payloads, load order) without checking the official docs (code.claude.com). Mark anything untested **UNVERIFIED** in `../FRAMEWORK-GUIDE.md`.
- Any hook change needs its payload tests re-run (allowed and blocked cases) before it counts as done.
- Keep this file and everything in `.claude/rules/` short: they load every session. Detail goes in `.claude/reference/` or `../product-knowledge/`.
- Never put real secrets, tokens or production data in any file here.
- Test changes in a scratch copy that is trusted and **not** under a Claude session-scratchpad folder (`.../claude/s/<digits>/scratchpad`): Claude Code won't load `CLAUDE.md` or rules from there, and ignores `permissions.allow` in untrusted folders.
- Folder map and rationale: `../FRAMEWORK-GUIDE.md`.
