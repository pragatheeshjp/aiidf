---
description: Show the active ticket's stage, risk level, approval and artifacts, and the single next step.
argument-hint: [JIRA-KEY]
allowed-tools: Read Glob
disable-model-invocation: true
---

# /eng-status

Arguments: `$ARGUMENTS` (optional ticket key; default is the active ticket)

1. Run `node .claude/hooks/eng-state.mjs status` (add the key if given) and `node .claude/hooks/eng-state.mjs list`.
2. Check which of `plan.md`, `bug-analysis.md`, `review.md`, `manual-checks.md`, `pr.md` exist under `artifacts/<KEY>/`, and the current branch of the ticket's project (`git -C repos/<project> branch --show-current`).
3. Report in under 10 lines: key, project, type, mode (full or quick, with files used of the limit), stage, risk level, plan approved by whom and when, whether code edits are currently allowed, open questions and open BLOCKER findings, manual checks pending from the developer (from `status`: `manualChecks` not passed, by id), and the one next command to run.
4. Read-only: change nothing.
