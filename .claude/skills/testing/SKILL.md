---
name: testing
description: Prove each acceptance criterion with one unit test (test first), an integration test on the project's one integration setup when the AC demands it, or a manual end-to-end check for the team; run the suites before each commit. Use when adding or changing behaviour, fixing a bug, or verifying a branch.
---

# testing

The testing standard loads from `.claude/rules/testing.md` when you open a test file; follow it.
1. **Map criteria to proof.** For each AC in the plan's AC → proof table: **Unit** (file › test name), **Integration** (only when the AC needs a real database or real route plus database: RLS both ways, constraints, a migration), or **Manual** (e2e: a browser journey). Everything else is a unit test.
2. **Integration setup.** Read `repos/<project>/tests/integration/README.md`. It exists: use its start, reset, seed and helpers; add only test files under `tests/integration/`. It does not exist and the plan has the "Build integration test setup" step: build it once (Supabase local, `test:integration` script, reset and seed helper, one example test; `stack-patterns/testing.md`) and write that README (start, reset, helpers, run command, example). Never build a second setup or change it without a plan line. No Docker: write the test, report it `[DEGRADED:not-run:integration]` and also record it as a manual integration check.
3. **Test first.** Write the AC's test, run it and show it failing for the right reason, then implement. Named by behaviour, Arrange-Act-Assert, deterministic, mocks only at boundaries; components through React Testing Library by role and label. One test per AC; no extra cases beyond what the AC states.
4. **Manual check.** Write it into `artifacts/<KEY>/manual-checks.md` (epic: `artifacts/<EPIC>/manual-checks.md`): id, story, AC, kind (e2e, or integration when its test could not run), preconditions (data, user, environment), numbered steps, expected result. Record it: `node .claude/hooks/eng-state.mjs manual-add <STORY|KEY> --kind integration|e2e --ac <AC> --title "<what is checked>"`. Do not write a Playwright test for it.
5. **Hand it over.** Tell the developer in one line per check: *"Manual check pending from you: <id> (<kind>) <title>, steps in <file>."* Draft the Jira comment for the ticket with the `jira-update` skill: *"Manual test pending: <AC text> needs an <integration/end-to-end> test and will be tested manually. Steps: ... Expected: ... Status: pending from the developer."*
6. **Results.** Only the developer reports a result. Record it with `manual-result <id> --pass|--fail --by "<who ran it>" [--note "<what happened>"]` (a prompt asks). A failed check reopens its story for a fix.
7. **Run.** The AC tests while iterating; the whole unit suite, lint, typecheck and build before each commit, plus `pnpm test:integration` when the work has an integration AC. Report the exact commands, real results and the Node version (`node -v`; flag a difference from `.nvmrc`).
8. **Failures.** Classify each as product bug, test bug, environment or flaky, with evidence. Never weaken, skip or delete a failing test to get green; fix the cause or ask. Test data is dummy data only.
