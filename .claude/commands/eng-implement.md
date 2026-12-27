---
description: Implement the approved plan (or a quick fix) test-first in the ticket's project, then verify with real lint, typecheck, test and build output.
argument-hint: [JIRA-KEY]
allowed-tools: Read Glob Grep Skill Agent
disable-model-invocation: true
---

# /eng-implement

Arguments: `$ARGUMENTS` (optional ticket key; default is the active ticket)

## Steps
0. **Epic:** if `status` shows mode `epic`, run the story loop of the `epic-delivery` skill (part B) instead of the steps below; it resumes at the current story.
1. **Precondition.** `node .claude/hooks/eng-state.mjs status` gives the ticket's project. The plan must be approved, or the ticket must be in quick mode. Otherwise output `[DEGRADED:missing-precondition:command.eng-implement] ...` and point to `/eng-start`. Stop.
2. **Know the project.** Read `repos/<project>/CLAUDE.md` for its exact commands. Run them as `cd repos/<project> && <command>`.
3. **Branch.** `git -C repos/<project> branch --show-current`. If on `main`, create `feature/<KEY>-short-desc` or `bugfix/<KEY>-short-desc` with `git -C repos/<project> switch -c <branch>`. Never work on `main`.
4. **Stage.** `node .claude/hooks/eng-state.mjs set-stage implementing`.
5. **Work slice by slice** from `artifacts/<KEY>/plan.md` (quick mode: the one small fix described in the reason):
   - **AC proof first** (`testing` skill): the test for each AC in the slice, run and failing for the right reason: a unit test, or an integration test where the plan says so (on the one setup in `tests/integration/README.md`; build it only if the plan has that step). An AC that needs a browser journey is a manual check: write its steps, `manual-add` it, and tell the developer it is pending from them. No other tests. Bug fixes start from the failing regression test.
   - **Implement** the smallest change that makes them pass. The standards for each area load automatically from `.claude/rules/` when you open matching files; follow them.
   - **Check** after each slice: lint, typecheck and the AC tests. Before each commit: the whole unit suite and the build. Fix until green.
   - **Commit** the finished slice: `git -C repos/<project> add <files>` then `git -C repos/<project> commit -m "<type>(<KEY>): ..."` (a permission prompt appears for the commit).
   **Bug fix first step:** write the regression test named in the plan, run it and show it failing for the reported reason, then record it: `node .claude/hooks/eng-state.mjs confirm-repro --test <path in the project>`. Until then the gate allows only test files.
   For a large independent slice you may delegate to the `developer` agent; otherwise work in this session so the developer can follow.
6. **Stay in scope and in the project.** If the plan is wrong or incomplete, stop and say what you found. A material change needs `revoke-plan`, a revised plan and a new approval via `/eng-start`. In quick mode, if the gate says the limit is reached, stop: the developer can promote the ticket.
7. **Verify everything once:** lint, typecheck, the whole unit suite and the build. Quote the exact commands and real results, and the AC → proof table (manual checks: pending from the developer). Anything that cannot run is `[DEGRADED:...]`, not passed.
8. **Docs.** If behaviour, a contract, the schema or setup changed, update the project's docs in the same branch (`documentation-generation` skill), including an ADR for any lasting decision.
9. **Report:** slices done, files changed, the verification results, what was not run, open concerns. Next step: `/eng-review`.

## Rules
- Never weaken, skip or delete a test to get green; never write Playwright tests (manual e2e checks instead); integration tests only for an AC that demands one, on the one setup in `tests/integration/README.md`. Never touch `.env*`, lockfiles by hand, or the database of anything but the local stack.
- If a hook or permission blocks you, stop and ask; do not try another way.
