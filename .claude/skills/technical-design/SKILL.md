---
name: technical-design
description: Write a technical design for a HIGH risk or structurally new change: options and decision, components and boundaries, data flow, API and schema changes, failure modes, test strategy, rollout. Use before approving a HIGH risk plan or adding a module.
---

# technical-design

Output: `artifacts/<KEY>/design.md` from `.claude/templates/design-template.md`. Read-only on `repos/<project>/` code.
1. **Inputs:** the ticket's `plan.md`, the code of the affected area (search first), the standards in `.claude/rules/`, existing decisions in `repos/<project>/docs/adr/`.
2. **Options:** two or three real alternatives including the smallest change. For each: how it works, cost, risks, what it makes harder later. Recommend one in two sentences.
3. **Boundaries:** components and what each owns; dependency direction inward only (transport → domain → infrastructure); one owner per piece of data. Prefer a modular monolith with clear module boundaries; do not add components "for later".
4. **Design:** data flow including failure paths, API contract (request, response, errors), schema and RLS changes, authn/authz checks, validation, logging, failure modes (timeouts, retries, idempotency, partial failure), performance assumptions.
5. **Test strategy:** which level covers which acceptance criterion; what needs a real database; what needs e2e.
6. **Security and privacy:** data classification, access control, new inputs, secrets, abuse cases.
7. **Rollout and rollback:** migration order (expand, migrate, contract), flag if needed, how to revert.
8. **Lasting decisions** become an ADR in `repos/<project>/docs/adr/` from `.claude/templates/adr-template.md` (written during implementation, proposed here).
Keep it under about 150 lines. Unknowns become open questions, not assumptions.
