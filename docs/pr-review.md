# Automatic pull request review

AI agents review each pull request and comment on the problems they find. **The review is advice.**
The agents never change code, approve or merge. Human review and CI are still required.

**Status:** built on branch `feature/pr-review-agent`. The review workflow has not yet run on GitHub.

## 1. How it works

```mermaid
flowchart TD
  A[Developer opens a pull request] --> B[GitHub Actions starts the review]
  B --> C[Coordinator reads the changed files]
  C --> D[Picks the reviewers needed]
  D --> E[Reviewers check the changes at the same time]
  E --> F[Coordinator verifies findings and removes duplicates]
  F --> G[Comments on the lines and posts a summary]
  G --> H["Developer fixes: by hand or /eng-fix-review"]
  H --> I{Human reviewer approves and CI passes?}
  I -- No --> H
  I -- Yes --> J[A person merges]
```

The review runs when a pull request is **opened, reopened or marked ready**. It does not run again on
new commits. Draft pull requests, pull requests from bots (such as Dependabot) and pull requests from forks are skipped.

When it runs again, it does not repeat its earlier comments. The summary lists the earlier findings that are still
in the code.

## 2. What was added

| File or folder | Purpose |
|---|---|
| `.github/workflows/pr-review.yml` | The shared review workflow |
| `.github/workflows/framework-checks.yml` | Checks the agent files (`check-agents.mjs`), with the hook tests and the framework validator, on every PR and push to `main` |
| `.github/pr-review/coordinator.md` | Runs the reviewers and posts the review |
| `.github/pr-review/agents/` | The 4 reviewer agents |
| `.github/pr-review/routing.json` | Which reviewer runs for which files |
| `.github/pr-review/TEMPLATE.md` | Standard layout for an agent file |
| `.github/pr-review/check-agents.mjs` | The check for agent files |
| `.github/pr-review/read-only-bash.mjs` | Lets reviewers only read the pull request |
| `.github/pr-review/README.md` | How to change or add an agent |
| `.claude/commands/eng-fix-review.md` | New command to fix review findings |
| `project-kit/.github/workflows/pr-review.yml` | Small file each product repository needs |
| `docs/pr-review.md` | This document |

**Changed:** `docs/workflow.md` has one new line about `/eng-fix-review`.

**Unchanged:** `/eng-review` and its `code-reviewer` agent still review your work **before** the pull
request. The new agents review it **after** the pull request is opened.

## 3. The agents

The **coordinator** picks the reviewers, waits for them, checks their findings and posts the result.

| Reviewer | Runs when the change includes | What it checks |
|---|---|---|
| `org-code-quality-reviewer` | Every pull request | Bugs, code quality, tests, documentation accuracy |
| `org-security-reviewer` | Login, payment, SQL, dependencies, Docker, pipelines, or risky content | Vulnerabilities, secrets, access control, safe delivery |
| `org-performance-reviewer` | Code or SQL files | Slow loops and queries, memory leaks, unclosed resources |
| `org-app-reviewer` | Database, API or screen files | Migrations, API changes, screen states, accessibility |

The exact file patterns are in `routing.json`. Add your own folders there if a reviewer is not picked.

## 4. What a finding looks like

```
**[BLOCKER] [Security] PR-1**
**File:** `src/config/db.ts`, line 12
**Problem:** The database password is written in the code.
**Impact:** Anyone who can read the repository can see it.
**Fix:** Read it from an environment variable and change the password.
**Done when:** No password is in the code and a test covers the missing variable.
```

| Severity | Meaning |
|---|---|
| BLOCKER | Serious bug, security hole or data loss. Fix before merge |
| MAJOR | Likely problem or missing proof. Fix or explain |
| MINOR | Small weakness with a clear fix |
| NIT | Optional preference |
| QUESTION | Possible risk that needs checking |

**Categories:** Bug, Security, Database, API, Frontend, Testing, DevOps, Performance, Maintainability.

A BLOCKER comment does not block the merge by itself.

## 5. Fixing findings

With the ticket active in Claude Code, run `/eng-fix-review <PR-number>`. Claude reads the comments,
checks each one against the code, shows a list and **waits for your choice**. It then fixes the approved
items and runs the checks. Commit and push still need your approval.

## 6. Setup

1. Merge this branch into AIIDF `main`.
2. Install the Claude GitHub App on the product repository.
3. Add the `ANTHROPIC_API_KEY` secret. If AIIDF is private, also add `AIIDF_READ_TOKEN` and allow
   other repositories to use its workflows in the AIIDF Actions settings.
4. Add `.github/workflows/pr-review.yml` from `project-kit/` to the product repository's default branch.

To test before merging, point the product repository's workflow at this branch. The comments in that
file show how. The branch must be pushed first.

## 7. Safety

- Pull request text is treated as data, not as instructions.
- Instruction files changed or added by the pull request do not steer its review. Your project's own
  `CLAUDE.md` and `AGENTS.md` files, including those in subfolders, are taken from the target branch.
- Reviewers can only read. Only the coordinator posts comments.
- The review can use only the tools listed in the workflow; anything else is refused.
- Pull requests from forks never receive the API key.

## 8. Changing an agent

Edit the file, update `routing.json` if needed, then run `node .github/pr-review/check-agents.mjs`.
Details are in `.github/pr-review/README.md`.

## 9. Still to be tested

- All selected reviewers finish before the summary is posted.
- The read-only check works inside GitHub Actions.
- A private AIIDF repository can share its workflow with product repositories.
- `/eng-fix-review` on a real pull request.
- Cost and the number of wrong findings on real changes.
