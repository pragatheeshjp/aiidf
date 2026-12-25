---
description: Review the ticket's branch (STANDARD: one combined code and security review; HIGH: code, security and architecture reviewers), then fix findings.
argument-hint: [JIRA-KEY] [base-branch]
allowed-tools: Read Glob Grep Skill Agent
disable-model-invocation: true
---

# /eng-review

Arguments: `$ARGUMENTS` (optional ticket key and base branch; default base is `main`)

AI review prepares human review. It never replaces CI or the human reviewers the risk level requires.

## Steps
0. **Epic:** a story under review is reviewed inside the story loop (`epic-delivery` B3, base = the story's start SHA). When every story has passed, this command runs the wrap-up review (`epic-delivery` C1–C2).
1. **Precondition.** `node .claude/hooks/eng-state.mjs status` gives the project; there must be commits against the base (`git -C repos/<project> diff --stat <base>...HEAD`). Otherwise say what is missing and stop.
2. **Stage.** `node .claude/hooks/eng-state.mjs set-stage reviewing`.
3. **Run the reviewers** for the risk level in `status`, each with the key, project and base branch:
   - **STANDARD:** one `code-reviewer` in **COMBINED** mode → `artifacts/<KEY>/review.md`, including its `## Security` section.
   - **HIGH:** in parallel (one message, several Agent calls): `code-reviewer` → `review.md`; `security-reviewer` → `artifacts/<KEY>/security-review.md`; `architecture-reviewer` in REVIEW mode → `artifacts/<KEY>/architecture-review.md`.
4. **Summarise** for the developer: counts per severity and every BLOCKER and MAJOR with `file:line` and the concrete failure. If reviewers disagree, show both views; do not average them.
5. **Fix loop.** Fix BLOCKER and MAJOR findings within the approved plan (tests first where behaviour changes), re-run the affected tests, then re-run the reviewer whose findings you fixed (same mode). At most two rounds; after that, ask the developer how to proceed. A finding you believe is wrong is reported with your evidence, not silently ignored.
6. **Re-verify** after fixes: lint, typecheck, full tests, build; quote real results.
7. **Gate status.** List the gates for the risk level in `.claude/config/gates.json` as met, unmet or pending (human reviewers and CI are always still pending here).
8. **Report** and next step: `/eng-pr` when no BLOCKER remains.

## Rules
- Reviewer agents are read-only on the code; only this session applies fixes.
- Do not dismiss a security finding without the developer's decision.
