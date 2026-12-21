# AIIDF: AI-integrated development framework

Our team's Claude Code workspace: one framework (rules, commands, agents, skills, hooks) for all our products, which live as separate git repositories under `repos/`. Claude plans before it codes, and humans stay in charge of approvals, merges and releases.

**Start here:** `docs/handbook.md`. Then, as needed: `docs/workflow.md`, `docs/agents.md`, `docs/configuration.md`, `docs/security.md`, `docs/coding-standards.md`, `docs/methodology.md`, `docs/integrations.md`.

```
CLAUDE.md        workspace instructions          .claude/     the framework
.mcp.json        GitHub (read-only) and Jira     docs/        handbook and standards
project-kit/     files for each new project      artifacts/   per-ticket working files (local)
repos/<name>/    one clone per product, each its own git repository
```

Always open Claude Code in this folder. Add a project with `/eng-project <name> [git-url]`. Daily flow: `/eng-start <JIRA-KEY> <project>` → `/eng-implement` → `/eng-review` → `/eng-pr`. Small fixes: `/eng-quick`. Status: `/eng-status`.
