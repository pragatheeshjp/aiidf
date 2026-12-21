# Design: {{KEY}} {{TITLE}}

Risk: {{LEVEL}} · Status: {{DRAFT | REVIEWED}}

## Context and goal
{{What problem, for whom, and the constraints.}}

## Options
| Option | How it works | Cost / risk | Harder later |
|---|---|---|---|
| A (recommended) | {{}} | {{}} | {{}} |
| B | {{}} | {{}} | {{}} |

**Decision:** {{A, and why in two sentences.}}

## Design
- **Components and responsibilities:** {{route, controller, service, repository, web components}}
- **Data flow:** {{request path, including failure paths}}
- **API contract:** {{request, response, status codes, error shape}}
- **Data / RLS:** {{tables, columns, policies, migrations}}
- **Security:** {{authn/authz, validation, secrets, abuse cases}}
- **Failure modes:** {{timeouts, retries, idempotency, partial failure}}

## Test strategy
| Acceptance criterion | Level | Notes |
|---|---|---|

## Rollout and rollback
{{Migration order, flag, revert steps.}}

## Open questions
- {{}}
