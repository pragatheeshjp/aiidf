---
name: documentation-generation
description: "Create or update documentation from the diff and the ticket: TSDoc for public APIs, README, OpenAPI, ADRs and pages under docs/ with owner and last-verified date. Use when a change alters behaviour, a contract, the schema or setup."
---

# documentation-generation

Documentation describes what is true in the code now, with a way to verify it.
1. **Find what changed** from `git -C repos/<project> diff <base>...HEAD` and `plan.md`: public functions and components, endpoints, schema, configuration, setup steps, user-visible behaviour.
2. **Update the right place:** TSDoc on public APIs (the contract and the why, not a restatement of the code); the project's `README.md` for setup and run changes; the OpenAPI spec for endpoints; `repos/<project>/docs/` for architecture and how-things-work pages; an ADR in `repos/<project>/docs/adr/` (`.claude/templates/adr-template.md`) for any lasting decision.
3. **Each `repos/<project>/docs/` page:** Owner, Last verified (today), a short body, links to related pages and to the code path (file, endpoint, table) that proves each claim. Unknowns go under "Open questions".
4. **Diagrams:** Mermaid, small, only where they explain flow or structure.
5. **Never** include secrets, tokens, production data or personal data. Do not paste large code blocks; link to the file. Do not invent behaviour.
6. Documentation inside the project's code folders follows the stage gate; `repos/<project>/docs/`, the project's `README.md` and `CLAUDE.md` can be edited freely.
Report which files you changed and any claim you could not verify.
