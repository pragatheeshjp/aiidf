## What and why
{{One paragraph. Link: {{Jira URL}}}}

## Changes
- {{change}}

## How it was tested
| Check | Command | Result |
|---|---|---|
| Lint / typecheck / build | `{{}}` | {{real result}} |
| Unit suite | `{{}}` | {{passed/failed counts}} |
| CI | {{run}} | {{green / red}} |

| AC | Proof (Unit: file › test, or Manual: check id) |
|---|---|

## Manual checks (pending from the team before this PR is marked ready)
- [ ] {{id}} ({{integration / e2e}}): {{title}}. Steps: `artifacts/{{KEY}}/manual-checks.md`

## Risk and gates
Risk level: {{LEVEL}} · Gates: {{each met / unmet / not yet run: CI, AI review, human review, manual checks}}

## Data, contract and rollout
{{Migrations, API changes, flags; or "none".}} Rollback: {{how}}

## Project knowledge
{{Lines added to docs/knowledge.md, or "none".}}

## Reviewer focus
1. {{where to look first and why}}

## Checklist
- [ ] Every AC has its proof  - [ ] Manual checks run and ticked  - [ ] No existing test weakened  - [ ] No secrets or debug code  - [ ] Docs updated
