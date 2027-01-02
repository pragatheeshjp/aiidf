# AIIDF framework: workflow, folders and files

Jan 2, 2027 · @blossomnova

> Exported from the live Claude Doc (https://claude.ai/artifact/SDgKmVTATnHNmdkSPbbpkJ) on 2027-01-02, rev 201. The two flow diagrams appear only there; this copy keeps their captions.

## Overview

AIIDF (AI-Integrated Development Framework) is one git repository that holds the team’s Claude Code setup. Developers open Claude from this folder, and the setup takes every ticket from Jira to a reviewed pull request, with the same rules, gates and evidence every time.

- **Who it is for:** a team of 5 to 8 engineers building on Next.js / React / TypeScript, Node.js + Express, Supabase (Postgres), Docker, GitHub Actions and Jira.
- **How it is used:** run `claude` in the AIIDF root. Each product lives as its own git clone under `repos/<project>/`, and Claude edits code there.
- **Two ways to deliver:** a task, story or bug runs as one ticket; an **epic** gets one plan and one approval for all its stories, which are then built one by one on one branch and shipped as one PR.
- **Design principle:** prose tells Claude how to work, and code makes sure it does. A rule that must hold every time is enforced by a hook, a permission or CI, not left to an instruction. Plan approval, for example, is something only the developer can type.
- **Light by design:** two risk levels (STANDARD and HIGH), eleven slash commands, eight agents and a quick path for small fixes. The always-on instructions are about 6 KB, so every session starts small.
- **Knows each product:** `product-knowledge/<project>/` holds how each product works. It stays out of every session until someone asks with `/eng-ask`, and `/eng-pr` keeps it current.
- **Measures itself:** a context bar under the prompt, a usage line per ticket or epic, and every session’s tokens and cost saved when it ends.

## Ticket workflow

Every ticket moves through fixed stages recorded in `artifacts/<KEY>/state.json`. Only the script `eng-state.mjs` may change that file, so Claude cannot skip a stage or approve its own plan. `/eng-start` takes any ticket type: a task, story or bug follows the flow below; an epic follows the **epic flow** further down.

*Diagram: Code changes start only after a human approves the plan (ticket flow · 7 steps, 1 human gate, quick path)*

Start · /eng-start\
Plan and risk · planner agent\
Developer · approves?\
Implement · /eng-implement\
Review · /eng-review\
Pull request · /eng-pr\
Close ticket · Jira draft required\
Learn · auto from /eng-pr\
/eng-quick: up to 5 files, no auth, DB or CI changes\
yes\
no: type the changes\
tests first\
A human merges after CI is green and reviews approve

&#32;The quick path skips planning but still goes through review, PR and CI. A risk change after approval sends the ticket back to the approval gate. Approval is only ever the developer typing **approve** in the chat.

| Step | Command | What happens | Stage after |
| --- | --- | --- | --- |
| 1. Start | `/eng-start <KEY> <project>` | Reads the Jira ticket. The planner agent (Opus) writes `plan.md`: acceptance criteria, open questions, risk checklist, size, file changes by slice, the proof for each acceptance criterion, rollback. If the session already worked on another ticket, Claude first asks whether to `/clear`. | started → planned |
| 2. Size and split | (inside start) | More than 5 slices, or web, API and schema changing together, brings a split proposal: 2–4 parts cut by user-visible outcome. If agreed, `split.md` with parts KEY.1, KEY.2 in artifacts only (Jira is never changed), the original closed, part 1 started. | planned |
| 3. Risk | (inside start) | Six triggers: auth, data, contract, money, rollback, spread. Any yes or unsure means HIGH, otherwise STANDARD. HIGH adds a Design notes section to the plan, approved with it. | planned |
| 4. Approve | (developer types) | The developer types **approve** (both risk levels), or types the changes and Claude revises and asks again. A hook on the message records it; Claude cannot run `approve-plan` in any form. A later risk change revokes it. | plan-approved |
| 5. Implement | `/eng-implement` | One unit test per acceptance criterion, written first, then the code in `repos/<project>/`; lint, typecheck, the whole unit suite and build before each commit. An AC that needs the real database gets an integration test on the project’s one setup (the first such AC builds it, later ones reuse it; run locally, not in CI). A browser journey becomes a manual check: Claude writes the steps, records it with `manual-add` and tells you it is pending from you. A bug fix first writes a failing regression test and runs `confirm-repro`. | implementing |
| 6. Review | `/eng-review` | Jira re-read, then one code-reviewer (Opus): Jira traceability (a Jira criterion missing from the plan is a BLOCKER), AC proof, code and security; HIGH adds its security checklist. Findings are fixed before the PR. | reviewing |
| 7. PR | `/eng-pr` | Proposes 0–3 lines for the project’s `docs/knowledge.md`; commit, push and `gh pr create` after approval; Jira draft with a “Manual test pending” comment per manual check; the PR lists the manual checks as checkboxes; updates `product-knowledge/<project>/knowledge.md` through the knowledge agent; prints the ticket’s usage line; runs the learning step when the ticket had a hook block, a major finding, extra fix rounds or a repeated finding. | pr-open |
| 8. Close | (after the human merge) | `close` works once the PR is open (a quick ticket from its quick stage; an epic once every story has passed), or as abandoned with --abandon and a reason. It needs the Jira draft, `--jira-posted` or `--no-jira "<reason>"`; it also refuses while manual checks are open, unless closed with a reason. Merge is always done by a human after CI and reviews. Then `/clear` before the next ticket. | closed |

**Quick path.** `/eng-quick` skips the plan for a tiny fix: at most 5 files, nothing under `supabase/` or `.github/workflows/`, nothing touching auth, migrations, payments or billing. Claude runs `request-quick` and the developer grants it by typing **approve**. Review, PR and CI still apply. `promote` moves a quick ticket onto the full path when it grows.

**Anytime.** `/eng-status` shows the stage and the single next step. `/eng-ask <project> <question>` answers how a product works from its knowledge base. Starting `/eng-start` on an existing key resumes from its artifacts, so one ticket per session (`/clear` between tickets) costs nothing.

### Epic flow

`/eng-start <EPIC> <project>` (Jira type Epic, or `--epic` with manual text) plans every story at once and asks for one approval; the stories are then delivered one by one with no PR per story, and the epic ships as one PR. The `epic-delivery` skill holds the steps.

*Diagram: Each story is built, reviewed until it passes and committed before the next starts (epic flow · one approval, a review loop per story, one PR)*

Story loop: one story at a time on one epic/ branch\
Epic plan · all stories, one sitting\
Developer · approves?\
yes, once\
Implement · fresh developer agent\
Review · the story's own diff\
Passed?\
Commit + push · no PR per story\
no: same agent fixes, max 3 rounds\
next story\
after the last story\
Wrap-up · cross-story review, knowledge\
One epic PR · a human merges

| Stage | What happens | Who |
| --- | --- | --- |
| Epic plan | The planner writes `epic-plan.md`: delivery order and dependencies, shared design, a short plan per story with its risk, size check and the proof for each AC (oversized stories split into parts KEY.1, KEY.2, never new Jira issues), and a table of the manual checks. Each story is registered with `add-story`. All open questions come in one batch. | Claude; you answer the questions |
| Approval | You type **approve** once for the whole epic, whatever the stories’ risk. A story whose plan changes later (`story-replan`) needs another approve before work on it continues. | You |
| Story loop | For each story in order: `story-start`, a fresh developer agent implements it with the AC tests first, the story is staged and re-read from Jira (first round only), and one code-reviewer checks its Jira traceability and its staged diff (HIGH adds its security checklist), the same agent fixes findings until the story passes (no BLOCKER or MAJOR, gates green; at most 3 rounds), then commit, push to the `epic/` branch and `story-pass`. Claude then tells you which manual checks are pending from you; a check you report failed reopens the story. The stage gate allows edits only while a story is in progress, and at wrap-up once every story has passed. After the plan is approved, after every 5 stories and before the wrap-up, Claude recommends /clear; /eng-implement and /eng-review resume from the state on disk. | Claude and agents; stops only for a question, the round limit, a hook block or a plan change |
| Wrap-up | The epic re-read from Jira, then a cross-story review (code-reviewer, EPIC mode) with its findings fixed by a developer agent (WRAPUP mode) and re-reviewed once, full verification (lint, typecheck, unit suite, build, integration tests if any), one product-knowledge update and the learning step. Then epic-metrics.mjs builds the per-story metrics table and a run timeline (every session with its agents, times, tokens and cost) from the files, and the documentation agent (EPIC-REPORT mode) writes the epic report, the Jira drafts (comments and status changes only, with a “Manual test pending” comment per manual check, approved once) and the PR body (pr.md), with usage for the epic. | Claude, a developer agent, the documentation agent and a script |
| Epic PR | One PR, its body organised per story with links to the story’s commits, and the manual checks as checkboxes the team ticks before marking it ready. A story gets its own PR only when it is HIGH and you want it alone, has a migration, exceeds 800 changed lines, or you ask. | `gh pr create` asks you; a human merges |

The main session coordinates; each story’s work happens in a fresh agent context. The EPIC2 test run still reached 300k in one session (setup and plan 136k, eight stories to 248k, wrap-up to 300k), so Claude now recommends `/clear` after the plan, after every 5 stories (`epic.clearEveryStories`) and before the wrap-up. `session-metrics.mjs context <session>` shows what filled a session’s context, by source and over time.

### AI pull request review (GitHub)

After `/eng-pr` opens a pull request, an AI review on GitHub posts advice as comments; it never approves, pushes or merges, and human review and CI stay required. It was merged from the `feature/pr-review-agent` branch on 2026-12-28 and runs only in product repositories that have the kit workflow and its setup (`docs/pr-review.md`). Local Claude Code sessions are unchanged: the reviewers live in `.github/pr-review/`, which they never load.

| Step | What happens | Who |
| --- | --- | --- |
| Trigger | A pull request is opened (not as a draft), reopened or marked ready for review. Skipped: new commits on an open PR, drafts, bot PRs (such as Dependabot) and fork PRs | GitHub |
| Coordinator | Reads the PR description and diff, picks reviewers from `routing.json` by the changed files, runs them at once and waits for all | Opus |
| Reviewers | Read only: code quality (always), security (auth, payments, SQL, migrations, `.github/`, Docker, dependencies, or risky content), performance (source and SQL files), app (database, API and screen files) | Sonnet |
| Comments | The coordinator checks each finding against the code, posts BLOCKER and MAJOR (and useful MINOR) findings inline as PR-1, PR-2 and so on, and one summary | Opus |
| Fixes | `/eng-fix-review <PR>` verifies each finding and fixes only the ones you approve; commit and push still ask. That push does not start a new review | You and Claude, locally |

Safety: fork PRs never receive the API key; the action restores the root `.claude/`, `.mcp.json`, `CLAUDE.md` and `AGENTS.md` from the base branch, and the workflow does the same for nested instruction files, so a PR cannot steer its own review; reviewers can only run `gh pr view` and `gh pr diff` (a hook blocks everything else); actions are pinned by commit SHA. In AIIDF, `framework-checks.yml` runs the agent check, the hook tests and the framework validator on every PR and push to main.

Product repos call the shared workflow at the AIIDF major release tag `@v1`, and it reads the agents and standards from the same tag, so an AIIDF merge reaches them only once it is released. Open review findings (not fixed yet): new projects show a failing PR review run until the Claude GitHub App and secrets are set up; the AIIDF owner is written in two places; the agent check runs in CI but not inside `check-framework.mjs`; `docs/handbook.md` does not list `/eng-fix-review`. Still to be tested on a live pull request: reviewers finishing before the summary, the read-only hook inside Actions, private-repository sharing, and cost.

## Folder map

Only four things load at every session start: `CLAUDE.md`, the always-on rules, the settings and the skill and agent descriptions. Everything else loads when a command, a path or a task needs it.

| Path | Purpose | When Claude reads it | In git |
| --- | --- | --- | --- |
| `CLAUDE.md` | Workspace map: where projects live, how to run commands and git, one ticket = one project | Every session start | Yes |
| `CLAUDE.local.md` | Personal notes (optional) | Every session start, if present | No |
| `README.md` | What AIIDF is and how to set it up | Only when asked | Yes |
| `CHANGELOG.md` | What changed in each framework version; the upgrade script shows the entries newer than yours | Only when asked | Yes |
| `.claude/` | The framework: settings, commands, agents, skills, rules, hooks, config, scripts | Partly at start, the rest on demand (next section) | Yes |
| `.mcp.json` | MCP servers: GitHub and Atlassian (Jira), tokens from environment variables | At start; each server needs approval once | Yes |
| `.ignore` | Keeps `product-knowledge/` out of code searches | By the search tool | Yes |
| `.github/` | CODEOWNERS (framework changes need the owner’s review); pr-review/ (the AI pull request review: coordinator, four reviewers, routing); workflows/ (the shared PR review workflow and the framework checks) | GitHub only, on PRs | Yes |
| `.gitignore`, `.gitattributes` | Keep `repos/*`, `artifacts/*`, local files and secrets out of git; fix line endings | Git only | Yes |
| `docs/` | Team handbook and standards for humans | When a command or the developer points to a page | Yes |
| `product-knowledge/<project>/` | How each product works: `knowledge.md` built from the code and docs, updated after every ticket | **Never in a normal session.** Only the knowledge-keeper agent opens it, through `/eng-ask` or `/eng-pr` (hook-enforced) | Yes |
| `project-kit/` | Files copied into every new product repo | By `/eng-project` when a project is added | Yes |
| `repos/<project>/` | One git clone per product; its own `CLAUDE.md` loads when Claude works there | On demand | No (own repo) |
| `artifacts/<KEY>/` | Per-ticket working files: state, plan, reviews, PR text, Jira draft, learnings, block log | By the `/eng-*` commands | No |
| `artifacts/metrics/` | One line per finished session: tokens, cost, context, agents | By `session-metrics.mjs` | No |

## The .claude folder

This folder is the framework itself. Each subfolder has one job, and the load timing is what keeps sessions cheap.

### Settings

| File | Purpose and logic |
| --- | --- |
| `settings.json` | Team settings, committed. Default model Sonnet. Permissions: 85 allow (read-only git, tests, lint, local Docker/Supabase), 30 ask (commit, push, PR create, installs, close, Jira comment and status change, manual-check results), 63 deny (Jira create, edit, link and delete on every Atlassian server name, `.env` reads, `rm -rf`, force push, `supabase db push`, merge, release, and Claude Code’s PowerShell tool, so sessions use the one shell these rules and the hooks cover). Wires the hooks (before and after tool use, notification, your message, session end) and the status line. `enableAllProjectMcpServers: false`. |
| `settings.local.json` | Personal and per-machine, git-ignored. `/eng-project` writes each project’s read-only git rules here. |

### Commands (`commands/`, typed by the developer only)

| Command | Purpose |
| --- | --- |
| `eng-start` | Any ticket type. Task, story or bug: read, clarify, plan, size check, risk, ask the developer to type approve. Epic: one epic plan for all stories, one question batch, one approval, then the story loop. Resumes an existing ticket; asks before a second ticket in one session |
| `eng-implement` | Implementation of the approved plan, AC tests first (unit, or integration on the one setup when the AC needs the real database), manual end-to-end checks handed to the developer; for an epic, the story loop (resumes at the current story) |
| `eng-review` | Jira re-read, then one code-reviewer (Opus): Jira traceability, AC proof, code and security; HIGH adds its security checklist. For an epic, each story’s diff inside the loop, then a cross-story review |
| `eng-pr` | Knowledge lines, commit, push, PR, Jira draft, product knowledge update, usage line, learning step when needed. For an epic: the wrap-up and one PR for the whole epic |
| `eng-fix-review` | Reads the AI review comments on a pull request, verifies each finding against the current code, shows the list and fixes only the ones the developer approves (within the approved plan or quick mode); commit and push still need approval |
| `eng-quick` | Small-fix path within the quick limits; the developer grants it by typing approve |
| `eng-status` | Current stage, risk, approval and the one next step (for an epic: each story’s status) |
| `eng-ask` | Answers how a product works from `product-knowledge/<project>/`; `build` creates or rebuilds it from the code (Opus); check shows whether it is stale; refresh catches it up with commits made outside the framework (Sonnet) |
| `eng-project` | Clone or create a product under `repos/`, register it, copy the project kit, create its knowledge folder; \<name> diff reports kit drift |
| `eng-doctor` | Check tools, hooks, MCP, tokens and projects on this machine; say how to fix gaps |
| `eng-learn` | Propose at most three framework or project changes from a ticket’s findings and hook blocks; `/eng-pr` runs it automatically when the ticket shows a reason |

All commands set `disable-model-invocation: true`, so Claude cannot start one on its own.

### Agents (`agents/`, specialist subagents with their own context)

| Agent | Model | Used for |
| --- | --- | --- |
| `planner` | Opus | Writes `plan.md`; in EPIC mode `epic-plan.md` for all stories, with size, split and the proof for each AC per story |
| `requirement-analyst` | Sonnet | Turns an unclear story into testable criteria (backlog refinement) |
| `developer` | Sonnet | One large slice; in STORY mode a whole epic story in a fresh context, then fixes its review findings; WRAPUP mode fixes the epic review’s findings and commits; one test per AC (integration only on the one setup), manual end-to-end checks written for the team (up to 80 turns) |
| `bug-analyzer` | Opus | Reproduce a defect and find the root cause (read-only) |
| `code-reviewer` | Opus | The one reviewer (read-only): Jira traceability (each Jira criterion matched to the plan’s ACs; missing is a BLOCKER, weakened is MAJOR), AC proof, code and security for each ticket or story, plus a security checklist for HIGH risk; EPIC mode reviews the whole epic at the wrap-up |
| `documentation-agent` | Sonnet | TSDoc, README, OpenAPI, ADRs; EPIC-REPORT mode writes an epic’s report, its one Jira draft (a section per story) and PR body from its files |
| `release-agent` | Sonnet | Release readiness and notes; never tags, merges or deploys |
| `knowledge-keeper` | Opus to build, Sonnet to update and answer | The only agent that opens `product-knowledge/`: builds it from the code, updates it after each ticket or epic, refreshes it from commits made outside the framework, answers `/eng-ask` |

Opus is used where judgment matters (planning, review, root cause); Sonnet where the work is execution.

### Skills (`skills/`, only the description loads until used)

| Skill | Purpose |
| --- | --- |
| `epic-delivery` | The epic flow: epic plan and approval, the story loop, the wrap-up and the epic PR |
| `solution-planning` | How to write `plan.md`, including the size check and how to split a story |
| `technical-design` | Design notes in the plan for HIGH risk or new modules, approved with it |
| `testing` | One proof per AC: a unit test written first; an integration test on the project’s one setup only when the AC needs the real database (the first builds it and records it in tests/integration/README.md, later ones reuse it); or a manual end-to-end check recorded and handed to the developer with a Jira comment drafted (an epic story drafts none, the wrap-up does; its manual checks go in artifacts/\<EPIC>/\<STORY>/manual-checks.md) |
| `bug-fixing` | Reproduce, root cause, smallest fix, regression test |
| `team-code-review` | Review checklist with evidence, including Jira traceability against jira-ac-review.md |
| `pr-preparation` | Gates check, commit message, PR body |
| `documentation-generation` | Docs from the diff |
| `jira-read` | Read an issue (and an epic’s child stories) through the Atlassian MCP, using one Atlassian server per session; before each code review it re-reads the issue and saves its criteria (J1, J2 ...) to jira-ac-review.md |
| `jira-update` | Draft a comment or status change (including “Manual test pending”); an epic has one draft, artifacts/\<EPIC>/jira-draft.md, with a section per story; post only after approval; never create, edit or link issues |
| `stack-patterns` | Code patterns for Next.js, Express, Supabase, tests and Docker, in five sub-files read on demand |

### Rules (`rules/`)

Always on (5): `core-workflow`, `definition-of-done`, `degraded-mode` (what to do when MCP or a tool is down), `git-and-jira`, `security`.

Path-scoped (7), loaded only when Claude touches matching files:

| Rule | Loads for |
| --- | --- |
| `frontend` | `repos/*/apps/web/**` |
| `backend-api` | `repos/*/apps/api/**/*.ts` |
| `errors-logging` | API and `packages/` TypeScript |
| `general-engineering` | Any app or package TypeScript |
| `database` | `repos/*/supabase/**` and `*.sql` |
| `testing` | Test files and test folders |
| `docker-ci` | Dockerfiles, compose files, workflows |

### Hooks (`hooks/`, Node scripts run by Claude Code)

| Hook | Event | Logic |
| --- | --- | --- |
| `protect-files.mjs` | Before Read, Edit, Write, MultiEdit, Grep, Glob | Blocks `.env*`, secrets, keys and credential folders (read and write). Blocks writes to lockfiles, `.git`, the Claude settings and hooks, .claude/config/, .claude/validation/ and ticket state files. Settings, hooks, config and tests open only in a maintainer session: Claude Code started with AIIDF\_MAINTAINER=1, which Claude’s own commands cannot switch on. Matches the real file however the path is spelled (resolved, case-insensitive, without a ::$DATA stream or trailing dots, through links) and checks Grep’s glob and Glob’s pattern for .env. Blocks every reader except the knowledge-keeper agent from `product-knowledge/`. Logs each block to `artifacts/<KEY>/blocks.log` |
| `block-destructive.mjs` | Before Bash and PowerShell | Blocks `rm -rf`, force push, push to `main`, hard reset, `--no-verify`, `HUSKY=0`, remote DB pushes, secret reads, any command that names a .env file whatever the program, printing a secret-looking variable, dumping the environment (printenv, export -p, node -p process.env, PowerShell env:), and any form of `approve-plan` or `quick` (those are the developer’s). --no-verify and HUSKY=0 count only when run: a note or commit message that mentions them passes, while sh -c, bash <\<EOF or node -e running them is blocked; ticket state files match only by their exact name (gate-audit.log passes), each part of a chained command is checked on its own (only a part that is itself an eng-state.mjs call is exempt), and --output= into a state file is blocked. Destructive commands are matched in other spellings too: rm -Rf, --recursive --force, push +main, flags after the arguments, commit -n, quoted branch names, PowerShell Remove-Item -Recurse -Force, cmd rd /s /q. Free-text values such as --reason and -m are ignored by the approval rule. Outside a maintainer session it blocks shell commands that change .claude/ settings, hooks, config or tests (running a framework script, reading, git add and git commit stay allowed). Like every guard, it blocks if it crashes. Stops a second ticket in one session once so Claude asks about `/clear`. Logs each block |
| `stage-guard.mjs` | Before Edit, Write, Bash, PowerShell | Allows edits, and shell commands that change files, in `repos/<project>/` only for the active ticket’s project, after plan approval or in quick mode; for an epic while a story is in progress and its plan is approved, or at wrap-up once every story has passed; reading, tests, lint, typecheck, build and frozen installs always pass, and a branch, commit or push needs only the approved plan; docs/, the root README.md and every CLAUDE.md are exempt; logs each block; an epic story’s files go only in artifacts/\<EPIC>/\<STORY>/ (a write to artifacts/\<STORY>/ is blocked and names the right path); a bug fix may only touch test files until `confirm-repro` |
| `approve-prompt.mjs` | Your message | When the developer types `approve` (or `approve by <name>`), approves the active plan, an epic plan, changed epic stories or a pending quick request made in the same session less than 30 minutes before and after the active ticket’s last change (any other reply withdraws it), and tells Claude who is recorded. Refuses a time as the approver |
| `jira-guard.mjs` | Before any Atlassian tool, whatever the server is called | Jira is read, commented on and moved between statuses only. Reads pass; a comment or status change needs an approved jira-draft.md; creating, editing, linking, logging work and deleting are blocked, also inside executeWrite. Logs each block |
| `format-on-edit.mjs` | After Edit, Write | Runs Prettier on the edited file |
| `notify.mjs` | Notification | Desktop notification when Claude waits for input |
| `session-log.mjs` | Session end | Saves the session’s tokens, cost, context and agent figures to `artifacts/metrics/sessions.jsonl`, in the background (no tokens); times in the machine’s time zone |
| `eng-state.mjs` | Script (not an event) | The only way to change ticket state; set-stage allows only the next stages in order (review before the PR; after approval, back to planning only through revoke-plan). Tickets: init, request-quick, set-risk (an epic cannot go below its highest story’s risk), confirm-repro, revoke-plan, close (from pr-open, a quick ticket’s quick stage, or an epic once every story passed; otherwise only with --abandon and a reason; refuses while manual checks are open). Epics: `init --type epic`, `add-story` (part keys such as KEY.1 allowed, also for manual keys), `story-start`, `story-review` (refuses a fourth round), `story-pass`, `story-replan`. Manual checks: `manual-add`, `manual-result` (records the result the developer reports; a failed check reopens its story). audit.log names the story for every story and manual-check step; every timestamp carries the local time-zone offset (2026-12-29T21:53:35+05:30) |
| `eng-project.mjs` | Script | Registers a project, copies the kit, writes its git rules to local settings, creates its knowledge folder; diff compares a project with the current kit (read-only) |

### Config, templates and support

| Path | Purpose |
| --- | --- |
| `config/framework-config.json` | Framework version and release tag, stages, folder names, edit-gate exemptions (`docs/`, `README.md`, `CLAUDE.md`; CLAUDE.md also in every folder), knowledge staleness thresholds, quick limits, epic limits (3 review rounds per story, a story PR over 800 changed lines, /clear recommended every 5 stories, `epic/` branches), size budgets |
| `config/risk.json` | The six risk triggers and the HIGH/STANDARD rule |
| `config/gates.json` | Gates (v2.5.0): one proof per AC (unit test, integration test on the one setup when the AC needs the real database, or manual end-to-end check) and no coverage targets; checks on every ticket (lint, typecheck, unit suite, build, CI; integration tests locally when used); plan approval by the developer and one human reviewer at both risk levels; the AI review per level; the Jira rule; what is never automatic |
| `templates/` | Plan (with Size section), epic plan, design, ADR, bug analysis, review, test evidence, PR, release and knowledge templates |
| `schemas/` | Frontmatter schema the validator checks against |
| `scripts/doctor.mjs` | Machine and workspace health check (tools, hooks, the framework version and how far behind origin/main it is, and per project: install, Node against .nvmrc, kit drift, knowledge staleness) behind `/eng-doctor` |
| `scripts/upgrade.mjs` | Updates a workspace to origin/main after checks (on main, nothing changed locally, nothing unpushed, no ticket mid-stage unless --yes), then runs the validator and doctor and asks for a restart; --check previews the version, CHANGELOG entries and changed files; --from refreshes a maintainer’s test copy. The developer runs it; Claude may run only --check |
| `scripts/session-metrics.mjs` | Tokens, cost, context and active time per session; `ticket <KEY>` for one ticket (an epic includes its stories); `summary` per ticket, agent and month; context \<session> splits a session’s context growth by source and over time; lists every agent run with its start and end time, in local time |
| `scripts/knowledge-check.mjs` | Knowledge staleness check (read-only, warn only): FRESH, CHECK or STALE per project from unrecorded commits, risky areas and dead paths; thresholds in `framework-config.json` › knowledge.staleness |
| `scripts/epic-metrics.mjs` | Per-story metrics table for an epic (start and pass times, review rounds, finding counts, manual checks, blocks, commits) from state.json, audit.log, the reviews, blocks.log and git; costs no tokens; a run timeline lists every session of the epic with its agents, start and end times, tokens and cost; --write saves epic-metrics.md |
| `scripts/statusline.mjs` | The context bar under the prompt: green below 40%, yellow to 70%, red above, plus ticket, model and session cost |
| `validation/check-framework.mjs` | Checks frontmatter, links and size budgets, and that every guard is still wired in settings.json (event, matcher covering its tools, “shell”: “bash”, core deny rules) |
| `validation/test-hooks.mjs` | 519 payload tests for the hooks and state machine, including the epic flow and its wrap-up window, manual checks, the env rule, the Jira guard, the kit drift check, the knowledge staleness check, epic metrics and its run timeline, the context report, the epic story-folder guard and the block-destructive false-positive cases |

## project-kit, repos, product-knowledge, artifacts and docs

### project-kit/ (copied into each new product repo by `/eng-project`)

| File | Purpose |
| --- | --- |
| `CLAUDE.md` | Template for the product’s own instructions: stack, the Node version rule, setup once per clone, a pnpm and npm command table (the committed lockfile decides which), the script contract (`format`, `lint`, `typecheck`, `test`, `test:coverage`, `build`) |
| `apps/web/CLAUDE.md`, `apps/api/CLAUDE.md`, `supabase/CLAUDE.md` | Short module notes that load only when Claude works in that folder: root setup first, then dev, one-test-file and typecheck commands for pnpm and npm; supabase/ says when the database is not set up yet |
| `.github/workflows/ci.yml` | Standard CI for pnpm or npm (the lockfile decides): format, lint, typecheck, test, build, dependency audit and gitleaks secret scan. A package.json without a lockfile fails. The CI result job is the one required check: it fails when any job failed, was cancelled, or was skipped in a repo with a package.json; dependency review is opt-in by repo variable. No integration or end-to-end jobs: integration tests run locally only (script test:integration), end-to-end criteria are manual checks the team runs. Actions pinned by commit SHA |
| `.github/workflows/pr-review.yml` | Calls AIIDF’s shared AI pull request review (advice only). Needs the Claude GitHub App, the ANTHROPIC\_API\_KEY secret and, while AIIDF is private, AIIDF\_READ\_TOKEN; until then its runs fail, but it is not a required check |
| `.github/workflows/codeql.yml` | CodeQL, opt-in with `RUN_CODEQL` |
| `.github/pull_request_template.md`, `CODEOWNERS`, `dependabot.yml` | PR template (AC → proof table, manual-checks checklist), required reviewers, dependency updates |
| `.gitleaks.toml`, `.nvmrc`, `.gitignore`, `.gitattributes` | Secret-scan config, Node 24 by default (a ticket may set another; /eng-doctor warns when the machine differs), ignores, line endings |
| `docs/adr/README.md` | Where architecture decisions are recorded |
| `docs/knowledge.md` | Short pitfalls and decisions list in the product repo; the planner reads it, `/eng-pr` adds 0–3 lines per ticket |

The kit ships no local git hooks: CI runs every check on each PR. The kit is copied once and never overwrites or syncs a file. node .claude/hooks/eng-project.mjs diff \<name> (or /eng-project \<name> diff) compares a project with the current kit, read-only: missing files, kit-owned files that differ (a kit update the project lacks) and project-owned files that differ (expected). /eng-doctor shows one line per project; updating a project is a small ticket.

### repos/

One folder per product, each its own git repository with its own remote, branches and CI. AIIDF’s git ignores everything here except the README. Claude edits a project only for the active ticket, and runs git as `git -C repos/<project> ...`.

### product-knowledge/

One folder per product, `product-knowledge/<project>/knowledge.md`: overview, architecture and modules, data model, APIs, business rules, conventions, known issues, decisions and a change history. It is committed to the AIIDF repository so the whole team shares it.

- **Build:** `/eng-ask <project> build` reads the repo’s code and docs (Opus).
- **Update:** `/eng-pr` adds what each ticket changed, a bug’s root cause, the integration test setup when a ticket builds or changes it, and an epic summary on an epic’s last ticket.
- **Read:** `/eng-ask <project> <question>` returns only the answer.
- **Staleness:** `/eng-ask <project> check` compares the file with the repo’s git history: commits since its Synced time whose ticket key is not in Change history (hotfixes, work outside the framework), migrations, routes or auth touched, and paths it cites that no longer exist (also checked in the repo’s own docs/knowledge.md). It reports FRESH, CHECK or STALE, costs no tokens and prints no knowledge text. `/eng-doctor`, `/eng-start` and `/eng-ask` answers warn; nothing blocks. `/eng-ask <project> refresh` has the knowledge-keeper (Sonnet) read only those commits and update the affected sections.
- **Out of context otherwise:** hooks block every other read, search or edit, so normal sessions never load it.

### artifacts/

Local, git-ignored working files, one folder per ticket key:

- `state.json` (stage, risk, approval and how it was given, project; for an epic also each story’s status, start and end commit and review rounds; changed only by `eng-state.mjs`) and `audit.log` (every state change).
- `plan.md` or, for an epic, `epic-plan.md`; `split.md` (when a story is split), `design.md` (HIGH), `bug-analysis.md` (bug fixes).
- `review.md` (with a Jira traceability table and a Security section; HIGH adds its checklist), `manual-checks.md` (the steps the team runs), jira-ac-review.md (the Jira criteria re-read before the review), test evidence. For an epic the reviews sit per story in `artifacts/<EPIC>/<STORY>/`, plus `epic-review.md` for the cross-story review.
- `pr.md`, `jira-draft.md`, `learnings.md`, `blocks.log` (every hook block on the ticket). In an epic every story file, its manual-checks.md included, stays in artifacts/\<EPIC>/\<STORY>/, and the epic’s one jira-draft.md sits in artifacts/\<EPIC>/. Timestamps in these files use the machine’s time zone.
- At the top level: `.active` names the active ticket or epic; `.session-ticket.json` and `.pending-quick.json` support the same-session prompt and quick approval; `metrics/sessions.jsonl` keeps one usage line per session.

Lasting knowledge goes into the product’s `docs/`, not here.

### docs/ (for people; Claude reads a page only when pointed to it)

| Page | Contents |
| --- | --- |
| `handbook.md` | Start here: setup, daily workflow, commands, guardrails, risk table |
| `workflow.md` | The ticket flow in detail and who decides what |
| `pr-review.md` | The AI pull request review on GitHub: when it runs, the reviewers, safety, setup, and what is still to be tested |
| `methodology.md` | Sprints, trunk-based delivery, AI cost metrics per ticket |
| `coding-standards.md` | Full standards for the stack (the rules are the short form) |
| `agents.md` | The eight framework agents, their inputs and outputs |
| `configuration.md` | Every config file, what to commit, local and managed settings |
| `integrations.md` | What is built in, MCP, plugins, and what belongs in CI |
| `security.md` | Each control, how it was tested, known gaps, managed settings |
| `branch-protection.md` | Admin checklist for a new product repo and the required checks |
| `examples/` | `CLAUDE.local.md`, global `CLAUDE.md` and `managed-settings.json` examples |

## Safety and gate logic

Safety comes in four layers, from the instruction Claude reads to the check GitHub runs. Each layer catches what the one before can miss.

| Layer | Mechanism | What it guarantees | Can Claude bypass it? |
| --- | --- | --- | --- |
| 1. Instructions | `CLAUDE.md`, rules, skills | How to work: one proof per acceptance criterion, small diffs, standards | Yes, it is guidance only |
| 2. Permissions | `settings.json` allow / ask / deny | Dangerous commands denied; push only to `epic/`, `feature/` and `bugfix/` branches without asking; commit, other pushes, PR and close ask the developer | No; ask rules override auto mode and local allows |
| 3. Hooks | `protect-files`, `block-destructive`, `stage-guard`, `approve-prompt` | No secret reads, no destructive commands or pushes to `main`, no code edits or file-changing shell commands without an approved plan (for an epic: the story in progress, or wrap-up fixes once every story passed), approval only from the developer’s typed message, Jira only read, commented on and moved (jira-guard), product knowledge only through `/eng-ask` | No; they run outside the model and fail closed |
| 4. CI and GitHub | `ci.yml`, CODEOWNERS, branch protection | Lint, types, unit tests, build, audit and secret scan green (integration tests run locally, end-to-end checks by hand); one human review; humans merge | No; enforced by GitHub |

**Why approval is typed.** In the CLI and VS Code test runs, Claude chained `approve-plan` after other commands and approved its own plans with no prompt shown. Since 23 Dec a hook blocks Claude from running it in any form, and only the developer’s typed `approve` message records an approval (`approvedVia: "prompt"` in `state.json`).

**What is never automatic** (from `gates.json`): plan approval, quick-mode consent, merge, release, production deploy, any Jira comment or transition without approval, and a manual-check result (only the developer reports one). Creating, editing, linking or deleting Jira issues never happens at all.

**Risk levels.**

|  | STANDARD | HIGH |
| --- | --- | --- |
| Plan approved by | Developer | Developer |
| Human reviewers | 1 | 1 |
| Tests | One proof per AC: a unit test, an integration test on the one setup when the AC needs the real database, or a manual end-to-end check the team runs | Same |
| Design notes | Not required | A section in the plan, approved with it |
| AI review | One code-reviewer (Jira traceability, code and security) | Code-reviewer plus its HIGH security checklist |
| Extra | One-line rollback | Documented rollback, human security look |

**Checking the framework itself.** `/eng-doctor` checks the machine and warns about drift in shared config. `check-framework.mjs` validates structure and size budgets, and `test-hooks.mjs` replays 519 payloads against the hooks, the state machine and the PR review agents’ read-only hook. Every hook block lands in the ticket’s `blocks.log`, and `/eng-pr` turns repeated or false blocks into proposed rule changes. CI runs both on every pull request and push to main, on Ubuntu and Windows (framework-checks.yml), so a change that breaks, removes or narrows a guard fails before it reaches main. Framework changes go through a PR owned by CODEOWNERS.

**Versions and updates.** The framework version is `version` in `framework-config.json` (1.0.0 since 2 January 2027). Each release adds a `CHANGELOG.md` entry, is tagged `vX.Y.Z` and moves the major tag `v1` that product repos pin the PR review to; the validator fails if the version, the changelog, the pins and the tag disagree. Developers stay on `main` and update with `node .claude/scripts/upgrade.mjs` (handbook §10a), run by themselves. Claude may only preview it with `--check`, and cannot pull the workspace or merge, rebase or reset it onto origin, because that would swap the hooks under a running session.

## Quick reference

**First-time setup**

1. Clone AIIDF and run `claude` in its root. Accept the trust prompt.
2. Set the GitHub token environment variable, approve the GitHub and Atlassian MCP servers, and log in to Atlassian with `/mcp`.
3. Run `/eng-doctor` and fix every FAIL.
4. Add a product: `/eng-project <name> [git-url]`. A GitHub admin then follows `docs/branch-protection.md`.
5. Build its knowledge once: `/eng-ask <name> build`, then commit `product-knowledge/<name>/` to AIIDF.

**Daily use**

| I want to | Type |
| --- | --- |
| Deliver a whole epic | `/eng-start SMD-1 my-product`, answer the question batch, then `approve` |
| Start or resume a task, story or bug | `/eng-start SMD-12 my-product` |
| Start from a requirement without Jira | `/eng-start manual: <text> my-product` (an epic: add `--epic`) |
| Approve the plan | `approve` (both risk levels), or type what to change |
| Fix something tiny | `/eng-quick SMD-13 my-product`, then `approve` |
| Build after plan approval, or resume an epic’s story loop | `/eng-implement` |
| Review before the PR | `/eng-review` |
| Open the PR and close the ticket | `/eng-pr` |
| See where I am | `/eng-status` |
| Ask how the product works | `/eng-ask my-product <question>` |
| Improve the framework after a ticket | `/eng-learn` (also run by `/eng-pr` when needed) |
| Check cost of a ticket, an epic or everything | `node .claude/scripts/session-metrics.mjs ticket SMD-1` or `... summary` |

**Habits that keep cost and quality right:** one ticket per session (`/clear` after `/eng-pr`; Claude asks before a second ticket), watch the context bar and `/compact` or `/clear` when it turns yellow, approve only after reading the plan, and never bypass a block: stop and ask instead.
