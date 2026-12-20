# Git & Jira
- Branches: `feature/<JIRA-KEY>-short-desc`, `bugfix/<JIRA-KEY>-short-desc`, `hotfix/<JIRA-KEY>-short-desc`.
- Commits: Conventional Commits with the Jira key: `feat(PROJ-123): add invoice export`.
- Never commit to `main`/`develop`, force-push, reset --hard, or skip hooks. Merging and releasing are done by humans.
- PRs use the repo's `.github/pull_request_template.md`.
- Git for a project: `git -C ../repos/<project> ...` (exact project path). The framework itself is part of the AIIDF repo, not of the project repos.
- Jira and GitHub MCP access is read-only. Jira status updates are proposed to the developer, not applied silently.
