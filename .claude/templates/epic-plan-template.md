# Epic plan: {{EPIC}} {{TITLE}}

Project: `repos/{{PROJECT}}` · Source: {{Jira URL or "manual"}} · Epic risk: {{STANDARD | HIGH (highest story)}} · Status: {{DRAFT | APPROVED}}

## Goal
{{What the epic delivers, in two or three sentences.}}

## Stories in delivery order
| # | Story | Title | Risk | Depends on | Size (slices) | Split? |
|---|---|---|---|---|---|---|
| 1 | {{KEY}} | {{title}} | {{STANDARD/HIGH}} | none | {{n}} | {{no / yes: parts}} |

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
- **Tests:** which test proves each AC; levels required by the risk
- **Rollback:** {{one line (STANDARD) or steps (HIGH)}}

## Out of scope
## Log
## Approval
