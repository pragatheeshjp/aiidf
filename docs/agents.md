# Agent architecture

Eight specialised agents in `.claude/agents/`. Each runs in its own context window, takes a small input, writes one file under `artifacts/<KEY>/` and replies with a short summary. None of them can approve a plan, change ticket state, write to Jira, commit, merge or release.

## 1. Roster

| Agent | Responsibility | Called by | Model | Tools | Skills |
|---|---|---|---|---|---|
| **planner** | Acceptance criteria, open questions, risk checklist, plan | `/eng-start` | opus | Read, Glob, Grep, Write | solution-planning, technical-design |
| **code-reviewer** | The one reviewer: Jira traceability, AC proof, correctness, security (HIGH checklist for HIGH risk); EPIC mode at the epic wrap-up | `/eng-review`, epic story loop | opus | Read, Glob, Grep, Bash, Write | team-code-review, stack-patterns |
| **bug-analyzer** | Reproduce, root cause, fix proposal, regression test | `/eng-start` on bugfix tickets | opus | Read, Glob, Grep, Bash, Write | bug-fixing |
| developer | Implements a large slice, or a whole epic story (STORY mode): one unit test per AC, manual checks for the team | `/eng-implement`, epic story loop | sonnet | Read, Glob, Grep, Write, Edit, Bash | testing, stack-patterns |
| requirement-analyst | Refines an unclear story before planning | backlog refinement | sonnet | Read, Glob, Grep, Write | solution-planning |
| documentation-agent | TSDoc, README, OpenAPI, ADRs, `docs/`; EPIC-REPORT mode: an epic's report, Jira drafts and PR body | on request; epic wrap-up | sonnet | Read, Glob, Grep, Bash, Write, Edit | documentation-generation, jira-update |
| release-agent | Release readiness, version proposal, release notes | before a release | sonnet | Read, Glob, Grep, Bash, Write | pr-preparation |
| knowledge-keeper | Builds, updates, refreshes and answers from `product-knowledge/<project>/knowledge.md`; the only agent that may open it | `/eng-ask`, `/eng-pr` | opus for BUILD, sonnet for UPDATE, REFRESH and ASK | Read, Glob, Grep, Bash, Write, Edit | (own steps) |

planner, code-reviewer, bug-analyzer and developer are the daily flow. The others cover the remaining roles (Requirement Analyst, Documentation, Release, product knowledge) and are called when the work needs them. Testing has no agent: each AC gets one unit test written with the code, or a manual check the team runs.

**Independent or subagent?** All eight are subagents: a command in the main session calls them, or a developer asks for one by name ("use the bug-analyzer on PROJ-12"). None runs unattended. Day-to-day implementation happens in the main session, where the developer can watch and steer; the `developer` agent is for a large slice that does not need steering.

## 2. Inputs, outputs and context

| Agent | Needs as input | Must produce | Context it loads |
|---|---|---|---|
| planner | Ticket key, project, type, verbatim ticket text; bug analysis for bugs | `plan.md` from the template; reply with counts and the biggest risk | `docs/` for the area and only the code the plan touches |
| code-reviewer | Key, project, base (branch or story start SHA), risk level, mode (STORY or EPIC) | `review.md` (EPIC: `epic-review.md`): severity counts, Jira traceability table (J criterion → plan AC → proof), AC proof check, findings with `file:line`, quoted code, concrete failure (security: exploit scenario) and fix; what was not checked | The diff, the plan, `jira-ac-review.md` (Jira re-read by the main session), the files the diff touches |
| bug-analyzer | Ticket key, project, the report (steps, expected, actual, logs, versions) | `bug-analysis.md`: reproduction, evidence, one-sentence root cause with proof, minimal fix, regression test; or "not reproduced" plus what is missing | The failing path, recent changes to it |
| developer | Ticket key, project, the slice of the approved plan (STORY mode: epic and story key) | Code and one test per AC (unit; integration on the one setup only when the AC needs the real database), manual checks written for browser journeys, real lint/typecheck/unit/build (and integration) output, files changed | One slice and the files it touches |
| requirement-analyst | Ticket key, project, verbatim ticket text, type | `requirements.md`: goal, criteria, open questions, conflicts with existing behaviour | Ticket, `docs/`, a light skim of the code |
| documentation-agent | Ticket key, project, base branch (EPIC-REPORT: epic key, project) | Updated docs; list of files changed and unverifiable claims (EPIC-REPORT: `epic-report.md`, Jira drafts, `pr.md`) | The diff, the plan, existing docs |
| release-agent | Project, last tag, tickets included | `readiness.md`, proposed version, `release-notes.md` | Commits since the tag, CI and review status |
| knowledge-keeper | Mode (BUILD, UPDATE, ASK), project; a question or a ticket key | `product-knowledge/<project>/knowledge.md` (BUILD, UPDATE); a short answer (ASK) | The knowledge file; the repo's CLAUDE.md, docs and code (BUILD); the ticket's artifacts and diff (UPDATE) |

Agents receive only the key, the project and a few parameters; they read artifacts and code themselves, and reply in about fifteen lines. The main session reads an artifact only when it needs to decide something from it. That keeps the main context small.

## 3. Permissions

| Capability | Who | Enforced by |
|---|---|---|
| Change code under `repos/<project>/` | Main session, developer, documentation-agent | Stage gate: the active ticket's project only, with an approved plan or quick mode within limits |
| Write reports under `artifacts/<KEY>/` | All agents | Allow rule; ticket state files are protected |
| Run read-only git, tests and lint | Reviewers, analysts, release-agent | Permission rules; destructive commands blocked by hook |
| Approve a plan, grant quick mode, close a ticket | Humans only | Approval: the developer types `approve` (quick mode: `approve quick <KEY>`), recorded by a hook on the message; Claude is blocked from running them; close: "ask" permission |
| Commit, push, open a PR | Main session only, after the developer approves | "Ask" permissions |
| Jira: comment or status change | Main session only, after an approved draft | `jira-guard.mjs` (needs `jira-draft.md`) and "ask" permissions |
| Jira: create, edit, link, delete, worklog | Nobody | `jira-guard.mjs` on every Atlassian server name, plus deny rules |
| Record a manual check result | Main session, only from the developer's report | `manual-result` is an "ask" permission and needs `--by` |
| Merge, tag, release, deploy | Humans only | Deny rules and hook |
planner, requirement-analyst, code-reviewer, bug-analyzer and release-agent can use Edit and Write only under `artifacts/` (`protect-files.mjs`, by `agent_type`). Their Bash use is still limited by instruction and permission rules only (they need it for git and tests), so it is not a full read-only guarantee. **UNVERIFIED:** that an explicit `tools:` list also keeps MCP tools away from an agent.

## 4. Sequential and parallel work

```mermaid
flowchart LR
  S["/eng-start"] --> BA[bug-analyzer<br>bugfix only] --> PL[planner]
  S --> PL
  PL --> AP{{Developer approves plan}}
  AP --> IM["/eng-implement<br>one unit test per AC first"]
  IM --> MC[manual checks<br>pending from the developer]
  IM --> RV["/eng-review"] --> CR[code-reviewer<br>read-only] --> FX[fix findings<br>max 2 rounds] --> PR["/eng-pr"]
  PR --> CI[CI + human review] --> MG{{Human merges}}
```
- **Sequential,** because each step needs the previous output: bug analysis → plan → approval → implementation → review → PR → CI and human review → merge.
- **Parallel:** nothing by default. There is one reviewer per ticket or story; manual checks run by the team in parallel with the flow and block only the PR being marked ready.
- **Never parallel:** two things that edit the same files; two active tickets in one workspace copy.
- **Commands:** agents run from the workspace root and must use the relative forms (`git -C repos/<project> ...`, `cd repos/<project> && npm ...`). In testing, background agents that used an absolute path or `cd` before git had those commands refused; the agent files now say so explicitly.
- **Disagreement** with a review finding is shown side by side with the evidence; the developer decides.
- **Failure:** an agent that cannot do its job says so with `[DEGRADED:...]` and names what is missing; it does not guess.

## 5. Tested
Live runs: planner, developer (STORY mode) and knowledge-keeper in the CLI, VS Code and epic test runs; code-reviewer in all of them (before 2.3.0 alongside separate security and architecture reviewers, merged into it in 2.3.0 and not yet re-run in that form). Not yet run live: bug-analyzer, requirement-analyst, documentation-agent, release-agent.

## 6. Adding or changing an agent
One file per agent; `name` equals the file name; set `model`, `tools`, `maxTurns`, `skills`; state input, output and limits; put long procedures in a skill. Run `node .claude/validation/check-framework.mjs`, then a headless test with a realistic task and one it should refuse. Update this page in the same pull request.
