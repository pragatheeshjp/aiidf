---
name: team-code-review
description: Review a git diff against the plan and the team standards for correctness, security, tests, error handling, architecture and maintainability, with evidence for every finding. Use for reviewing a branch or pull request before human review.
---

# team-code-review

AI review is **not authoritative**; it prepares human review and never replaces CI or the human reviewers.
1. **Scope by diff:** ticket: `git -C repos/<project> diff --stat <base>...HEAD`, then `git -C repos/<project> diff <base>...HEAD -- <file>` for the files that matter. Epic story (staged, not yet committed, when reviewed): the same with `diff --cached <story start SHA>` instead of `<base>...HEAD`. Do not re-read the whole repo.
2. **Context:** the ticket's `artifacts/<KEY>/plan.md` (criteria, approach, risk level) and the standards in `.claude/rules/` for the touched areas (`docs/coding-standards.md` has the full text).
3. **Check, in this order:** does it meet every acceptance criterion? correctness and edge cases; security (input validation, authz, RLS, secrets, injection); error handling and logging; AC proof (does each criterion have one unit test that could fail, an integration test only where the AC needs the real database and on the one recorded setup, or a manual e2e check with steps? do not ask for tests beyond the AC; any weakened or skipped existing tests?); data and migration safety; architecture (layering, dependency direction, duplication); performance traps (N+1, unbounded queries); naming and readability; changes outside the plan's scope.
4. **Evidence rule:** every finding names `file:line`, quotes the code, states the concrete failure (input, state, wrong result) and a suggested fix. Drop anything you cannot demonstrate; label a hunch "question".
5. **Severity:** BLOCKER (bug, vulnerability, missing criterion), MAJOR (likely defect, missing AC proof), MINOR (maintainability), NIT. Report counts per severity first.
6. **Also report** what you did not check and which gates remain (human review, CI).
Write `artifacts/<KEY>/review.md` from `.claude/templates/review-template.md`. Do not modify code during review.
