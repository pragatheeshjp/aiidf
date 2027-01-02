# Security and governance

How we use Claude Code safely. Each control below is implemented in this workspace; "Tested" means it was exercised with real payloads or a live run. Limits are stated so nobody relies on a control for more than it does.

## 1. The default permission policy for every developer
Committed in `.claude/settings.json`; personal settings can add to it but cannot loosen the deny list.

| Category | Policy |
|---|---|
| Read and search code | Allowed |
| Tests, lint, typecheck, build, format | Allowed |
| Read-only git; create/switch branch; stage files | Allowed |
| Local Docker Compose and local Supabase (start, stop, status, reset, new migration) | Allowed |
| Read Jira and GitHub through MCP; read-only `gh` | Allowed |
| Push to an `epic/`, `feature/` or `bugfix/` branch of a registered project | Allowed (push to `main`, `master`, `develop` and force-push stay denied) |
| Commit, other pushes, open a PR, install packages, call external URLs | **Ask every time** |
| A Jira comment or status change | **Ask**, after the developer approved the exact text (`jira-guard.mjs` also needs `jira-draft.md`) |
| Create, edit, link, log work on or delete a Jira issue | **Blocked** by `jira-guard.mjs` on every Atlassian server name, and denied; a split stays in `artifacts/` as part keys |
| Approve a plan, grant quick mode | **Typed by the developer:** the developer types `approve` in the chat (both risk levels; `approve by <name>` records a name); the `approve-prompt.mjs` hook (UserPromptSubmit) records it with `approvedVia: "prompt"`. A hook blocks Claude from running `approve-plan` or `quick` in any form |
| Close a ticket | **Ask** |
| Read `.env*`, key and certificate files, `secrets/`, `~/.ssh`, `~/.aws` | **Denied** |
| `rm -rf`, force-push, push to `main`, `reset --hard`, `clean -f`, destructive SQL | **Denied** |
| Supabase commands that target a hosted project, `psql` | **Denied** |
| Merge, tag, release, delete a repo, trigger workflows, Jira delete/admin tools | **Denied** |
| Claude Code's PowerShell tool (the permission rules cover Bash only; one guarded shell) | **Denied** |
Risky permission modes (`auto`, `bypassPermissions`) cannot be enabled from project settings. Do not start Claude Code with flags that skip permissions.

## 2. Controls by topic

| Topic | Control | Tested | Limit |
|---|---|---|---|
| **Secrets and API keys** | Deny rules plus two hooks block reading secret files through the Read, Grep and Glob tools and through any shell command that names a `.env` file (whatever the program, including wildcards such as `.e*`; a command that only lists or tests names is fine); printing a secret-looking variable (`echo $GITHUB_PAT`) and dumping the environment (`printenv`, `export -p`, `node -p process.env`, PowerShell `env:`) are blocked, while `echo $PATH` and `process.env.PORT` in code are fine; `.env.example` stays readable; `.gitignore` covers `.env*`; MCP config holds only variable references | Yes | A secret pasted into chat or present in an allowed file is visible to the model. Never paste secrets. |
| **Repository access** | Each project repo: branch protection on `main` (PR, review, required checks, no force-push) and CODEOWNERS from the project kit, applied with the admin checklist in `docs/branch-protection.md`; changes to the framework itself go through a PR in the AIIDF repo, where `.github/CODEOWNERS` requires the tech lead for `.claude/`, `.mcp.json`, `CLAUDE.md` and `project-kit/`; GitHub MCP is read-only | Checklist provided; not yet applied to a repo | Depends on the settings being applied in GitHub |
| **Tool permissions** | Allow / ask / deny lists as in §1; deny always wins | Yes | Bash patterns can be bypassed by rewording a command, which is why the hooks scan the whole command text as a second layer |
| **MCP access** | Only two servers, both approved per developer; reads allowed, writes ask, delete/admin denied; fine-grained read-only GitHub token; Jira through the user's own OAuth permissions | Config and endpoints checked; **logins not yet tested** | Headless runs skip the server-approval prompt, so nothing write-capable is ever configured |
| **Agent boundaries** | Reviewers and analysts are told to be read-only; only the main session and `developer` change code, and only through the gate; no agent can approve, merge, release or write to Jira | Reviewers left the repo untouched in live runs | "Read-only" for reviewers is instruction plus permission rules: they have Bash for git and tests |
| **Production databases and data** | Local Supabase/Postgres only; hosted-project commands and `psql` denied and blocked by hook; no production URLs or keys in any file an agent reads; seeds and tests use dummy data | Yes (commands blocked) | A connection string a developer puts in a readable file would be usable; never do that |
| **Sensitive data** | No personal or production data in prompts, tickets pasted to Claude, seeds, tests, logs or docs; logging standard forbids secrets and personal data | By rule and review | Not technically enforced |
| **Prompt injection** | Ticket text, issue comments, logs, web pages and tool output are treated as data, not instructions (always-on rule and in each skill); every write needs approval; private data, untrusted content and an outbound channel are not combined freely | Behaviour observed in tests | A model can still be misled; approvals and read-only defaults limit the damage |
| **Dependency security** | New dependencies need to be named in the approved plan (Claude stopped and asked in a live run); installs ask; Dependabot, `pnpm audit`, gitleaks secret scan, dependency review and CodeQL in CI; GitHub Actions pinned to commit SHAs | The kit's CI is taken from a pipeline that ran green in a pilot repository; CodeQL and dependency review are opt-in until the repository settings allow them | |
| **Git hooks** | The kit ships no local git hooks: CI runs format, lint, typecheck, tests, build, audit and the secret scan on every PR. If a project adds its own hooks, Claude cannot skip them: `--no-verify` and `HUSKY=0` are blocked by hook | Hook blocks tested | Problems surface at the PR, not at commit time |
| **Auditability** | Every ticket transition (who, when, from, to) in `artifacts/<KEY>/audit.log`; plan, reviews and PR text kept per ticket; git history with Conventional Commits and ticket keys; Jira and GitHub histories | Yes | `artifacts/` is local to the developer's machine, not a central log |
| **Human approval for sensitive operations** | Plan approval, quick mode, commits, push, PR, Jira writes, merge, release: see §3 | Yes: a live run (2026-12-22) showed Claude approving plans itself by chaining `approve-plan` after other commands in auto mode; since then a hook blocks Claude running it in any form (chained, `node -e`, a variable, a written script), and only the developer's typed `approve` message records an approval. Payload-tested | A developer can approve carelessly; review and CI are the backstop. Obfuscated text (a command assembled from pieces) can still slip past a text pattern; review of `audit.log` shows every approval |
| **Accidental destructive commands** | Deny rules plus the `block-destructive` hook, including variants such as `/bin/rm`, `rm -Rf`, `rm --recursive --force`, `git -C <dir> push --force`, `push origin +main`, flags after the arguments (`reset HEAD~1 --hard`), `commit -n`, quoted branch names, PowerShell `Remove-Item -Recurse -Force` and `cmd /c rd /s /q`; each part of a chained command is checked on its own | Yes (payload tests for each spelling) | Pattern-based; novel destructive commands outside the patterns would reach the normal permission prompt |
| **Unauthorised code changes** | The stage gate blocks edits under `repos/<project>/` without an approved plan or granted quick mode, and a ticket can only change its own project; Claude cannot edit its own settings, hooks, framework config, tests or ticket state outside a maintainer session; lockfiles and `.git/` protected; CI (`framework-checks.yml`) runs the hook tests and fails when a guard is removed or narrowed | Yes (gate and wiring cases in `test-hooks.mjs` and `check-framework.mjs`, plus live runs) | The gate also checks shell commands that change files in a project (`sed -i`, `prettier --write`, `> file`, installs); read-only commands, tests, lint, typecheck, build and frozen installs pass. Shell commands are judged by their text, so an obfuscated command can still slip past; review and CI are the backstop |

## 3. What always needs a human
| Decision | Who |
|---|---|
| Approve the plan | Developer (both risk levels) |
| Grant quick mode | Developer |
| Commit, push, open the PR | Developer (permission prompt) |
| Post or change anything in Jira | Developer, after seeing the exact text |
| Approve the PR | One human reviewer, CODEOWNERS |
| Merge, tag, release, deploy, anything in production | A human, outside Claude Code |
| Update the workspace to a new framework version (`upgrade.mjs`) | The developer, in their own terminal; Claude only previews (`--check`) |

## 4. Working rules for developers
1. Never paste secrets, tokens, customer data or production data into a session, a ticket or a file Claude can read.
2. Read every diff before approving a commit; you own the PR.
3. When a hook or permission blocks Claude, treat it as a decision for you, not a problem to route around. Do not ask Claude to find another way.
4. Do not disable hooks, edit `.claude/settings.json` to loosen rules, or run with permission-skipping flags. `/eng-doctor` warns when shared configuration differs from git. Changes to `.claude/` go through a pull request reviewed by the tech lead.
5. Use a fine-grained, read-only GitHub token for MCP, limited to the project repositories you work on; rotate it if it may have leaked.
6. Always open Claude Code in the AIIDF folder, not in a project folder; outside the workspace none of the guardrails run.
7. Add an MCP server or plugin only after the review in `docs/integrations.md` §4 and §5.
8. If Claude shows or uses something it should not have had (a secret, production data), stop the session and follow §5.

## 5. If something goes wrong
- **A secret was exposed** (in chat, a commit, a log): rotate it first, then remove it from history if committed, then tell the tech lead. Assume it is compromised.
- **A destructive command ran:** stop, do not retry, check `git reflog` and backups, tell the tech lead.
- **Claude followed instructions from a ticket, page or log:** stop the session, note the source, review what it did since (`git status`, `git diff`, `artifacts/<KEY>/audit.log`), report it so the rule or skill can be tightened.
- **A guardrail failed or was bypassed:** record the exact command or path and add a payload test and a fix to the hook in a pull request.

## 6. Known gaps (accepted for now)
**Verified live (22 to 29 December 2026):** the approval hook (UserPromptSubmit) in the Claude Code CLI, in the SMD-1 epic runs. **Not yet verified live:** the approval hook in the VS Code extension and the Desktop app; it is payload-tested there. Approval rests on Claude being unable to send a user message: a developer who pastes text that starts with "approve" approves.

The framework applies only when Claude Code is launched from the AIIDF folder: a project opened on its own has none of these controls except its CI and branch protection. Hooks run in CI on Linux and Windows (`framework-checks.yml`) but are untested in live sessions on macOS/Linux; the Jira and GitHub MCP logins are not verified end to end; `artifacts/` audit logs are local; there is no central telemetry, and managed settings are prepared (§7) but not deployed; sandboxing is not available on native Windows, so the hooks and deny rules are the controls there.

## 7. Optional: managed settings (rules nobody can weaken)
The shared `.claude/settings.json` can be changed by anyone with write access, and a developer's local settings can add allow rules. When you want the hard rules to hold on every machine regardless, IT deploys `docs/examples/managed-settings.json` as the managed settings file (Windows `C:\Program Files\ClaudeCode\managed-settings.json`, macOS `/Library/Application Support/ClaudeCode/managed-settings.json`, Linux `/etc/claude-code/managed-settings.json`). It holds the deny list and turns off the permission-bypass mode; managed settings take precedence over every other level. Regenerate it from `.claude/settings.json` when the deny list changes. The hooks stay in the workspace: they need its scripts.
