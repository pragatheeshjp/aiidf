---
name: technical-design
description: "Write the design notes for a HIGH risk or structurally new change: options and decision, components and boundaries, data flow, API and schema changes, failure modes, AC proof, rollout. Use when planning a HIGH risk ticket or story, or adding a module."
---

# technical-design

Output: the plan's **Design notes** section (epic: the story's section of the epic plan), approved with the plan; a separate `artifacts/<KEY>/design.md` from `.claude/templates/design-template.md` only when the developer asks for one. Read-only on `repos/<project>/` code.
1. **Inputs:** the ticket's `plan.md`, the code of the affected area (search first), the standards in `.claude/rules/`, existing decisions in `repos/<project>/docs/adr/`.
2. **Options:** two or three real alternatives including the smallest change. For each: how it works, cost, risks, what it makes harder later. Recommend one in two sentences.
3. **Boundaries:** components and what each owns; dependency direction inward only (transport → domain → infrastructure); one owner per piece of data. Prefer a modular monolith with clear module boundaries; do not add components "for later".
4. **Design:** data flow including failure paths, API contract (request, response, errors), schema and RLS changes, authn/authz checks, validation, logging, failure modes (timeouts, retries, idempotency, partial failure), performance assumptions.
5. **AC proof:** which criterion is a unit test, which an integration test (needs the real database; on the one setup) and which a manual e2e check (browser journey).
6. **Security and privacy:** data classification, access control, new inputs, secrets, abuse cases.
7. **Rollout and rollback:** migration order (expand, migrate, contract), flag if needed, how to revert.
8. **Lasting decisions** become an ADR in `repos/<project>/docs/adr/` from `.claude/templates/adr-template.md` (written during implementation, proposed here).
Keep it under about 150 lines. Unknowns become open questions, not assumptions.
