# engineering-framework

The shareable Claude Code framework of the AIIDF workspace: settings, hooks, always-on rules, per-stack standards, and (as they are built) commands, agents and skills. **Run `claude` from this folder.**

```
CLAUDE.md                 workspace map + working rules (loaded at launch)
SETUP.md                  first-time setup for a new developer
.mcp.json                 GitHub (read-only token) + Atlassian (OAuth) MCP servers
.claude/
  settings.json           permissions (incl. additionalDirectories) + hooks
  hooks/                  Node hooks: secret protection, destructive-command guard, format
  rules/                  short always-on guardrails
  reference/              per-stack coding standards, read on demand
  commands/ agents/ skills/    the Claude Code extension points (empty until built)
  task-contexts/ templates/ config/ validation/ schemas/ feedback/   framework conventions (see their READMEs)
artifacts/                generated outputs (git-ignored)
tools/adoption-kit/       files for using the standard in a standalone repo
```
Concepts, load behaviour, permission policy and test results: `../FRAMEWORK-GUIDE.md`.
