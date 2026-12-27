---
name: testing
description: Prove each acceptance criterion with one unit test (test first), or record it as a manual integration or end-to-end check for the team; run the unit suite before each commit. Use when adding or changing behaviour, fixing a bug, or verifying a branch.
---

# testing

The testing standard loads from `.claude/rules/testing.md` when you open a test file; follow it.
1. **Map criteria to proof.** For each AC in the plan's AC → proof table: **Unit** (file › test name) or **Manual** (integration or e2e). Manual only when the AC truly needs a real database, API or browser (RLS both ways, a login journey, a page flow); everything else is a unit test.
2. **Unit test first.** Write the AC's test, run it and show it failing for the right reason, then implement. Named by behaviour, Arrange-Act-Assert, deterministic, mocks only at boundaries; components through React Testing Library by role and label. One test per AC; no extra cases beyond what the AC states.
3. **Manual check.** Write it into `artifacts/<KEY>/manual-checks.md` (epic: `artifacts/<EPIC>/manual-checks.md`): id, story, AC, kind (integration or e2e), preconditions (data, user, environment), numbered steps, expected result. Record it: `node .claude/hooks/eng-state.mjs manual-add <STORY|KEY> --kind integration|e2e --ac <AC> --title "<what is checked>"`. Do not write an integration or Playwright test for it.
4. **Hand it over.** Tell the developer in one line per check: *"Manual check pending from you: <id> (<kind>) <title>, steps in <file>."* Draft the Jira comment for the ticket with the `jira-update` skill: *"Manual test pending: <AC text> needs an <integration/end-to-end> test and will be tested manually. Steps: ... Expected: ... Status: pending from the developer."*
5. **Results.** Only the developer reports a result. Record it with `manual-result <id> --pass|--fail --by "<who ran it>" [--note "<what happened>"]` (a prompt asks). A failed check reopens its story for a fix.
6. **Run.** The AC tests while iterating; the whole unit suite, lint, typecheck and build before each commit. Report the exact commands and real results.
7. **Failures.** Classify each as product bug, test bug, environment or flaky, with evidence. Never weaken, skip or delete a failing test to get green; fix the cause or ask. Test data is dummy data only.
