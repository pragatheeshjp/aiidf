# Framework guide

How the AIIDF framework is built and why. Facts were checked against the official docs (code.claude.com: memory, settings, permissions, hooks, mcp, managed-settings) and by running Claude Code 2.1.353 headlessly on Windows 11. Anything not confirmed is marked **UNVERIFIED**.

## 1. Anatomy of `engineering-framework/.claude/`
| Folder / file | Claude Code feature? | Loaded |
|---|---|---|
| `settings.json` | Yes | Launch (team settings; `settings.local.json` is personal, git-ignored) |
| `rules/` | Yes | Launch (files without `paths:`); keep short |
| `hooks/` | Scripts wired from `settings.json` | On tool use |
| `commands/`, `skills/<name>/SKILL.md`, `agents/<name>.md` | Yes | Descriptions at launch, body on use. Empty `.gitkeep` only: a README in these folders would be read as a command/agent |
| `reference/`, `task-contexts/`, `templates/`, `config/`, `validation/`, `schemas/`, `feedback/` | **No, our conventions** | Never automatically; read when a rule, command or skill points at them |

`CLAUDE.md` (launch folder and parents) loads at launch. Nested `CLAUDE.md` in subfolders of the launch folder load when Claude works there.

## 2. Why the launch folder is separate from the code
Claude opens in `engineering-framework/`; code lives in `../repos/`. Tested:
- `permissions.additionalDirectories` lets Claude read `../repos` etc. with no prompt: **works**.
- Path-scoped rules (`paths:`) on files outside the launch folder: **do not load** (relative, `**/` and absolute patterns all tried). The same rule on a file inside the launch folder does.
- `CLAUDE.md` files inside `../repos/<project>/` (root or nested): **not loaded**.

Consequences: per-stack standards live in `.claude/reference/` and `core-workflow.md` says which one to read before editing; project-specific instructions live in `product-knowledge/docs/services/`. For a repo launched on its own, the adoption kit uses real path-scoped rules.

## 3. Permission policy (balanced), in `settings.json`
- **Allow:** read/search; read-only git; test, lint, typecheck, build, format; local `docker compose` and `supabase`; read-only `gh`.
- **Ask:** `git commit`, `git push`, `gh pr create`, `gh api`, installs, `curl`/`wget`, `WebFetch`.
- **Deny:** `.env*`, `secrets/`, `~/.ssh`, `~/.aws`; `rm -rf`; force-push; `reset --hard`; `clean -f`; Supabase commands that touch a remote project; `psql`; docker prune; `gh pr merge`/`release`/`repo delete`.
- Order is deny → ask → allow, first match wins; lists merge across settings files. `auto`/`bypassPermissions` modes are ignored from project settings.
- Bash patterns are bypassable (`/bin/rm`, `bash -c '...'`), and `Read` denies are best effort for Grep/Glob. So the hooks scan the real command/path:
  - `protect-files.mjs` (Read/Edit/Write): blocks secrets; blocks writes to lockfiles, `.git/`, `.claude/settings*.json`, `.claude/hooks/`.
  - `block-destructive.mjs` (Bash): rm -rf, force-push/push to main (incl. `git -C <dir>`), reset --hard, clean -f, remote Supabase, DROP/TRUNCATE, docker prune, gh merge/release, shell reads of `.env`, `curl | sh`.
  - `format-on-edit.mjs` (PostToolUse): runs the nearest project-local Prettier, found by walking up from the edited file (so it works in `../repos/<project>`); does nothing if there is none; never blocks.
  Hooks block with exit code 2 and a message Claude sees. `.env.example/.sample/.template` stay readable.

**Git in `../repos/<project>`** (tested): `git -C ../repos/<project> <subcommand>` with an **exact** project path. Pre-approve the read-only subcommands per developer in `settings.local.json` (see `settings.local.json.example`); commits and pushes still ask, and destructive forms are blocked by the hooks. Two forms to avoid: (1) a wildcard project path in an allow rule, e.g. `git -C ../repos/* status *`: Claude Code warns that a wildcard before the subcommand also approves options like `-c`/`--exec-path`, which can run arbitrary commands; (2) `cd <dir> && git ...`: Claude Code always asks, because the target repo can carry untrusted hooks/config. Other tools work with `cd ../repos/<project> && npm ...` and the normal allow rules.

## 4. MCP (`.mcp.json`)
Only `${ENV_VAR}` references, no secrets. `enableAllProjectMcpServers` is false, so each developer approves servers. Non-interactive runs (`claude -p`, CI) skip the approval prompt, so never put a write-capable server here.
- **GitHub:** remote HTTP, bearer `GITHUB_MCP_TOKEN` (read-only PAT). Detected and shows "pending approval"; endpoint answers 401 without a token. **UNVERIFIED:** an authenticated session.
- **Atlassian/Jira:** `https://mcp.atlassian.com/v1/mcp`, OAuth via `/mcp`. Not in the Claude Code docs; endpoint reachable (401 without login). **UNVERIFIED:** login and Jira tool calls.

## 5. Commit or keep local
Commit: `CLAUDE.md`, `.claude/` (except `settings.local.json`), `.mcp.json`. Keep local: `CLAUDE.local.md` (**not** auto-ignored; our `.gitignore` covers it), `.claude/settings.local.json`, `.env*`, tokens. Org policy lives in managed settings (Windows `C:\Program Files\ClaudeCode\`, macOS `/Library/Application Support/ClaudeCode/`, Linux `/etc/claude-code/`).

## 6. Gotchas found while testing
- Until the trust dialog is accepted, committed `permissions.allow` rules are ignored (hooks and deny still apply).
- Claude Code will not load `CLAUDE.md` or rules from session-scratchpad paths (`.../claude/s/<digits>/scratchpad`) or `.artifact-work`.
- `CLAUDE.local.md` is supported but must be git-ignored by you.
- Unknown top-level keys in `settings.json` are rejected.

## 7. Tested end to end in `../repos/<project>`
With edits auto-approved (`--permission-mode acceptEdits`), Claude read the two matching `reference/` standards first, made a real `Edit` in `../repos/proj/apps/api/src/math.ts`, and the PostToolUse hook reformatted it with the project's Prettier. Writes to `package-lock.json`, `.env` and `.claude/settings.json` were all blocked (by `protect-files.mjs`, the `Read(.env)` deny rule, and the hook respectively).

## 8. Still unverified
Hooks on macOS/Linux and on Windows without Git Bash; the format hook with a project that has no Prettier but a Prettier config elsewhere; GitHub and Atlassian authenticated sessions; interactive `/memory`, `/permissions`, `/hooks` output; `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD` (tried once, no effect).
