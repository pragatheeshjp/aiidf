# Changelog

Notable changes to AIIDF, newest first. The version is `version` in `.claude/config/framework-config.json`. Each release
adds an entry here, is tagged `vX.Y.Z`, and moves the major tag (`v1`) that product repositories pin the shared PR review
to. The validator checks that the version, the top entry and the pinned tag agree. Developers update their workspace with
`node .claude/scripts/upgrade.mjs` (handbook §10a), which shows the entries newer than their version.

Within a major version, changes keep working for tickets already in progress, and product repositories need no change. A
new major version is for changes that need work in product repositories or that break tickets in progress; its entry says
what to do.

## [1.0.0] - 2027-01-02

First tagged release. It covers everything built since 21 December 2026.

**Workflow**
- Ticket flow: `/eng-start` (read Jira, plan, clarify, approve), `/eng-implement`, `/eng-review`, `/eng-pr`, plus `/eng-quick` for small fixes, `/eng-ask` for product knowledge, `/eng-project`, `/eng-status`, `/eng-learn`, `/eng-doctor` and `/eng-fix-review`.
- Epics: one plan and one approval for all stories, one story at a time on one branch, one PR; `/clear` points every 5 stories and a wrap-up run by agents.
- Two risk levels (STANDARD, HIGH). A plain typed `approve` approves both; HIGH needs one human reviewer on the PR.
- Bug fixes reproduce first: a failing regression test before any fix edit.
- Testing: one proof per acceptance criterion; integration tests only when an AC needs them, on one setup per project.
- Code review traces each Jira acceptance criterion to the plan; a missing one is a blocker.
- AI review of pull requests on GitHub (shared workflow, four reviewers, advice only).

**Guardrails (hooks, all tested)**
- Stage gate: no product edits, including by shell command, before an approved plan; stages run in order; close rules with `--abandon "<reason>"`.
- Only the developer approves a plan or quick mode; Claude cannot, in any form.
- Jira: read, comment and transition only, after an approved draft.
- Blocked: secrets and `.env` reads, destructive commands in any spelling, pushes to protected branches, skipped git hooks, the PowerShell tool.
- The framework's settings, hooks, config and validation change only in a maintainer session (`AIIDF_MAINTAINER=1`).
- Guards fail closed; every block is logged in the ticket's `blocks.log`.

**Knowledge, measurement and checks**
- Product knowledge per product, read only through `/eng-ask`; a staleness check (warn only).
- Cost, tokens, context and minutes per session, ticket, agent and epic, including an epic run timeline.
- The project kit for new product repositories (pnpm or npm), with a drift check.
- `check-framework.mjs` (structure, budgets, hook wiring, docs references, managed deny rules, version) and `test-hooks.mjs`, run in CI on Ubuntu and Windows.

**Added in this release**
- `node .claude/scripts/upgrade.mjs` updates a workspace (it fast-forwards to origin/main after checks, and `--check` previews). `--from` refreshes a maintainer's test copy. Claude may run only `--check`.
- `/eng-doctor` shows the framework version and how far behind origin/main the workspace is.
- Product repositories pin the shared PR review to `@v1` instead of `@main`. Existing repositories: change `@main` to `@v1` in `.github/workflows/pr-review.yml` (the kit drift check lists it).
- pnpm allow rules matching the npm ones.
