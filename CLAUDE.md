# AIIDF workspace

Claude is launched from this folder. It holds the team's Claude Code framework (`.claude/`) and, under `repos/`, one clone per product. Every ticket belongs to exactly one project.

## Projects
- Each product is its own git repository in `repos/<project>/`, with its own `CLAUDE.md` (stack, commands, architecture) that loads when you work there. Read it before running that project's commands.
- Project commands: `cd repos/<project> && <command>` (npm, docker, supabase, gh).
- Git: `git -C repos/<project> <subcommand> ...`. Do not use `cd ... && git ...`; it always asks for approval.
- See the projects with `node .claude/hooks/eng-project.mjs list`. A new clone is registered once with `/eng-project <name>`.
- Never edit two projects in one ticket, and never copy code between projects.

## Where things are
`repos/<project>/` product code (edits need an approved plan or quick mode; the project's `docs/`, `README.md` and `CLAUDE.md` are always editable) · `artifacts/<KEY>/` per-ticket working files (local, git-ignored) · `docs/` the team handbook and standards · `product-knowledge/<project>/` how each product works: read only through `/eng-ask` (hook-enforced) · `project-kit/` files copied into each new project (CLAUDE.md templates, CI, PR template) · `.claude/` the framework.

How we work: `docs/handbook.md`. Personal notes go in `CLAUDE.local.md` (git-ignored).
