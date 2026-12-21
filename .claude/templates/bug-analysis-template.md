# Bug analysis: {{KEY}}

Reported: {{DATE}} · Status: {{CONFIRMED | NOT REPRODUCED | HYPOTHESIS}}

## Report
{{Steps, expected, actual, environment, versions.}}

## Reproduction
{{Failing test or exact steps; command and output.}}

## Evidence
| Source | Finding |
|---|---|
| {{log / trace / commit}} | {{}} |

## Root cause
{{One sentence.}} Proof: `{{file:line}}`, input {{}}, state {{}}.
Same pattern elsewhere: {{list or "none found"}}

## Proposed fix
{{Smallest change; risk; rollback.}}

## Regression test
{{Test that fails now and passes after the fix.}}

## Open questions
- {{}}
