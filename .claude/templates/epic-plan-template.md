# Epic plan: {{EPIC}} {{TITLE}}

Project: `repos/{{PROJECT}}` · Source: {{Jira URL or "manual"}} · Epic risk: {{STANDARD | HIGH (highest story)}} · Status: {{DRAFT | APPROVED}}

## Goal
{{What the epic delivers, in two or three sentences.}}

## Stories in delivery order
| # | Story | Title | Risk | Depends on | Size (slices) | Split? |
|---|---|---|---|---|---|---|
| 1 | {{KEY}} | {{title}} | {{STANDARD/HIGH}} | none | {{n}} | {{no / yes: parts KEY.1, KEY.2}} |

## Shared design
{{Decisions every story relies on: structure, naming, shared modules, data model changes and in which story they land. Link ADRs.}}

## Open questions
| # | Question | Why it matters | Recommended answer | Answer |
|---|---|---|---|---|

## Story plans
<!-- One section per story, in delivery order. Keep each short: the developer agent reads only its own section plus Shared design. -->

### {{KEY}}: {{title}}
- **Acceptance criteria:** AC1 ..., AC2 ... (each testable)
- **Risk checklist:** auth / data / contract / money / rollback / spread: {{yes/no/unsure + evidence}}
- **Changes (slices):** S1 `path` (new/modified): what · AC n
- **AC proof:** per AC, Unit (`path` › test), Integration (only when the AC needs the real database; `tests/integration/…` › test; setup reused, or built by the first story that needs it) or Manual (e2e: what is checked); no other tests
- **Design notes (HIGH):** boundaries, data and RLS, auth, failure modes, rollout
- **Rollback:** {{one line (STANDARD) or steps (HIGH)}}

## Manual checks
| Id | Story | AC | Kind | What is checked |
|---|---|---|---|---|

## Out of scope
## Log
## Approval
