---
description: Review the ticket's branch with the one code-reviewer agent (HIGH adds its security checklist), then fix findings.
argument-hint: [JIRA-KEY] [base-branch]
allowed-tools: Read Glob Grep Write Skill Agent
disable-model-invocation: true
---

# /eng-review

Arguments: `$ARGUMENTS` (optional ticket key and base branch; default base is `main`)

AI review prepares human review. It never replaces CI or the human reviewers the risk level requires.

## Steps
0. **Epic:** a story under review is reviewed inside the story loop (`epic-delivery` B3, base = the story's start SHA). When every story has passed, this command runs the wrap-up review and its fixes (`epic-delivery` C1–C2).
1. **Precondition.** `node .claude/hooks/eng-state.mjs status` gives the project; there must be commits against the base (`git -C repos/<project> diff --stat <base>...HEAD`). Otherwise say what is missing and stop.
2. **Stage.** `node .claude/hooks/eng-state.mjs set-stage reviewing`.
3. **Jira copy:** `jira-read` step 5 re-reads the ticket and writes `artifacts/<KEY>/jira-ac-review.md` (degraded: the review runs without the Jira check).
4. **Run the reviewer:** one `code-reviewer` in STORY mode with the key, project, base branch and risk level → `artifacts/<KEY>/review.md` (its `## Security` section always; HIGH adds the HIGH checklist).
5. **Summarise** for the developer: counts per severity and every BLOCKER and MAJOR with `file:line` and the concrete failure. If you disagree with a finding, show both views.
6. **Fix loop.** Fix BLOCKER and MAJOR findings within the approved plan (tests first where behaviour changes), re-run the affected tests, then re-run the reviewer. At most two rounds; after that, ask the developer how to proceed. A Jira criterion missing from the plan is not fixed in code alone: the planner revises `plan.md`, the developer approves, then implement it. A finding you believe is wrong is reported with your evidence, not silently ignored.
7. **Re-verify** after fixes: lint, typecheck, the whole unit suite, build; quote real results.
8. **Gate status.** List the gates for the risk level in `.claude/config/gates.json` as met, unmet or pending (human reviewers and CI are always still pending here).
9. **Report** and next step: `/eng-pr` when no BLOCKER remains.

## Rules
- The reviewer is read-only on the code; only this session applies fixes.
- Do not dismiss a security finding without the developer's decision.
