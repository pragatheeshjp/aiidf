# Development workflow: Jira to GitHub

One ticket, one project, one branch, one pull request. Claude Code does the preparation and the legwork; a human makes every decision that changes scope, history or a shared system.

## 1. The flow

```mermaid
flowchart TD
  J[Jira story] --> ST["/eng-start<br>read ticket, find gaps, plan, risk level"]
  ST --> Q{{Developer answers open questions}}
  Q --> AP{{Developer approves the plan<br>tech lead for HIGH risk}}
  AP --> IM["/eng-implement<br>branch, tests first, code, verify"]
  IM --> CM{{Developer approves commits}}
  CM --> RV["/eng-review<br>code + security reviewers in parallel"]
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
| 5 | Developer reviews and approves the plan | the developer types `approve` (HIGH: `approve by <tech lead>`); `approve-prompt.mjs` records it | stage gate opens | **yes** (tech lead for HIGH) |
| 6 | Claude implements the changes | `/eng-implement`, slice by slice | path-scoped rules, format hook | approves commits |
| 7 | Claude generates unit and integration tests | Tests first in each slice | `testing` skill | |
| 8 | Testing executes the relevant test suites | Affected tests per slice, full suite at the end | `testing-agent` on request | |
| 9 | Code review of the implementation | `/eng-review` | `code-reviewer` | decides on findings |
| 10 | Additional security checks | `/eng-review`: Security section of the combined review (STANDARD) or `security-reviewer` (HIGH) | CodeQL in CI | decides on findings |
| 11 | Developer addresses identified issues | Fix loop, at most two rounds | | **yes** |
| 12 | Claude prepares the commit and pull request, with 0–3 lines for the project's `docs/knowledge.md` | `/eng-pr`, `pr-preparation` skill | `gh pr create` | **yes** (knowledge lines, push and PR) |
| 13 | GitHub Actions run CI checks | `ci.yml`, `codeql.yml` on the PR | GitHub Actions | |
| 14 | Reviewers approve the pull request | GitHub review, CODEOWNERS | branch protection | **yes** |
| 15 | Code is merged per branch protection | Squash merge | branch protection | **yes** |
| 16 | Jira is updated with implementation and testing status | `jira-update` skill: comment and transition | Atlassian MCP (write, ask) | **yes** (exact text) |
| 17 | Documentation is updated where required | In `/eng-implement` step 7 | `documentation-generation`, `documentation-agent` | reviews in the PR |

## 3. What is enforced at each point
- **Before coding:** the stage gate blocks edits under `repos/<project>/` until the plan is approved, and never lets a ticket touch another project.
- **While coding:** secret and destructive-command hooks; standards loaded per file; dependencies only if the plan names them.
- **Before the PR:** real verification output is required; open BLOCKER findings stop `/eng-pr`.
- **In GitHub:** each project carries the kit's CI workflows; required checks and human review through branch protection (`docs/branch-protection.md`).
- **Throughout:** every ticket transition is logged in `artifacts/<KEY>/audit.log`.

## 4. Variations
- **Epic:** `/eng-start <EPIC>` plans every story in one `epic-plan.md` and asks for one approval. The stories are then delivered one at a time on one `epic/` branch, each by a fresh developer agent so the main session stays small: implement, review the story's own diff until it passes (BLOCKER and MAJOR fixed, gates green, at most 3 rounds), commit and push. A cross-story review, one knowledge update and one PR for the whole epic follow. State per story lives in the epic's `state.json` (`add-story`, `story-start`, `story-review`, `story-pass`, `story-replan`); the stage gate allows edits only while a story is in progress. Details: the `epic-delivery` skill.
- **Bug:** `/eng-start` runs the `bug-analyzer` first; the fix starts from a failing regression test.
- **HIGH risk:** a design document and an architecture review before approval; two human reviewers; the tech lead approves the plan.
- **Small fix:** `/eng-quick` (at most 5 files; no schema, auth, money or CI changes); review, PR and CI still apply.
- **Scope changes after approval:** `revoke-plan`, revise the plan, approve again.
- **CI fails:** Claude reads the logs (`gh pr checks`, `gh run view`), explains the cause and proposes a fix; it never re-runs or bypasses a required check to get green.

## 5. Status of the integrations
Steps 1 to 12 (up to the prepared PR text) ran end to end on a sample project registered under `repos/`, with a manually entered requirement, including the HIGH risk variation. **Not yet verified:** reading a real Jira ticket and posting a comment (the Atlassian login has not been done), `git push` and `gh pr create` against a real remote, and the CI workflows in GitHub Actions. These are the purpose of the proof of concept.
