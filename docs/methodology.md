# Methodology: Scrum with AI-assisted engineering

**Recommendation for a team of 5 to 8:** two-week sprints, trunk-based delivery with short-lived branches, and Claude Code as an assistant inside the team's normal workflow. Developers own every change; the AI prepares, drafts, checks and reports; humans approve plans, reviews, merges and releases.

## 1. Principles
1. **Humans decide, AI prepares.** Plan approval, review, merge, release and every Jira change are human decisions.
2. **Evidence before claims.** "Done" means acceptance criteria met and real command output shown.
3. **Small slices.** One ticket, one plan, one small pull request.
4. **Risk sets the ceremony.** STANDARD work stays light; HIGH risk work gets design notes and the reviewer's security checklist; approval and human review are the same as for STANDARD.
5. **Deterministic checks are the backstop.** CI, linters, scanners and branch protection run whatever the AI says.
6. **Write decisions down.** ADRs and `docs/` are updated in the same pull request.

## 2. Roles (people often hold more than one in a small team)
| Role | Responsibility around AI |
|---|---|
| Product owner | Writes stories with acceptance criteria; answers the open questions `/eng-start` raises; accepts the result |
| Developer | Drives the `/eng-*` commands, approves the plan, reads every diff, owns the pull request |
| Tech lead | Owns the standards and `.claude/`; decides on architecture and security findings |
| Reviewer | Reviews the PR as usual, using the AI review reports as input, not as a verdict |

## 3. Definitions
**Ready** (a story can enter a sprint): clear goal and acceptance criteria; open questions answered or listed; dependencies known; sized; risk level known; no production access needed.
**Done:** every criterion met with evidence; one proof per criterion (a unit test written first, or a manual check the team ran and reported), a failing test first for every bug, all green; review findings resolved; CI green; merged by a human; Jira updated; docs and ADRs current.

## 4. Claude Code in each sprint activity

| Activity | What the team does | How Claude Code helps | Output |
|---|---|---|---|
| **Backlog refinement** | Discusses upcoming stories | `requirement-analyst` or `/eng-start` on a story: testable criteria, gaps, questions for the product owner | Sharper stories, fewer surprises |
| **Sprint planning** | Commits to scope | `/eng-start` gives a plan and a risk level per story; HIGH risk stories are visible early | Plans, risk mix, sizing input |
| **Daily scrum** | Syncs briefly | `/eng-status` gives stage, approvals and blockers per ticket | Facts instead of recollection |
| **Development** | Developer approves the plan and steers | `/eng-implement`: tests first, standards applied per file, verification with real output | Code, tests, evidence |
| **Code review** | Human review per risk level | `/eng-review`: code and security reviewers in parallel, findings with evidence | Review reports, faster human review |
| **Pull request and CI** | Author opens, reviewers approve | `/eng-pr` writes the description with evidence and gate status; CI runs | A reviewable PR |
| **Sprint review** | Demos to stakeholders | Artifacts show criteria met; docs kept current by `documentation-generation` | Demo evidence |
| **Release** | Tech lead decides | `release-agent`: readiness, version proposal, release notes | Release notes, go/no-go input |
| **Retrospective** | Improves the process | Review-finding trends, plan revocations, friction with the framework; fixes go into rules and skills | Framework changes via PR |
| **Bugs and hotfixes** | Prioritises | `bug-analyzer` finds the root cause; fix starts from a failing regression test; hotfix branch from the last tag | Root-caused fixes |

## 5. Working agreements
- Use AI for analysis, plans, tests, reviews, root-cause work, documentation and release notes. Do not use it to make product decisions, approve its own work, handle production data or bypass a failed check.
- Treat output as a colleague's draft: read every diff; ask why, not only whether.
- One ticket per session; start a new session for a new ticket.
- When the AI is blocked by a guardrail, decide as a human. When it is wrong repeatedly, fix the rule or skill: `/eng-pr` runs the learning step on its own when a ticket had a hook block, a major finding, extra fix rounds or a repeated finding, and proposes the change.
- New developers read the handbook, run the smoke test, and pair on their first ticket.

## 6. Metrics to look at in the retrospective
Lead time per ticket; PR size and review time; escaped defects; share of findings caught by AI review, human review and CI; rework after review; manual checks failed by the team; plan revocations. Speed is never read without the quality numbers beside it, and the numbers are for improving the process, not ranking people.

**AI cost and effort, from the transcripts** (`session-metrics.mjs context <session>` also splits a session's context by source; `epic-metrics.mjs <EPIC>` gives the per-story table and the run timeline of sessions and agents): `/eng-pr` prints the ticket's usage line (`node .claude/scripts/session-metrics.mjs ticket <KEY>`), and the SessionEnd hook saves every session's report to `artifacts/metrics/sessions.jsonl`, so the figures survive after Claude Code deletes old transcripts (about 30 days by default). Each developer notes cost at API prices, peak context and review rounds next to the ticket; `session-metrics.mjs summary` gives the totals per ticket and per month. Figures always come from the transcripts, never from the model's own estimate. In the retrospective look at the average per STANDARD and HIGH ticket and at repeated review findings; a rising cost usually means sessions spanning several tickets, a repeated finding means a missing rule (`/eng-learn`).

## 7. Rollout roadmap
| Phase | When | What | Exit condition |
|---|---|---|---|
| **1. Pilot** | 1 sprint, 2 developers | Workspace cloned, first project registered under `repos/`; Jira and GitHub connected; one real story through the full flow (the proof of concept); branch protection and CI on | A story merged through the flow; friction list |
| **2. Whole team** | Next sprint | Everyone set up (handbook §1); pairing on first tickets; reviewer agents on every PR; quick path in use | Each developer has shipped a ticket through the flow |
| **3. Tune** | Sprints 3 to 4 | Adjust rules, risk triggers and quick-path limits from the retrospectives; review which manual checks recur and are worth automating later; baseline the metrics | Framework changes are small and infrequent |
| **4. Later, if the team grows or people work outside the workspace** | When needed | Package commands, agents and skills as a private plugin; managed settings and telemetry (`docs/integrations.md` §5 and §8) | Projects need the framework without the workspace |
