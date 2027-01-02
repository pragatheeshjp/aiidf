# Configuration guide

How Claude Code is configured in this workspace, what each file does, and what to commit. Behaviour described here was checked against the Claude Code documentation and by test unless marked **UNVERIFIED**.

## 1. Instruction files: the CLAUDE.md hierarchy

| Level | File | Loaded | Committed | Use for |
|---|---|---|---|---|
| Organisation | Managed `CLAUDE.md` deployed by IT (Windows `C:\Program Files\ClaudeCode\`, macOS `/Library/Application Support/ClaudeCode/`, Linux `/etc/claude-code/`) | Every session, cannot be excluded | n/a | Company-wide rules. Not used at our size. |
| User | `~/.claude/CLAUDE.md` | Every session | No | Personal preferences across all projects (example: `docs/examples/global-CLAUDE.md.example`) |
| Workspace | `CLAUDE.md` (AIIDF root) | At launch | Yes (AIIDF repo) | How the workspace and its projects are used. Keep very short. |
| Project | `repos/<project>/CLAUDE.md` | When Claude reads or edits a file in that project | Yes (project repo) | Stack, exact commands, architecture, Jira key. Keep under ~150 lines. |
| Module | `repos/<project>/apps/web/CLAUDE.md`, `.../apps/api/CLAUDE.md`, `.../supabase/CLAUDE.md` | When Claude reads or edits a file in that folder | Yes (project repo) | Short module-specific notes |
| Always-on rules | `.claude/rules/*.md` without `paths:` | At launch | Yes | Workflow, git and Jira, security, definition of done, degraded mode |
| Path-scoped rules | `.claude/rules/*.md` with `paths:` frontmatter | When Claude reads, writes or edits a matching file | Yes | Coding standards per area (frontend, API, database, tests, Docker/CI), matched in every project through `repos/*/...` globs |
| Personal, per repo | `CLAUDE.local.md` | At launch, read after `CLAUDE.md` | **No** (not ignored automatically; our `.gitignore` covers it) | Local URLs, personal notes (example: `docs/examples/CLAUDE.local.md.example`; rules in handbook §9a) |
| Imports | `@path/to/file.md` inside a CLAUDE.md | With the importing file | Yes | Pulling in a longer document; avoid for large files, they load every session |

Rules of thumb: anything needed in every session goes in the root file or an always-on rule and must stay short; anything specific to an area goes in a path-scoped rule or a module file; anything that must be enforced goes in a hook, a permission rule or CI, not in prose. Launch `claude` from the AIIDF root so all of this applies; a project opened on its own gets none of it. Check what loaded with `/memory` and `/context`.

Rule frontmatter (the key is exactly `paths`; globs are relative to the workspace root; invalid YAML makes the rule load always):
```
---
paths:
  - "repos/*/apps/api/**/*.ts"
---
```

## 2. Settings files and precedence
Highest wins: managed settings → command-line flags → `.claude/settings.local.json` (personal, git-ignored) → `.claude/settings.json` (team, committed) → `~/.claude/settings.json` (personal defaults).
Permission lists **merge** across files, and evaluation order is **deny → ask → allow** with the first match winning, so nobody can allow locally what the team file denies.

What `.claude/settings.json` sets here: the default model (`sonnet`), the permission lists (§3), the hooks (§4), `enableAllProjectMcpServers: false` (each developer approves MCP servers), and a `statusLine` (`.claude/scripts/statusline.mjs`): a context bar under the prompt (green below 40%, yellow to 70%, red above, with a /clear or /compact hint), the active ticket and stage, the model and Claude Code's own session cost estimate. It runs locally and costs no tokens; a developer who prefers their own status line overrides it in `.claude/settings.local.json`. The read-only git rules for each project go to the developer's own `settings.local.json` (`eng-project.mjs add <name>`), so the shared file stays the same for everyone; `/eng-doctor` warns when it differs from git. Rules nobody may weaken can also be deployed as managed settings (`docs/security.md` §7). Unknown top-level keys are rejected by Claude Code.

## 3. Permissions (summary; the security rationale is in `docs/security.md`)
- **Allow:** reading and searching; `cd repos/<project>`; for each registered project read-only git, `git switch`, `git add` (exact repository name, e.g. `git -C repos/shop status`); test, lint, typecheck, build and format commands; local Docker Compose and local Supabase commands; read-only `gh`; read-style Jira and GitHub MCP tools; the ticket-state commands that only restrict or record.
- **Allowed without asking:** `git -C repos/<project> push` to `epic/`, `feature/` and `bugfix/` branches (the epic story loop pushes after every story); pushes to `main`, `master` or `develop` and force-pushes stay blocked by hook.
- **Deny the PowerShell tool:** AIIDF sessions use one shell, Bash (Git Bash on Windows), which the permission rules and every hook cover; permission rules written as `Bash(...)` do not apply to Claude Code's separate PowerShell tool. The shell guards also run on PowerShell as a backstop.
- **Ask:** `git commit`, other `git push`, `gh pr create`, installs, `curl`/`wget`, web fetch, every Jira write, and `approve-plan`, `quick`, `close`. The first two are also blocked for Claude by `block-destructive.mjs`, because a permission prompt alone was bypassed in a live run; the developer approves by typing `approve` (both risk levels), which the `approve-prompt.mjs` UserPromptSubmit hook records. The same hook stops a second ticket in one session once, so Claude asks whether to `/clear` first; `--same-session` records the developer's choice to continue.
- **Deny:** secrets and credential folders, destructive git and shell commands, Supabase commands against a hosted project, `psql`, merging and releasing, Jira delete/admin tools.

Syntax notes that cost us time: a Bash wildcard needs a space (`Bash(npm run test *)`); file rules use `Edit(...)` (a `Write(...)` rule is ignored); MCP rules are bare names with globs only after `mcp__<server>__`; an allow rule with a wildcard before a git subcommand is unsafe and Claude Code warns about it; `cd <dir> && git ...` always prompts. Risky modes (`auto`, `bypassPermissions`) cannot be switched on from project settings.

## 4. Hooks
| Hook | Event | Purpose |
|---|---|---|
| `protect-files.mjs` | before Read, Edit, Write, Grep, Glob | Matches the real file however the path is spelled (resolved, case-insensitive, without a `::$DATA` stream or trailing dots, and through links); blocks secrets and credential files, also a Grep `glob` or Glob `pattern` that targets `.env`; blocks edits to lockfiles, `.git/`, Claude settings, hooks, `.claude/config/`, `.claude/validation/` and ticket state; settings, hooks, config and tests open only in a maintainer session (Claude Code started with `AIIDF_MAINTAINER=1`, for example `$env:AIIDF_MAINTAINER=1; claude`), which Claude's own commands cannot switch on. Each block is logged to `artifacts/<KEY>/blocks.log` (rule and path only). Also on Grep and MultiEdit: blocks every read, search or edit of `product-knowledge/` except by the `knowledge-keeper` agent (`.ignore` keeps the folder out of code searches) |
| `block-destructive.mjs` | before Bash and PowerShell (the same command field) | Blocks destructive commands and shell access to secrets or ticket state, checking each part of a chained command; free-text values (`--reason`, `--title`, `-m` ...) are ignored by the approval rule. Outside a maintainer session it also blocks shell commands that change `.claude/` settings, hooks, config or tests; running a framework script, reading, `git add` and `git commit` stay allowed. Like every guard, it blocks if it crashes (fail closed). Each block is logged to `artifacts/<KEY>/blocks.log` (rule and the first 200 characters of the command), which triggers the learning step in `/eng-pr` It also stops Claude from updating the workspace: `upgrade.mjs` without `--check`, `git pull`, or a merge, rebase or reset onto origin in the AIIDF root (handbook §10a). |
| `stage-guard.mjs` | before Edit, Write, Bash, PowerShell | The plan-approval gate, project isolation and quick-mode limits, for the edit tools and for shell commands that change files in a project (read part by part; the project comes from `cd`, `git -C`, `--prefix`, named paths or the current folder). Read-only commands, tests, lint, typecheck, build and frozen installs always pass; a branch, commit or push needs only the approved plan. An epic story's files only in `artifacts/<EPIC>/<STORY>/` |
| `format-on-edit.mjs` | after Edit, Write | Runs the project's Prettier on the changed file |
| `notify.mjs` | Notification | Desktop notification when Claude waits for the developer |
| `approve-prompt.mjs` | UserPromptSubmit | When the developer types `approve` / `approve by <name>`: approves the active ticket's plan, or grants a pending quick-mode request (`request-quick`) made in the same session less than 30 minutes before and after the active ticket's last change, and tells Claude the result. Any other typed reply withdraws a pending quick request; `init`, `switch`, `quick` and `approve-plan` drop it too |
| `session-log.mjs` | SessionEnd | Saves the session's usage report (`session-metrics.mjs --json`) as one line in `artifacts/metrics/sessions.jsonl` (local, git-ignored). Runs after the session, in the background: no tokens, nothing added to context |
**CI protects the guards:** `.github/workflows/framework-checks.yml` runs `test-hooks.mjs`, `check-framework.mjs` and the PR agent check on every pull request and every push to `main`, on Ubuntu and Windows. `check-framework.mjs` also fails when a guard is no longer wired: each of `protect-files`, `block-destructive`, `stage-guard`, `jira-guard` (PreToolUse) and `approve-prompt` (UserPromptSubmit) must be present with a matcher that still covers its tools, every hook must run with `"shell": "bash"`, and a short list of core deny rules must stay.

Hooks are Node scripts run through Git Bash on Windows (`"shell": "bash"`) with `$CLAUDE_PROJECT_DIR`; a hook blocks by exiting with code 2 and its message is shown to Claude. An allow rule cannot override a hook. **UNVERIFIED:** macOS, Linux, and Windows without Git Bash.

## 5. Model selection
Project default `sonnet` (`model` in settings). Agents set their own: `opus` for planning, review, security and root-cause work, `sonnet` for implementation, tests and docs. Change per session with `/model`, per run with `claude --model <name>`.

## 6. MCP servers
`.mcp.json` at the repo root holds the GitHub (read-only header, token from `GITHUB_MCP_TOKEN`) and Atlassian (OAuth) servers; it contains no secrets. Set `GITHUB_MCP_TOKEN` in your shell environment. Details and optional servers: `docs/integrations.md`.

## 7. What to commit
| Commit | Keep local or secret |
|---|---|
| **AIIDF repository:** `CLAUDE.md`, `CHANGELOG.md`, `.claude/` (rules, commands, agents, skills, hooks, config, templates, validator, `settings.json`), `.mcp.json`, `docs/`, `project-kit/` | `CLAUDE.local.md`, `.claude/settings.local.json`, `.env*`, tokens and keys, `artifacts/<KEY>/`, everything under `repos/` |
| **Each project repository:** its code, `CLAUDE.md` and module `CLAUDE.md` files, `.github/`, `docs/` | `.env*` (except `.env.example`), build output |

## 8. Things that surprised us
- Until the trust dialog is accepted, committed `allow` rules are ignored; hooks and `deny` rules still apply.
- Claude Code does not load `CLAUDE.md` or rules from session-scratchpad folders; test in a normal folder.
- Path-scoped rules and a project's `CLAUDE.md` only work for files inside the folder Claude was launched in, which is why the projects live under `repos/` inside the workspace and Claude is launched from the workspace root.
- `cd <dir> && git ...` and absolute paths in `git -C` do not match the allow rules; use `git -C repos/<project> ...` exactly.
- Headless runs (`claude -p`) cannot answer permission prompts: anything in the ask list is refused, and project MCP servers load without the approval prompt.
