## What and why
{{One paragraph. Link: {{Jira URL}}}}

## Changes
- {{change}}

## How it was tested
| Check | Command | Result |
|---|---|---|
| Lint / typecheck / build | `{{}}` | {{real result}} |
| Unit tests | `{{}}` | {{passed/failed, coverage on changed lines}} |
| Integration / e2e | `{{}}` | {{or "not required for this risk level"}} |

## Risk and gates
Risk level: {{LEVEL}} · Gates: {{each met / unmet / not yet run, e.g. CI, human review, security review}}

## Data, contract and rollout
{{Migrations, API changes, flags; or "none".}} Rollback: {{how}}

## Project knowledge
{{Lines added to docs/knowledge.md, or "none".}}

## Reviewer focus
1. {{where to look first and why}}

## Checklist
- [ ] Acceptance criteria met  - [ ] Tests added/updated  - [ ] No secrets or debug code  - [ ] Docs updated
