# Agent architecture

Eleven specialised agents in `.claude/agents/`. Each runs in its own context window, takes a small input, writes one file under `artifacts/<KEY>/` and replies with a short summary. None of them can approve a plan, change ticket state, write to Jira, commit, merge or release.

## 1. Roster

| Agent | Responsibility | Called by | Model | Tools | Skills |
|---|---|---|---|---|---|
| **planner** | Acceptance criteria, open questions, risk checklist, plan | `/eng-start` | opus | Read, Glob, Grep, Write | solution-planning |
| **code-reviewer** | Diff review for correctness, tests, standards | `/eng-review` | opus | Read, Glob, Grep, Bash, Write | team-code-review |
| **security-reviewer** | Security review with exploit reasoning | `/eng-review`, HIGH risk | opus | Read, Glob, Grep, Bash, Write | (own checklist) |
| **bug-analyzer** | Reproduce, root cause, fix proposal, regression test | `/eng-start` on bugfix tickets | opus | Read, Glob, Grep, Bash, Write | bug-fixing |
| **testing-agent** | Test-first, verification, regression tests, failure analysis | on request, large slices | sonnet | Read, Glob, Grep, Write, Edit, Bash | testing |
| architecture-reviewer | Design and architecture review | `/eng-start`, `/eng-review` for HIGH risk | opus | Read, Glob, Grep, Bash, Write | technical-design |
| developer | Implements one large, independent slice | on request from `/eng-implement` | sonnet | Read, Glob, Grep, Write, Edit, Bash | testing |
| requirement-analyst | Refines an unclear story before planning | backlog refinement | sonnet | Read, Glob, Grep, Write | solution-planning |
| documentation-agent | TSDoc, README, OpenAPI, ADRs, `docs/` | on request | sonnet | Read, Glob, Grep, Bash, Write, Edit | documentation-generation |
| release-agent | Release readiness, version proposal, release notes | before a release | sonnet | Read, Glob, Grep, Bash, Write | pr-preparation |
| knowledge-keeper | Builds, updates and answers from `product-knowledge/<project>/knowledge.md`; the only agent that may open it | `/eng-ask`, `/eng-pr` | opus for BUILD, sonnet for UPDATE and ASK | Read, Glob, Grep, Bash, Write, Edit | (own steps) |

The first five are the daily flow. The other five cover the remaining roles (Architecture, Development, Requirement Analyst, Documentation, Release) and are called when the work needs them.

**Independent or subagent?** All eleven are subagents: a command in the main session calls them, or a developer asks for one by name ("use the bug-analyzer on PROJ-12"). None runs unattended. Day-to-day implementation happens in the main session, where the developer can watch and steer; the `developer` agent is for a large slice that does not need steering.

## 2. Inputs, outputs and context

| Agent | Needs as input | Must produce | Context it loads |
|---|---|---|---|
| planner | Ticket key, project, type, verbatim ticket text; bug analysis for bugs | `plan.md` from the template; reply with counts and the biggest risk | `docs/` for the area and only the code the plan touches |
| code-reviewer | Ticket key, project, base branch | `review.md`: severity counts, findings with `file:line`, quoted code, concrete failure and fix; what was not checked | The diff, the plan, the files the diff touches |
| security-reviewer | Ticket key, project, base branch | `security-review.md`: severity, location, exploit scenario, fix; never a secret value | The diff and each input's path from entry point to sink |
| bug-analyzer | Ticket key, project, the report (steps, expected, actual, logs, versions) | `bug-analysis.md`: reproduction, evidence, one-sentence root cause with proof, minimal fix, regression test; or "not reproduced" plus what is missing | The failing path, recent changes to it |
| testing-agent | Ticket key, project, mode (TEST-FIRST, VERIFY, REGRESSION) | Tests; `test-evidence.md` with commands, real results, coverage on changed lines, classified failures | Acceptance criteria and the units under test |
| architecture-reviewer | Ticket key, project, mode (DESIGN or REVIEW), base branch for a diff | `design.md` or `architecture-review.md` | Plan or diff, surrounding modules, the project's ADRs |
| developer | Ticket key, project, the slice of the approved plan | Code for the slice, real lint/typecheck/test output, a list of files changed | One slice and the files it touches |
| requirement-analyst | Ticket key, project, verbatim ticket text, type | `requirements.md`: goal, criteria, open questions, conflicts with existing behaviour | Ticket, `docs/`, a light skim of the code |
| documentation-agent | Ticket key, project, base branch | Updated docs; list of files changed and unverifiable claims | The diff, the plan, existing docs |
| release-agent | Project, last tag, tickets included | `readiness.md`, proposed version, `release-notes.md` | Commits since the tag, CI and review status |
| knowledge-keeper | Mode (BUILD, UPDATE, ASK), project; a question or a ticket key | `product-knowledge/<project>/knowledge.md` (BUILD, UPDATE); a short answer (ASK) | The knowledge file; the repo's CLAUDE.md, docs and code (BUILD); the ticket's artifacts and diff (UPDATE) |

Agents receive only the key, the project and a few parameters; they read artifacts and code themselves, and reply in about fifteen lines. The main session reads an artifact only when it needs to decide something from it. That keeps the main context small.

## 3. Permissions

| Capability | Who | Enforced by |
|---|---|---|
| Change code under `repos/<project>/` | Main session, developer, testing-agent, documentation-agent | Stage gate: the active ticket's project only, with an approved plan or quick mode within limits |
| Write reports under `artifacts/<KEY>/` | All agents | Allow rule; ticket state files are protected |
| Run read-only git, tests and lint | Reviewers, analysts, release-agent | Permission rules; destructive commands blocked by hook |
| Approve a plan, grant quick mode, close a ticket | Humans only | Approval and quick mode: the developer types `approve`, recorded by a hook on the message; Claude is blocked from running them; close: "ask" permission |
| Commit, push, open a PR, write to Jira | Main session only, after the developer approves | "Ask" permissions |
| Merge, tag, release, deploy | Humans only | Deny rules and hook |
Reviewers are read-only by instruction and permission rules, not by tool restriction (they need Bash for git and Write for their report). **UNVERIFIED:** that an explicit `tools:` list also keeps MCP tools away from an agent.

## 4. Sequential and parallel work

```mermaid
flowchart LR
  S["/eng-start"] --> BA[bug-analyzer<br>bugfix only] --> PL[planner]
  S --> PL
  PL --> AR1[architecture-reviewer<br>HIGH risk only] --> AP{{Developer approves plan}}
  PL --> AP
  AP --> IM["/eng-implement<br>main session, test-first"]
  IM --> RV["/eng-review"]
  subgraph PAR [in parallel, read-only]
    CR[code-reviewer]
    SR[security-reviewer]
    AR2[architecture-reviewer<br>HIGH risk only]
  end
  RV --> PAR --> FX[fix findings<br>max 2 rounds] --> PR["/eng-pr"]
  PR --> CI[CI + human review] --> MG{{Human merges}}
```
- **Sequential,** because each step needs the previous output: bug analysis → plan → approval → implementation → review → PR → CI and human review → merge.
- **Parallel:** the reviewers. They read the same diff and write different files.
- **Never parallel:** two things that edit the same files; two active tickets in one workspace copy.
- **Commands:** agents run from the workspace root and must use the relative forms (`git -C repos/<project> ...`, `cd repos/<project> && npm ...`). In testing, background agents that used an absolute path or `cd` before git had those commands refused; the agent files now say so explicitly.
- **Disagreement** between reviewers is shown side by side; the developer decides.
- **Failure:** an agent that cannot do its job says so with `[DEGRADED:...]` and names what is missing; it does not guess.

## 5. Tested
All eleven are discovered by Claude Code. Live runs: planner (via `/eng-start`); architecture-reviewer (plan review for a HIGH risk ticket, and in `/eng-review`); code-reviewer and security-reviewer (via `/eng-review`, and on a branch with five planted defects, all found with evidence). Not yet run live: bug-analyzer, testing-agent, developer, requirement-analyst, documentation-agent, release-agent.

## 6. Adding or changing an agent
One file per agent; `name` equals the file name; set `model`, `tools`, `maxTurns`, `skills`; state input, output and limits; put long procedures in a skill. Run `node .claude/validation/check-framework.mjs`, then a headless test with a realistic task and one it should refuse. Update this page in the same pull request.
