# Plan: {{KEY}} {{TITLE}}

Project: `repos/{{PROJECT}}` · Type: {{feature | bugfix | chore}} · Risk: {{STANDARD | HIGH}} · Source: {{Jira URL or "manual"}} · Status: {{DRAFT | APPROVED}}

## Goal
{{One or two sentences: the outcome and who benefits.}}

## Acceptance criteria
<!-- Numbered and testable. Copy the ticket's criteria, rewrite vague ones, add implied ones marked (inferred). -->
1. {{criterion}}

## Open questions
| # | Question | Why it matters | Answer | Status (OPEN / ANSWERED / ASSUMED) |
|---|---|---|---|---|

## Risk checklist
<!-- One row per trigger in .claude/config/risk.json. Any yes or unsure means HIGH. -->
| Trigger | Answer (yes / no / unsure) | Evidence |
|---|---|---|
| auth | | |
| data | | |
| contract | | |
| money | | |
| rollback | | |
| spread | | |

## Size
<!-- Split when there are more than 5 slices, or web, API and database schema change together (solution-planning skill, step 6). Parts stay in artifacts/ under this key (KEY.1, KEY.2); no new Jira issues. -->
Slices: {{n}} · Parts touched: {{web / API / database schema / jobs}} · Split recommended: {{no | yes}} · Reason: {{one line}}

{{If yes: the proposed parts, in order. One row per part.}}
| Part | Outcome a user or caller can see | Criteria covered | Depends on |
|---|---|---|---|
| {{KEY}}.1 | {{}} | AC {{n}} | none |

## Approach
{{The simplest design that meets every criterion, and why. Alternatives rejected, one line each. Link ADRs or docs/.}}

## Design notes (HIGH only)
{{technical-design skill: boundaries, data flow, schema and RLS, auth checks, failure modes, rollout. Approved with the plan.}}

## Changes
| # | Slice | File / area | Change | Criteria covered |
|---|---|---|---|---|
| 1 | S1 | `{{path relative to the project}}` ({{new | modified}}) | {{what}} | AC {{n}} |

## AC proof
<!-- One proof per AC. Unit test unless the AC needs the real database (Integration, on the project's one setup: tests/integration/README.md) or a browser journey (Manual e2e, run by the team). No other tests. -->
| AC | Proof | Detail |
|---|---|---|
| AC1 | Unit | `{{path}}` › {{test name}} |
| AC2 | Integration | `tests/integration/{{name}}.int.test.ts` › {{test name}} · setup: {{reuse | build in S1 (first integration AC)}} |
| AC3 | Manual (e2e) | {{what is checked; steps go to manual-checks.md}} |

## Data and contract changes
{{Migrations, RLS policies, API changes; or "none".}}

## Rollback
{{How to revert, and what would be lost.}}

## Out of scope
- {{item}}

## Log
<!-- Dated one-liners: decisions, Jira comments posted, degraded steps. -->

## Approval
Recorded only by `node .claude/hooks/eng-state.mjs approve-plan` after the developer approves the permission prompt. Do not mark this plan approved by editing this file.
