# Development workflow: Jira to GitHub

One ticket, one project, one branch, one pull request. Claude Code does the preparation and the legwork; a human makes every decision that changes scope, history or a shared system.

## 1. The flow

```mermaid
flowchart TD
  J[Jira story] --> ST["/eng-start<br>read ticket, find gaps, plan, risk level"]
  ST --> Q{{Developer answers open questions}}
  Q --> AP{{Developer approves the plan}}
  AP --> IM["/eng-implement<br>branch, tests first, code, verify"]
  IM --> CM{{Developer approves commits}}
  CM --> RV["/eng-review<br>one code-reviewer"]
  RV --> FX{{Developer decides on findings}}
  FX --> PR["/eng-pr<br>PR text with evidence"]
  PR --> PP{{Developer approves push and PR}}
  PP --> CI[GitHub Actions:<br>lint, typecheck, tests, build, audit, CodeQL]
  CI --> HR{{Human reviewers approve}}
  HR --> MG{{Human squash-merges}}
  MG --> JU[Jira updated<br>comment/transition approved by developer]
  JU --> DOC[docs and ADRs current]
  SM[Small fix] --> QK["/eng-quick"] --> QG{{Developer grants quick mode}} --> IM
```
Double-braced boxes are human decisions.

## 2. The brief's 17 steps, and how each is automated

| # | Step | How | Automated by | Human approval |
|---|---|---|---|---|
| 1 | Developer selects a Jira story | Developer runs `/eng-start PROJ-123 <project>` | | chooses the story |
| 2 | Claude analyses the story and acceptance criteria | `jira-read` skill, `planner` agent | Atlassian MCP (read) | |
| 3 | Claude identifies missing requirements and ambiguities | Open questions in `plan.md`, asked in one batch | planner | answers the questions |
| 4 | Claude proposes a technical implementation plan | `plan.md`: approach, changes, tests, risk checklist | planner, `solution-planning` | |
| 5 | Developer reviews and approves the plan | the developer types `approve` (both risk levels); `approve-prompt.mjs` records it | stage gate opens | **yes** |
| 6 | Claude implements the changes | `/eng-implement`, slice by slice | path-scoped rules, format hook | approves commits |
| 7 | Claude proves each acceptance criterion | One unit test per AC, written first; an AC that needs the real database gets an integration test on the project's one setup (built once, then reused); a browser journey becomes a manual check (steps, Jira comment, "pending from you") | `testing` skill, `manual-add` | runs the manual checks |
| 8 | Testing executes the relevant test suites | AC tests per slice; the whole unit suite, lint, typecheck and build before each commit | `testing` skill | reports manual results |
| 9 | Code review of the implementation, including Jira traceability (Jira re-read before the review; a Jira criterion missing from the plan is a BLOCKER) | `/eng-review` | `code-reviewer` | decides on findings |
| 10 | Additional security checks | `/eng-review`: the code-reviewer's Security section (HIGH: its HIGH checklist) | CodeQL in CI | decides on findings |
| 11 | Developer addresses identified issues | Fix loop, at most two rounds | | **yes** |
| 12 | Claude prepares the commit and pull request, with 0–3 lines for the project's `docs/knowledge.md` | `/eng-pr`, `pr-preparation` skill | `gh pr create` | **yes** (knowledge lines, push and PR) |
| 13 | GitHub Actions run CI checks | `ci.yml`, `codeql.yml` on the PR | GitHub Actions | |
| 14 | Reviewers approve the pull request | GitHub review, CODEOWNERS | branch protection | **yes** |
| 15 | Code is merged per branch protection | Squash merge | branch protection | **yes** |
| 16 | Jira is updated with implementation and testing status | `jira-update` skill: comment and transition only, including "Manual test pending" comments; never create, edit, link or delete | Atlassian MCP (write, ask), `jira-guard.mjs` | **yes** (exact text) |
| 17 | Documentation is updated where required | In `/eng-implement` step 7 | `documentation-generation`, `documentation-agent` | reviews in the PR |

## 3. What is enforced at each point
- **Before coding:** the stage gate blocks edits under `repos/<project>/`, and shell commands that change files there, until the plan is approved, and never lets a ticket touch another project. Reading, tests, lint, typecheck, build and frozen installs run before approval (the bug-analyzer needs them); a branch, commit or push needs only the approved plan. Shell commands are judged by their text, so review and CI stay the backstop. `docs/`, the root `README.md` and every `CLAUDE.md` (any folder) are exempt; every gate block is written to `blocks.log`.
- **While coding:** secret and destructive-command hooks; standards loaded per file; dependencies only if the plan names them.
- **Before the PR:** real verification output is required; open BLOCKER findings stop `/eng-pr`.
- **In GitHub:** each project carries the kit's CI workflows; the required check `CI result` and human review through branch protection (`docs/branch-protection.md`). The kit is copied once; `eng-project.mjs diff <name>` shows where a project lags behind it.
- **Throughout:** every ticket transition is logged in `artifacts/<KEY>/audit.log`.

## 4. Variations
- **Epic:** `/eng-start <EPIC>` plans every story in one `epic-plan.md` and asks for one approval. The stories are then delivered one at a time on one `epic/` branch, each by a fresh developer agent so the main session stays small: implement (one unit test per AC; manual checks handed to the developer), review the story's own diff with the one code-reviewer until it passes (before the first round the story is re-read from Jira and its criteria traced to the plan) (BLOCKER and MAJOR fixed, gates green, at most 3 rounds), commit and push. A cross-story review (code-reviewer, EPIC mode), one knowledge update, the Jira comments (including "Manual test pending" per manual check) and one PR for the whole epic follow. A manual check the developer reports failed reopens its story (`manual-result`); `close` refuses while checks are open. State per story lives in the epic's `state.json` (`add-story`, `story-start`, `story-review`, `story-pass`, `story-replan`, `manual-add`, `manual-result`); the stage gate allows edits only while a story is in progress, and at wrap-up once every story has passed (to fix the epic review's findings). Each story is staged before its review, so the reviewer sees it with `git diff --cached <start SHA>`. Details: the `epic-delivery` skill.
- **Epic context:** Claude recommends `/clear` after the plan is approved, after every 5 stories (`epic.clearEveryStories`) and before the wrap-up; all state is on disk and `/eng-implement` and `/eng-review` resume from it. At wrap-up a developer agent (WRAPUP mode) fixes the epic review's findings, `epic-metrics.mjs` builds the per-story metrics table and the run timeline (every session of the epic with its agents, times, tokens and cost) from the files, and the documentation agent (EPIC-REPORT mode) writes the report, Jira drafts and PR body. `node .claude/scripts/session-metrics.mjs context <session>` shows what filled a session's context.
- **Bug:** `/eng-start` runs the `bug-analyzer` first; the fix starts from a failing regression test.
- **HIGH risk:** a Design notes section in the plan, approved with it; the reviewer's HIGH security checklist; the developer approves the plan and one human reviews the PR, as for STANDARD.
- **Small fix:** `/eng-quick` (at most 5 files; no schema, auth, money or CI changes); review, PR and CI still apply.
- **Scope changes after approval:** `revoke-plan`, revise the plan, approve again.
- **Stage order:** `eng-state` allows only these stage changes: started ⇄ planned, plan-approved → implementing, implementing → reviewing, reviewing → implementing or pr-open, pr-open → implementing or reviewing (a quick ticket goes from quick to implementing, reviewing or pr-open). Review always comes before the PR; after approval the only way back to planning is `revoke-plan`. A ticket that will not reach its PR is closed with `close --abandon "<reason>"`.
- **AI review comments on the PR:** `/eng-fix-review <PR-number>` reads the findings, verifies each against the code and fixes only the ones the developer approves. Human review and CI still apply.
- **CI fails:** Claude reads the logs (`gh pr checks`, `gh run view`), explains the cause and proposes a fix; it never re-runs or bypasses a required check to get green.

## Knowledge staleness

`node .claude/scripts/knowledge-check.mjs <project>` (or `/eng-ask <project> check`) compares `product-knowledge/<project>/knowledge.md` with the product repo's git history. It costs no tokens, prints no knowledge text and only warns.

| Signal | Meaning |
|---|---|
| Commits not recorded | Commits on the main branch since the file's `Synced:` time whose ticket key is not in its Change history, or that carry no key (hotfixes, work outside the framework). Dependency bumps (`chore(deps)`) are ignored. |
| Risky areas | Those commits touched `supabase/migrations/`, routes or auth. |
| Dead references | Paths the file cites that no longer exist; the same check runs on the repo's own `docs/knowledge.md`. |

Status: **FRESH**; **CHECK** (1 to 4 commits not recorded, or dead references in the repo's `docs/knowledge.md`); **STALE** (5 or more, a risky area, a dead reference in the product knowledge, or a commit not recorded for over 90 days). Thresholds: `framework-config.json` › `knowledge.staleness`. It shows in `/eng-doctor`, at `/eng-start` (one line when STALE; you choose to refresh or go on) and above `/eng-ask` answers. `/eng-ask <project> refresh` has the knowledge-keeper (Sonnet) read only the commits not recorded and update the affected sections; `build` (Opus) rebuilds the whole file.

## 5. Status of the integrations
Steps 1 to 12 ran end to end on a sample project registered under `repos/`, including the HIGH risk variation, and the epic flow ran end to end on a real Jira epic (SMD-1, 8 stories) five times between 22 and 29 December 2026: Jira read through MCP, typed approval, `git push`, `gh pr create` against a real GitHub remote and the project kit's CI in GitHub Actions all worked. **Not yet verified:** posting a Jira comment or transition (the test runs keep Jira read-only and leave drafts), and the AI pull request review with the Claude GitHub App installed.
