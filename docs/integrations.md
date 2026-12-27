# Plugin and MCP guide

Integration architecture for Claude Code at our company: what is built in, what needs an MCP server, what needs a plugin, and what belongs in CI instead. Sources are official docs and vendor repositories read on 2026-12-21 (list at the end). **UNVERIFIED** = from vendor docs, not yet tested against a live login or install.

## 1. Decision table: native, MCP, plugin or CI?

| Capability | How we get it | Notes |
|---|---|---|
| Git and GitHub from the terminal | **Native**: `git` and the `gh` CLI through Bash | Permissions in `settings.json`; destructive forms blocked by hooks. |
| Reading GitHub issues/PRs/code search | **MCP**: GitHub (read-only) | Enabled in `.mcp.json`. |
| Jira stories, comments, transitions | **MCP**: Atlassian remote server | Enabled; writes ask, delete/manage denied. |
| Local code review of a diff, security review of a diff | **Native**: bundled `/code-review`, `/security-review`; ours: `team-code-review` skill | `/security-review` needs an `origin` remote. |
| Automated PR review in GitHub | **Native**: Claude Code GitHub Actions / Code Review (Team and Enterprise plans) | Needs the Claude GitHub App and a secret; set up by an owner. |
| Subagents, skills, hooks, memory, permissions, headless mode | **Native** | Our whole framework. |
| Telemetry and usage monitoring | **Native**: OpenTelemetry export | Configure in managed settings (§8). |
| Local database inspection | **MCP, optional**: Supabase (local CLI or dev project) or Postgres MCP | Not enabled by default (§3). |
| Browser/E2E exploration | **MCP, optional**: Playwright MCP; the E2E suite itself is Playwright Test in CI | |
| Library documentation lookup | **MCP, optional**: Context7 | Public libraries only. |
| Error monitoring | **MCP, optional**: Sentry | Project-scoped, inspect-only. |
| Internal engineering knowledge | **Files, no MCP**: `docs/` in the repo, read on demand | Add an MCP only if it outgrows files. |
| SAST, secret scan, dependency scan, quality gates | **CI tools** (§7), not AI | Deterministic checks stay mandatory. |
| Sharing our commands/agents/skills/hooks across repos | **Plugin** (later) | Cannot carry CLAUDE.md, rules or settings (§5). |

## 2. Enabled now: `.mcp.json`
```json
{ "mcpServers": {
  "github":    { "type": "http", "url": "https://api.githubcopilot.com/mcp/",
                 "headers": { "Authorization": "Bearer ${GITHUB_MCP_TOKEN}", "X-MCP-Readonly": "true" } },
  "atlassian": { "type": "http", "url": "https://mcp.atlassian.com/v2/mcp?tools=all" } } }
```
- **GitHub:** the remote server's read-only header removes write tools. Token: a fine-grained personal access token, **read-only**, limited to the repositories needed, one token per purpose, rotated, never committed (an environment variable). Do not use a classic token with broad `repo` scope. A write-capable token is not needed for this framework (PRs are opened by the developer through `gh` after approval).
- **Atlassian:** OAuth 2.1 (log in with `/mcp`), actions run with the user's own Jira permissions. `?tools=all` asks for a flat tool list so per-tool permission rules work; the default server mode is a discover/execute pattern, and our settings cover both (`discover`/`executeRead` allowed, `executeWrite` asks, `executeDestructive` denied). v1 URLs move to v2 automatically on 2027-03-01. **UNVERIFIED:** the login and which tool-name style your site returns.
- **Approval:** project servers are not trusted automatically (`enableAllProjectMcpServers` is false); each developer approves them. Headless and CI runs skip that prompt, so nothing write-capable or production-facing may ever be put in `.mcp.json`.

### Permission policy for MCP tools (in `settings.json`)
| Rule | Entries |
|---|---|
| **Allow** (read-style names) | `mcp__atlassian__get*`, `list*`, `search*`, `discover`, `executeRead`, and `get*`, `list*`, `search*`, `lookup*` for `mcp__atlassian-mcp-v2__` and `mcp__claude_ai_Atlassian__`; `mcp__github__get_*`, `list_*`, `search_*`, `issue_read` |
| **Ask** (every write) | comment (`addCommentToJiraIssue`, `addOrEditJiraIssueComment`), `transitionJiraIssue`, `executeWrite`, on all three server names; Confluence writes |
| **Deny** | on all three server names: `createJiraIssue`, `editJiraIssue`, `createJiraIssueLink`, `createIssueLink`, worklogs, `executeDestructive`; and `delete*`, `createJiraProject`, `updateJiraProject`, `updateJiraScreen`, `mcp__github__actions_run_trigger` |
Globs work only after the literal `mcp__<server>__` prefix; rules with parentheses on `mcp__` entries are ignored. Deny is checked first, then ask, then allow. Jira writes go through the `jira-update` skill: drafted text, developer approval in chat, then a permission prompt (two gates). The `jira-guard.mjs` hook backs this for any server whose name contains "atlassian" (the test runs used `atlassian-mcp-v2` and the claude.ai connector, which the `mcp__atlassian__` rules alone did not match): reads pass, a comment or status change needs `jira-draft.md`, everything else is blocked, including inside `executeWrite`.

## 3. MCP server evaluation

| Server | Use for us | Safety controls | Verdict |
|---|---|---|---|
| **GitHub** (github/github-mcp-server, maintained by GitHub) | Read issues, PRs, code, Actions logs | `X-MCP-Readonly` header or `/readonly` URL path; toolsets (`X-MCP-Toolsets`), `X-MCP-Exclude-Tools`; lockdown header is best-effort, not a boundary | **Enabled**, read-only |
| **Atlassian Rovo** (Atlassian) | Jira stories, comments, transitions | OAuth; scopes filter tools; admin allowlist of domains, API-token toggle, read/write/search permissions; delete/manage tools off by default; IP allowlist applies | **Enabled** |
| **Supabase** (supabase-community/supabase-mcp) | Inspect schema, run read queries, docs | `read_only=true` (read-only Postgres user), `project_ref` scopes to one project, feature groups, local CLI endpoint `http://localhost:54321/mcp` (limited tools); Supabase warns prompt-injection protection is not foolproof | **Optional**: local CLI stack or a dev/branch project only, `read_only`, `project_ref`; never production, never `service_role` |
| **Postgres MCP Pro** (crystaldba, community) | Query plans, index and health analysis | `--access-mode=restricted` (read-only transactions); stdio transport only; HTTP transports have no authentication | **Optional**: local DB, SELECT-only role. The DB role is the control, not the flag. |
| **Playwright MCP** (Microsoft) | Drive a browser to explore or debug a UI | `--isolated`, `--headless`, `--allowed-origins`; the README says it is **not a security boundary**; `browser_run_code_unsafe` is code execution | **Optional**: localhost only, isolated profile, no real credentials, pin the version |
| **Context7** (Upstash) | Current docs for public libraries | Closed-source backend; data sent/stored not documented; indexed docs are community content | **Optional**: public library lookups only; never paste proprietary code or secrets |
| **Sentry** (getsentry) | Read errors, traces, logs | Project-scoped URL, access groups (`?access=inspect`); no explicit read-only flag documented | **Optional**: project-scoped, inspect-only; scrub PII in Sentry first |

**Optional entries (not enabled; copy into `.mcp.json` or `settings.local.json` only after review).** From vendor documentation, **UNVERIFIED** here:
```json
"supabase":   { "type": "http", "url": "https://mcp.supabase.com/mcp?read_only=true&project_ref=<DEV-PROJECT-REF>" },
"playwright": { "command": "npx", "args": ["@playwright/mcp@<pinned-version>", "--isolated", "--headless", "--allowed-origins", "http://localhost:3000"] },
"context7":   { "type": "http", "url": "https://mcp.context7.com/mcp" },
"sentry":     { "type": "http", "url": "https://mcp.sentry.dev/mcp/<org>/<project>?access=inspect" },
"postgres":   { "command": "docker", "args": ["run","-i","--rm","-e","DATABASE_URI","crystaldba/postgres-mcp","--access-mode=restricted"] }
```
For the Postgres entry set `DATABASE_URI` in your shell to a local database with a SELECT-only role.

## 4. Boundaries: no production credentials for AI agents
1. **Nothing production-facing is configured for agents.** No production database URLs, service-role keys, deploy tokens or admin tokens in `.mcp.json`, settings, `CLAUDE.md`, skills or any file the agent reads. Hooks and deny rules block `.env*`, `supabase link/db push/pull`, `psql`, `gh pr merge/release`.
2. **Least privilege, per purpose.** Read-only by default; one token per integration; scoped to the one repo/site/project; short-lived or rotatable. Writes ask, destructive tools are denied.
3. **Local or dev data only.** The database an agent can touch is the local Supabase stack or a disposable dev branch with dummy data.
4. **The "lethal trifecta" rule.** Do not combine in one session: access to private data, exposure to untrusted content (tickets, issues, logs, web pages) and a way to send data out (write tools, network). Our defaults keep at most two of the three.
5. **Untrusted content is data.** Ticket text, issue and PR comments, error events and docs can carry injected instructions; skills say so, and every write needs approval.
6. **Pin what you run.** Pin `npx` packages and Docker images to versions or digests and GitHub Actions to full commit SHAs.
7. **Review before enabling anything new:** source and maintainer, what the tools can do, what token it needs, what data leaves the machine. Record the decision in this guide.
8. **Audit:** the ticket `audit.log`, Jira/GitHub history, and OpenTelemetry (§8).

Why: real incidents show the risk is practical. A support ticket steered a Supabase MCP agent using a `service_role` key to write tokens into a user-visible table (July 2025); a malicious public GitHub issue steered an agent into leaking private-repo data (Invariant Labs, May 2025); hidden instructions in MCP tool descriptions ("tool poisoning") are an OWASP MCP Top 10 item; MCP Inspector (CVE-2025-49596) and `mcp-remote` (CVE-2025-6514) had remote-code-execution flaws, since fixed; and in March 2026 most tags of the `aquasecurity/trivy-action` GitHub Action were hijacked to steal CI secrets, which SHA-pinning prevented.

## 5. Plugins
**What a plugin is.** A folder (usually a git repo) with an optional `.claude-plugin/plugin.json` (only `name` is required) and components at its root: `skills/`, `commands/`, `agents/`, `hooks/hooks.json`, `.mcp.json`, `.lsp.json`, output styles, `bin/` executables. Everything is namespaced: `/<plugin>:<skill>`, `<plugin>:<agent>`. A `CLAUDE.md` at plugin root is **not** loaded, and there is no settings or rules component.

**Consequence for AIIDF.** Skills, agents, commands, hooks and MCP definitions can be packaged. `CLAUDE.md`, `.claude/rules/` and `settings.json` (permissions, deny lists, the hook wiring in the project) cannot. So today every project is developed inside this workspace, where the framework exists once; a plugin becomes useful if projects must be worked on outside the workspace and still need the same commands, agents and skills. Packaging will rename `/eng-start` to `/aiidf:eng-start`, and the stage guard must find state through `${CLAUDE_PROJECT_DIR}`, not the plugin path.

**Distribution when we get there.**
- Host a private marketplace repo with `.claude-plugin/marketplace.json` (`name`, `owner`, `plugins[]` with `name` and `source`). Developers: `/plugin marketplace add <org>/<repo>` then `/plugin install <plugin>@<marketplace>` (scopes: user, project, local).
- A project can pre-register it in committed `.claude/settings.json`: `extraKnownMarketplaces` and `enabledPlugins`. This applies only after the folder is trusted, and it does not install: each developer still runs the install once.
- Pin by setting `version`; third-party marketplaces do not auto-update by default. Validate with `claude plugin validate <path>`.

**Governance.** A plugin runs with the developer's privileges: hooks, MCP servers, LSP servers and `bin/` run outside any sandbox; skills, commands and agents become instructions in context; auto-update can change files you already reviewed. Policy: install only from allow-listed marketplaces; before installing read `hooks/hooks.json`, `.mcp.json`, `bin/` and the "Will install" list; pin versions; prefer our own marketplace. Enforce in managed settings (§8): `strictKnownMarketplaces` (allowlist; `[]` blocks all), `blockedMarketplaces`, `enabledPlugins` (`false` blocks at every scope), `disableSideloadFlags`, `allowManagedHooksOnly`.

**Third-party plugins evaluated by area.** We adopt none today; the built-ins cover the need. Anthropic's optional `security-guidance` plugin and similar community plugins are candidates only after the review above. Prefer native commands (`/code-review`, `/security-review`) and CI tools over plugins for the same job.

## 6. IDE integrations
| Surface | What it gives | Our notes |
|---|---|---|
| **Terminal CLI** | Everything; our reference environment and the one all tests ran on | Standard for framework work and headless/CI. |
| **VS Code extension** | Chat beside the editor, selection context, diff review, checkpoints, plan review, permission modes; `/plugins`; shares login, `settings.json`, `CLAUDE.md`, MCP and hooks with the CLI | Same project config applies. Keep Manual mode for edits in `repos/`; hooks and deny rules apply as in the CLI. |
| **JetBrains plugin** | Runs the `claude` CLI in the IDE terminal; IDE diff, selection and diagnostics (`ide` MCP server); needs the CLI installed | Docs warn that auto-accept modes in an IDE can alter IDE config files that run automatically: use Manual mode. Turn off "accept connections from all network interfaces" on Windows. |
| **Claude Desktop (Code tab)** | Local/Cloud/SSH/WSL sessions, diff review with comments, PR monitoring (needs `gh`), worktrees; shares settings, `CLAUDE.md`, MCP, skills and plugins | Cloud sessions do not get user/local-scope plugins; project config still applies in local sessions. |
Recommendation: one project config for all surfaces (it is shared); developers choose the surface; automation and demos use the CLI.

## 7. Quality, security, testing and documentation tooling (CI, deterministic)
AI review is never authoritative; these run in GitHub Actions and gate the merge.
| Area | Tool | Role | Action / how |
|---|---|---|---|
| SAST | **CodeQL** | Semantic vulnerability queries (`javascript-typescript`) | `github/codeql-action/init` + `analyze` (v4) |
| SAST | **Semgrep** | Pattern rules | `semgrep scan --config auto` (CE) or `semgrep ci` |
| Secrets | **GitHub secret scanning + push protection**; **Gitleaks** | Block/find committed secrets | Repo settings; `gitleaks/gitleaks-action` (a licence key may be needed for org repos) |
| Dependencies | **Dependabot**, `npm audit`, **OSV-Scanner** (`google/osv-scanner-action`), Trivy | Known-vulnerable packages and images | PR scan fails on new vulnerabilities. **Pin every third-party action to a full commit SHA** (see the Trivy action compromise, §4). |
| Code quality | ESLint, Prettier, `tsc`, SonarQube/SonarCloud (optional, not evaluated) | Lint, format, types, quality gates | Required checks in branch protection |
| Unit | Vitest or Jest, supertest (in-memory app, faked dependencies) | One test per acceptance criterion | Role confirmed from general knowledge, not re-verified |
| Integration | Vitest on one Supabase-local setup per project | Only AC that need the real database | Local only, not in CI (2.4.0) |
| E2E | Manual checks by the team | AC that need a browser journey | Not automated (2.4.0) |
| Docs | TypeDoc, OpenAPI + Redocly CLI, Mermaid | API docs from TSDoc, spec lint/preview, diagrams in Markdown | Role from general knowledge |

## 8. Organisation controls and auditing
_Not needed at our size (5 to 8 people); listed for when the team grows or a client requires it._
- **Managed settings** (cannot be overridden): Windows `C:\Program Files\ClaudeCode\managed-settings.json`, macOS `/Library/Application Support/ClaudeCode/`, Linux/WSL `/etc/claude-code/`; also server-managed settings and MDM. Relevant keys from the docs: `allowedMcpServers` / `deniedMcpServers` (entries `{"serverUrl": "https://..."}`, `{"serverCommand": [...]}` or `{"serverName": "..."}`; deny wins; `serverName` is only a label), `allowManagedMcpServersOnly`, `managedMcpServers`, the plugin keys in §5, `allowManagedPermissionRulesOnly`. A `managed-mcp.json` next to them takes exclusive control of MCP servers; an empty `mcpServers` disables MCP. Exact entry shapes: **UNVERIFIED** until trialled in a test machine.
- **Telemetry:** `CLAUDE_CODE_ENABLE_TELEMETRY=1` with OTLP exporters (`OTEL_METRICS_EXPORTER`, `OTEL_LOGS_EXPORTER`, `OTEL_EXPORTER_OTLP_ENDPOINT`) gives sessions, tokens, cost, tool decisions and plugin events. Prompt, tool-detail and response logging flags are off by default; enable only deliberately. Set it in managed settings: a repo `.claude/settings.json` cannot enable it.
- **Config changes:** the `ConfigChange` hook can log edits to settings. **Sandboxing** (`/sandbox`) exists for Bash on macOS, Linux and WSL2 but not native Windows, and is not a boundary against hooks or local MCP servers; on native Windows our hooks and deny rules are the controls.
- **Context cost of MCP:** tool search loads MCP tools on demand by default, so unused servers cost little; `alwaysLoad: true` forces upfront loading; `MAX_MCP_OUTPUT_TOKENS` caps output.

## 9. Open items (UNVERIFIED)
Atlassian and GitHub logins and the real tool-name style; the `?tools=all` parameter; optional-server snippets; managed-settings entry shapes; first plugin packaging trial; whether Anthropic's Code Review for GitHub is licensed for us.

## Sources
Claude Code docs (code.claude.com/docs/en): plugins-reference, plugins/install, plugins/org, plugins/security, plugins/marketplace-reference, mcp, managed-mcp, permissions, vs-code, jetbrains, desktop, github-actions, code-review, security, sandboxing, monitoring-usage. Vendors: github.com/github/github-mcp-server; support.atlassian.com/atlassian-rovo-mcp-server (supported-tools, admin controls); github.com/supabase-community/supabase-mcp and supabase.com/blog/defense-in-depth-mcp; github.com/crystaldba/postgres-mcp; github.com/microsoft/playwright-mcp; github.com/upstash/context7; github.com/getsentry/sentry-mcp. Incidents: simonwillison.net/2025/Jul/6/supabase-mcp-lethal-trifecta; invariantlabs.ai/blog/mcp-github-vulnerability; owasp.org MCP Top 10 (MCP03 Tool Poisoning); NVD CVE-2025-49596 and CVE-2025-6514; aquasec.com trivy supply-chain attack write-up.
