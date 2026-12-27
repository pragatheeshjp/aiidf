# Test evidence: {{KEY}}

Risk: {{LEVEL}} · Date: {{DATE}}

| Check | Command | Result (real output summary) |
|---|---|---|
| Lint | `{{}}` | {{}} |
| Typecheck | `{{}}` | {{}} |
| Unit suite | `{{}}` | {{passed/failed counts}} |
| Integration (local, if any) | `pnpm test:integration` | {{passed/failed counts, or "none"}} |
| Build | `{{}}` | {{}} |
| CI | {{run link or id}} | {{green / red / not run yet}} |

## Acceptance criteria to proof
| AC | Proof (Unit or Integration: file › test, or Manual: check id) | Status (passed / failing / pending from the developer) |
|---|---|---|

## Manual checks (run by the team)
| Id | AC | Kind (e2e, or integration not run locally) | Steps in | Status |
|---|---|---|---|---|

## Existing tests changed
{{none, or each test and the AC that deliberately changed that behaviour}}

## Failures analysed
| Test | Class (product bug, test bug, environment, flaky) | Evidence |
|---|---|---|

## Not run
- {{check and reason}}
