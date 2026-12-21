---
description: Small-fix path for one project. Skip the plan for a tiny, safe change; limits are enforced and review, PR and CI still apply.
argument-hint: <JIRA-KEY | manual: what to fix> <project>
allowed-tools: Read Glob Grep Skill Agent
disable-model-invocation: true
---

# /eng-quick

Arguments: `$ARGUMENTS`

**For:** typos, copy changes, a one-line bug, a small style or config fix. **Not for:** anything touching the database schema or migrations, authentication or permissions, payments or money, CI workflows, a public API contract, or more than five files. Those need `/eng-start`. If you are unsure, it is not quick.

## Steps
1. **Check eligibility** against the list above by looking at what would change in `repos/<project>/`. If it does not qualify, say why and recommend `/eng-start`. Stop.
2. **Key and project.** Use the Jira key given, or `MANUAL-<YYYYMMDD>-<NNN>` for manual text. If the project is missing, ask.
3. **Ask for quick mode:** `node .claude/hooks/eng-state.mjs quick <KEY> <project> --reason "<one line: what and why it is small>"`. A permission prompt appears; the developer approving it is their consent. If declined, stop.
4. **Do the fix** as in `/eng-implement` (branch, failing test first when behaviour changes, smallest change, lint, typecheck, affected tests, then the full suite and build, commit with the key).
5. **If the stage gate blocks an edit** (file limit reached or a forbidden area), stop and tell the developer: the change has outgrown quick mode. They can run `node .claude/hooks/eng-state.mjs promote` and then `/eng-start <KEY> <project>`.
6. **Then** `/eng-review` and `/eng-pr` as for any change: the reviewer agents, the human reviewer and CI are not skipped.

## Rules
- Never widen a quick fix into a refactor. Never use quick mode to avoid planning a real change.
