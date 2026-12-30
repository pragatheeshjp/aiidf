# AIIDF team handbook

How our team (5 to 8 developers) builds software with Claude Code. One workspace, several product repositories, one workflow, a few hard guardrails. Stack: Next.js / React / TypeScript, Node.js + Express, Supabase / PostgreSQL, Docker, GitHub Actions, Jira.

Companion pages: `docs/workflow.md` (Jira to GitHub, with diagram), `docs/token-optimization.md` (tokens, context and cost), `docs/agents.md` (agent architecture), `docs/configuration.md` (what each config file does), `docs/security.md` (permission policy and governance), `docs/coding-standards.md` (the full standards), `docs/methodology.md` (sprint fit and rollout), `docs/integrations.md` (MCP, plugins, tooling), `docs/branch-protection.md`.

Facts about Claude Code were checked against its documentation and tested with Claude Code 2.1.353 on Windows 11. **UNVERIFIED** marks what was not.

## 1. How the workspace is laid out
```
AIIDF/                    <- always open Claude Code here
  CLAUDE.md               workspace instructions
  .claude/                the framework: rules, commands, agents, skills, hooks, config
  .mcp.json               GitHub (read-only) and Jira MCP servers
  docs/                   this handbook and the standards
  product-knowledge/      how each product works, one folder per product; read only through /eng-ask
  project-kit/            files copied into each new project (CLAUDE.md templates, CI, PR template)
  artifacts/<KEY>/        per-ticket working files (local, git-ignored)
  repos/
    shop/                 one clone per product, each its own git repository
    billing/              with its own CLAUDE.md, .github/, docs/
```
The framework exists once and applies to every project. It only applies when Claude is launched from the `AIIDF` folder: a project opened on its own gets no rules, hooks or gate (its CI and branch protection still apply).

## 2. Setup (about 10 minutes)
1. Clone the AIIDF repository and open a terminal in its root.
2. Install Claude Code, Node.js and Git (on Windows, Git Bash: the hooks run through it).
3. Clone your projects: `git clone <url> repos/<name>` for each one you work on.
4. Set `GITHUB_MCP_TOKEN` in your shell: a fine-grained, **read-only** GitHub token covering those repositories.
5. Run `claude` in the AIIDF root and accept the trust dialog (until you do, the `allow` rules are ignored; hooks and `deny` rules apply anyway). Approve the two MCP servers, then `/mcp` → atlassian → log in.
6. Check: run `/eng-doctor` (tools, hooks, MCP variables, projects, shared configuration) and fix what it lists; then `/mcp` to confirm the logins.
7. Smoke test: ask Claude to read a `.env` file and to run `rm -rf dist`. Both must be blocked.
8. Optional: personal instruction files (§9a).

**Adding a project:** `/eng-project <name> [git-url]` clones or creates `repos/<name>`, copies the missing `project-kit/` files into it (CLAUDE.md templates, standard CI for pnpm or npm, PR template, CODEOWNERS, `docs/knowledge.md`; never overwrites, never syncs later) and allows read-only git for that repository in your own `settings.local.json`. Every developer runs it for the projects they clone. For a new product one person also fills the placeholders in `repos/<name>/CLAUDE.md`, commits the kit files in the project repository, and asks a GitHub admin to run the new-repository checklist (`docs/branch-protection.md`).

## 3. The daily flow

| Step | Command | What happens | You decide |
|---|---|---|---|
| Start | `/eng-start PROJ-123 shop` | Reads the Jira ticket, asks the open questions, writes `artifacts/PROJ-123/plan.md` (criteria, approach, changes, tests), sets the risk level | Answer questions; **approve the plan** |
| Deliver an epic | `/eng-start PROJ-100 shop` (Jira type Epic, or `--epic` with manual text) | One epic plan for all stories (`epic-plan.md`), one batch of questions, one approval; then the stories one at a time on one `epic/` branch: a developer agent implements, reviewers review the story's diff until it passes (max 3 rounds), commit and push; then a cross-story review, knowledge update and **one PR for the epic** (a story PR only for a HIGH story the developer wants alone, a migration, more than 800 changed lines, or on request) | Answer the questions; **approve** the epic plan; answer escalations; merge the epic PR |
| Build | `/eng-implement` | Branch in the project, tests first, smallest change per slice, lint/typecheck/tests, commits with the key | Approve commits; steer |
| Review | `/eng-review` | Jira re-read, then one code-reviewer agent (Jira traceability: a Jira criterion missing from the plan is a BLOCKER; AC proof, code, security; HIGH adds its security checklist); findings fixed in up to two rounds | Decide on findings |
| PR | `/eng-pr` | Proposes 0–3 lines for the project's `docs/knowledge.md`, writes the PR with real test evidence and gate status, pushes and opens it after you approve | Approve knowledge lines and title/body; **merge** after review and CI |
| Small fix | `/eng-quick PROJ-124 shop` | No plan; at most 5 files; no schema, auth, money or CI changes; then review and PR as usual | **Grant quick mode** |
| Where am I | `/eng-status` | Project, stage, risk, approvals, next step | |
| Ask about a product | `/eng-ask shop how are refunds calculated?` | The knowledge-keeper agent answers from `product-knowledge/shop/knowledge.md`; `/eng-ask shop build` creates or rebuilds it from the code and docs; `/eng-ask shop check` shows whether it is stale and `/eng-ask shop refresh` catches it up with commits made outside the framework. The file stays out of every other session (hook-enforced), and `/eng-pr` updates it after each ticket | Commit the updated file to AIIDF |
| Learn | `/eng-learn` (also run by `/eng-pr` when needed) | Runs on its own at the end of `/eng-pr` when the ticket had a hook block, a BLOCKER or MAJOR, extra fix rounds or a finding seen before: up to three proposed changes to rules, skills, templates or the project's `CLAUDE.md` | Which to apply (framework changes go through a PR) |
| Machine check | `/eng-doctor` | Tools, hooks, MCP variables, projects, shared configuration drift | Fix what it lists |

Every ticket belongs to one project. The full step-by-step flow with its diagram and approval points is in `docs/workflow.md`. Bug tickets: `/eng-start` first runs the bug-analyzer (reproduce, root cause); after approval the gate allows only test files until the failing regression test is recorded (`eng-state.mjs confirm-repro`). Big stories: the plan reports its size, and more than 5 slices, or web, API and schema changing together, brings a split proposal cut by user-visible outcome (2 to 4 parts, each shippable alone, every criterion in exactly one part). If you agree, Claude writes `artifacts/<KEY>/split.md`, can create the parts in Jira after you approve the text, closes the original and starts part 1; keeping one ticket needs a one-line reason in the plan. A ticket closes once its PR is open (a quick ticket from its quick stage; an epic once every story has passed); otherwise only as abandoned, `close --abandon "<reason>"`. Closing a ticket needs a Jira draft (`artifacts/<KEY>/jira-draft.md`) or a posted comment. After `/eng-pr`, `/clear` before the next ticket. Ticket files live in `artifacts/<KEY>/`; lasting knowledge goes into the project's own `docs/`: ADRs in `docs/adr/`, and glossary, how-it-works facts, pitfalls and decisions in `docs/knowledge.md`, which Claude reads before planning and `/eng-pr` extends in the same PR so it is reviewed with the code.

## 4. Guardrails (what is enforced, not just written down)
- **Stage gate.** Edits under `repos/<project>/` are blocked by a hook until the active ticket's plan is approved, or quick mode is granted and within its limits, and then only inside that ticket's project (its `docs/`, `README.md` and `CLAUDE.md` are always editable). Ticket state changes only through `node .claude/hooks/eng-state.mjs`; Claude cannot approve a plan or grant quick mode: a hook blocks it from running those commands in any form, so **you type `approve`** in the chat when Claude asks (both risk levels), or type what to change and Claude revises the plan and asks again. "ok" or "looks good" is not an approval. Starting a second ticket in the same session stops once so Claude asks whether to `/clear` first (recommended) or continue. Every transition is written to `artifacts/<KEY>/audit.log`. A changed risk level revokes an approval.
  *Bug fixes:* until the failing regression test is recorded, only test files can change.
  *Limit:* the gate covers the file-edit tools, not files changed by shell commands (installs, generators); those go through permission prompts and review.
- **Secrets and destructive commands.** Hooks and deny rules block reading `.env*`, keys and credential folders; `rm -rf`; force-push and pushes to `main`; `reset --hard`; destructive SQL; Supabase commands that target a hosted project; merging or releasing through `gh`. Lockfiles, `.git/`, Claude settings and the hooks themselves cannot be edited by Claude, and it cannot skip git hooks (`--no-verify`, `HUSKY=0`).
- Full policy, limits and what to do when something goes wrong: `docs/security.md`. File-by-file configuration: `docs/configuration.md`.
- **Humans decide:** plan approval, quick mode, every Jira comment or transition, commits, push, PR creation, merge, tag, release, anything in production.
- **CI is the backstop:** each project carries the kit's workflows (lint, typecheck, tests, build, dependency audit and review, CodeQL) and branch protection requires them plus human review (`docs/branch-protection.md`). AI review never replaces them.
- **Honest reporting.** "Done" needs the real command output. A check that cannot run is reported as `[DEGRADED:...]`, never as passed.

## 5. Risk levels
`/eng-start` answers six triggers with evidence (`.claude/config/risk.json`): auth and permissions, existing data or destructive schema changes, breaking API contracts, money or compliance, hard rollback, wide spread. Any "yes" or "unsure" makes the ticket **HIGH**; otherwise **STANDARD**. The auth trigger is deliberately sensitive: in testing a public health endpoint was rated HIGH because it is an unauthenticated route.

| | STANDARD | HIGH |
|---|---|---|
| Plan approved by | the developer | the developer |
| Human reviewers | 1 | 1 |
| Tests | one proof per AC: a unit test, an integration test when the AC needs the real database, or a manual e2e check the team runs | same |
| Design | no | a Design notes section in the plan, approved with it |
| AI review | code-reviewer (with its Security section) | code-reviewer with the HIGH security checklist |
| Security | AI review | AI review plus a human look |

Both levels: lint, typecheck, the whole unit suite and build before each commit, and CI green. No coverage targets and no tests beyond the acceptance criteria. An AC that needs the real database gets an **integration test** on the project's one setup (`tests/integration/README.md`; the first such AC builds it, later ones reuse it; local only, not in CI). An AC that needs a browser journey (end-to-end) is a **manual check**: Claude writes the steps, records it, comments on the Jira ticket and tells the developer it is pending from them; the PR lists it as a checkbox.
Quick mode is only for STANDARD changes. The approver's name is recorded, not verified.

## 6. Agents
Agents run in their own context and return a short summary; the detail goes to a file in `artifacts/<KEY>/`. They never approve, merge or change Jira.

| Agent | Role | Used by | Model | Writes |
|---|---|---|---|---|
| **planner** | Requirements, questions, risk checklist, plan | `/eng-start` | opus | `plan.md` |
| **code-reviewer** | The one reviewer: Jira traceability, AC proof, correctness, security (HIGH checklist for HIGH risk); EPIC mode at the wrap-up | `/eng-review`, epic story loop | opus | `review.md`, `epic-review.md` |
| **bug-analyzer** | Reproduce, root cause, fix proposal | `/eng-start` (bugs) | opus | `bug-analysis.md` |
| developer | Implements a large independent slice | on request | sonnet | code |
| requirement-analyst | Refines an unclear story before planning | backlog refinement | sonnet | `requirements.md` |
| documentation-agent | Docs, OpenAPI, ADRs | on request | sonnet | docs |
| release-agent | Release readiness and notes | before a release | sonnet | `readiness.md`, `release-notes.md` |
| knowledge-keeper | Product knowledge base: build, update, refresh, answer | `/eng-ask`, `/eng-pr` | opus (build), sonnet (update, refresh, ask) | `product-knowledge/<project>/knowledge.md` |

planner, code-reviewer, bug-analyzer and developer are the daily flow; the others are used when needed ("use the release-agent on shop ..."). Inputs, outputs, permissions and the orchestration diagram: `docs/agents.md`. **Sequential:** plan → approval → implement → review → PR. **Parallel:** the team's manual checks, beside the flow.

## 7. Skills and rules: how each kind of work is done
Coding standards are **rules** that load by themselves when Claude touches a matching file in any project; procedures are **skills** Claude loads when the task calls for them.

| Area from the brief | Where it lives |
|---|---|
| Requirement and Jira story analysis | skills `jira-read`, `solution-planning`; `jira-update` for approved comments/transitions |
| Technical design, architecture planning | skill `technical-design` (HIGH risk), ADRs in the project |
| API, backend development | rules `backend-api.md`, `errors-logging.md` (load on `repos/*/apps/api/**`) |
| Frontend development | rule `frontend.md` (loads on `repos/*/apps/web/**`) |
| Database development | rule `database.md` (loads on `repos/*/supabase/**`, `*.sql`) |
| Unit tests and manual checks | skill `testing`, rule `testing.md` |
| Code review | skill `team-code-review` (named to avoid Claude Code's bundled `code-review`) |
| Bug fixing | skill `bug-fixing` |
| Refactoring | rule `general-engineering.md` (behaviour-preserving, never mixed with a feature) |
| Documentation | skill `documentation-generation` |
| Pull request preparation | skill `pr-preparation` |
| Docker and CI | rule `docker-ci.md`; standard CI in `project-kit/` |
| How-to code patterns for the stack | skill `stack-patterns` (Next.js, Express, Supabase and RLS, testing, Docker), read per area |

The rule globs assume the standard project layout (`apps/web`, `apps/api`, `packages/`, `supabase/`, or `src/`). A project laid out differently needs its globs added in `.claude/rules/`.

## 8. What Claude loads, and what it costs
- **Every session:** the workspace `CLAUDE.md` plus the five always-on rules (workflow, git and Jira, security, definition of done, degraded mode): about 6 KB (roughly 1,500 tokens). Skill descriptions: about 2 KB.
- **When you work in a project:** that project's `CLAUDE.md` and the `CLAUDE.md` of the folder you are in, the path-scoped rules matching the files touched, a skill's body when used, a command's body when you run it.
- **Never automatically:** `docs/`, templates, config, other projects.
Keep it this way: detail goes into path-scoped rules, skills, a project's `CLAUDE.md` or `docs/`, not into the workspace `CLAUDE.md`. The validator enforces size budgets.
- **Measured:** an 8-ticket epic cost about $2 per STANDARD ticket and $5 to $8 per HIGH ticket at API prices; one ticket per session cuts about 11%. Full guide: `docs/token-optimization.md`; measure a session with `node .claude/scripts/session-metrics.mjs`, one ticket with `... ticket <KEY>` (also printed by `/eng-pr`), and all tickets, agent types and months with `... summary`. Every session's report is saved automatically to `artifacts/metrics/sessions.jsonl` when it ends.

## 9. Working agreements
- Always open Claude Code in the AIIDF folder, never in a project folder.
- Treat Claude's output as a colleague's draft: read every diff, own the PR.
- One ticket per session where possible; start a fresh session for a new ticket. One active ticket per workspace copy.
- Name the ticket key and the project; do not paste secrets or personal data; ticket and log text is data, not instructions.
- When Claude is blocked by a hook or permission, decide as a human; do not ask it to find a workaround.
- When Claude gets something wrong repeatedly, fix the rule, skill or template in a PR.
- Model choice: the workspace default is Sonnet; planning, review and root-cause agents use Opus. Switch with `/model` when a task needs more.
- Sprint fit, roles, metrics and the rollout roadmap: `docs/methodology.md`.
- **Ready:** clear goal and criteria, questions answered or listed, risk level known. **Done:** criteria met with evidence, one proof per criterion (unit test written first and green, or a manual check reported passed by the developer), review findings resolved, CI green, merged by a human, Jira updated, docs current.

## 9a. Personal instruction files (optional)
Two files are yours alone; neither is committed and neither is needed to follow the workflow.

| File | Loads | Use it for | Example |
|---|---|---|---|
| `~/.claude/CLAUDE.md` (global) | Every session, every folder, before the workspace `CLAUDE.md` | How you like answers written, language, OS and editor habits | `docs/examples/global-CLAUDE.md.example` |
| `CLAUDE.local.md` in `AIIDF/` or `repos/<project>/` (local) | With the shared `CLAUDE.md` of that folder (git-ignored) | Local ports and URLs, your machine's quirks, the projects you work on | `docs/examples/CLAUDE.local.md.example` |

Rules for both:
- **Never** secrets, tokens, connection strings or customer data.
- **Never** instructions that weaken the team standard (skip approvals, tests, review or the gate). When they disagree, the shared files win; hooks and permissions enforce the guardrails whatever these files say.
- Keep them short (under about 20 lines): every line costs context in every session.
- A note that would help everyone belongs in the shared `CLAUDE.md`, a rule or a skill, through a PR.
- `/memory` shows which of these files are loaded.

## 10. Changing the framework
Everything is in `.claude/` and reviewed like code. Before committing a change run `node .claude/validation/check-framework.mjs` (JSON, frontmatter, size budgets, hook wiring, references, the project kit; `--inventory` prints the counts). Any hook or state-machine change needs `node .claude/validation/test-hooks.mjs` (470 allowed and blocked cases, run in a temporary copy) to pass, with new cases for the change. CI runs both on every pull request and push to `main` (`.github/workflows/framework-checks.yml`). Test behaviour in a scratch copy that is trusted and not under a Claude session-scratchpad path. Do not state Claude Code behaviour without checking the docs. Changes to `project-kit/` reach existing projects only through a ticket: `node .claude/hooks/eng-project.mjs diff <name>` (and `/eng-doctor`) lists what differs, read-only.

## 11. Tested, and not yet
**Tested live** (headless, workspace with a sample Express + TypeScript + Vitest project registered as `repos/shop`):
- Workspace rules load at launch; the project's `CLAUDE.md`, a nested `CLAUDE.md` and the wildcard path rules load only after a file in the project is opened.
- Without a ticket an edit in `repos/shop` was blocked by the hook; read-only git and `cd repos/shop && npm test` ran without a prompt once the project was registered.
- `/eng-start`: planned with the planner agent, recorded answers, rated the ticket HIGH (unauthenticated route), wrote a design, ran the architecture-reviewer, and stopped for a named tech-lead approval.
- `/eng-implement`: two slices test-first plus an ADR in the project; 10 tests, typecheck and lint green (confirmed independently); missing coverage tooling reported as not run; no dependency added.
- `/eng-review`: code, security and architecture reviewers in parallel, three reports, verification re-run; it questioned whether the recorded approver was really the tech lead.
- `/eng-pr`: PR text with real evidence and gate status; stopped for approval before pushing.
- Earlier, in the single-repo layout: `/eng-quick` refused an ineligible change and, once granted, fixed test-first; on a branch with five planted defects the reviewers found all of them.
- State machine, gate, project registration and hook payload tests: about 130 cases, including project isolation, quick-mode limits, path tricks and corrupted state.

**Found and fixed while testing:** background reviewer agents wrote `cd <absolute path> && git ...` or `git -C "<absolute path>"`, which are refused; the agents and the git rule now say to use the relative form exactly.

**Not yet verified:** the Jira and GitHub logins and real MCP tool names; `git push` and `gh pr create` from `/eng-pr`; the CI workflows in GitHub Actions; interactive (non-headless) runs; `/eng-project` and `/eng-quick` run live in this layout (their scripts are payload-tested); hooks on macOS/Linux; bug-analyzer, requirement-analyst, documentation-agent and release-agent in a live run.

## 12. Where the brief's deliverables are
| Deliverable in the brief | Where |
|---|---|
| 2 Recommended architecture | this handbook, `docs/agents.md`, `docs/workflow.md` |
| 3 CLAUDE.md template | workspace `CLAUDE.md`; project templates in `project-kit/` |
| 4 Configuration guide | `docs/configuration.md` |
| 5 Skills documentation | §7 of this handbook, `.claude/skills/` |
| 6 Plugin and MCP guide | `docs/integrations.md` |
| 7 Agent architecture | `docs/agents.md` |
| 8 Coding standards and methodology | `docs/coding-standards.md`, `docs/methodology.md`, `docs/branch-protection.md`, `project-kit/` (CI, PR template, CODEOWNERS) |
| 9 Development workflow | `docs/workflow.md` |
| 10 Token optimisation guide | `docs/token-optimization.md`, `.claude/scripts/session-metrics.mjs` |
| 11 Security guidelines | `docs/security.md` |
| 1 Platform evaluation, 12 POC write-up, 13 Demo | not written yet |
