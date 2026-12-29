---
name: pr-preparation
description: "Prepare a pull request: verify gates and evidence, write the commit message and PR description from the diff and ticket, and open the PR only with the developer's approval. Use when implementation, tests and review are done."
---

# pr-preparation

1. **Check readiness:** the plan's items are done; run lint, typecheck, build and the full tests and quote the real results; compare against the risk level's gates in `.claude/config/gates.json` and list each as met, unmet or not run (e.g. CI not yet run, human review pending). Do not claim anything you did not run.
2. **Branch and commits:** branch `feature|bugfix|hotfix/<KEY>-short-desc`; Conventional Commits with the key (`feat(PROJ-123): ...`); small logical commits. Never commit to `main`/`develop`, force-push or skip hooks.
3. **Description** from `.claude/templates/pr-template.md`: what and why (link the Jira issue), how it was tested (commands and results), risk level and gate status, migrations/contract changes, rollback, screenshots for UI, and what reviewers should look at first. Derive it from `git -C repos/<project> diff`, not memory.
4. **Self-review** the diff once (see `team-code-review`); remove debug code, stray files and secrets.
5. **Open the PR** with `gh pr create` only after the developer approves the title and body (the command prompts for permission). Reviewers come from CODEOWNERS (two for HIGH risk). Never merge, release or deploy; humans do.
6. **Jira:** offer a comment with the PR link through `jira-update`; post only after approval.
Save the final body to `artifacts/<KEY>/pr.md`.
