---
name: solution-planning
description: "Turn a ticket into a reviewable plan: testable acceptance criteria, open questions, the risk checklist, approach, file-level changes, the proof for each criterion and rollback. Use when writing or revising plan.md."
---

# solution-planning

Fill `.claude/templates/plan-template.md` as `artifacts/<KEY>/plan.md` for the ticket's project. Read-only on `repos/<project>/` code; never plan changes in another project.
1. **Goal and criteria.** State the outcome in one or two sentences. Copy the ticket's acceptance criteria, rewrite each so a test could pass or fail it, number them AC1, AC2..., and add implied ones marked `(inferred)` (error cases, permissions, empty states).
2. **Open questions.** Look for missing data rules, unclear roles, undefined error behaviour, limits, UI states, migration needs, and conflicts with existing behaviour in the code or `repos/<project>/docs/`. Ask only what blocks a decision; give each a "why it matters". Never invent a requirement: unknown means a question.
3. **Risk checklist.** Answer every trigger in `.claude/config/risk.json` with evidence (file paths, ticket quotes). Thin evidence means `unsure`, which counts as HIGH. Do not compute anything else.
4. **Approach.** The simplest design that meets every criterion; reuse existing modules and patterns (search first, read only what is needed); name rejected alternatives in one line each.
5. **Changes.** Real files and areas (verify they exist; mark new files), each tied to the criteria it serves, grouped into slices (S1, S2...) that can be reviewed alone.
6. **Size.** Fill the plan's Size section: the number of slices and the parts touched. Recommend a split when there are more than 5 slices, or web, API and database schema all change. To split:
   - cut by outcome a user or caller can see working ("list invoices", "export invoices"), not by layer (never "frontend part" / "backend part");
   - each part ships, is tested and can be reverted on its own; a schema change goes in the first part that needs it, additive only;
   - every acceptance criterion belongs to exactly one part; list the order and what each part depends on;
   - aim for 2 to 4 parts, keyed under the original ticket: `<KEY>.1`, `<KEY>.2` (they live in artifacts only; Jira keeps the one ticket). Then plan only part 1 in detail; the rest stay one row each.
   A big but tightly coupled change that cannot be cut this way stays one ticket: say why in one line.
7. **AC proof.** Each criterion gets exactly one proof: a unit test; an integration test only when it cannot be proven without the real database (RLS both ways, constraints, a migration, a route against the database); or a manual e2e check for a browser journey (say what it verifies). No other tests. Integration: read `repos/<project>/tests/integration/README.md`; if it exists, write "reuse"; if not, add the slice "Build integration test setup" (what it adds: Supabase local, `test:integration`, reset and seed helpers; needs Docker), once per project. Bug fixes start with a failing regression unit test. HIGH: fill Design notes (`technical-design` skill).
8. **Data, contract, rollback.** Migrations (additive first, RLS on every table), API changes and compatibility, and how to revert.
Keep the plan under about 150 lines. Cite the files you inspected.
