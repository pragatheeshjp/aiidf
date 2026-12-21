# Git & Jira
- Each project is its own repository: `git -C repos/<project> ...`, with the relative path exactly like that. Never `cd ... && git ...`, never an absolute path in `git -C`, never a leading `cd <absolute path>`: those forms are refused or prompt every time. The working directory is always the workspace root.
- Branches: `feature/<KEY>-short-desc`, `bugfix/<KEY>-short-desc`, `hotfix/<KEY>-short-desc`. Never work on `main`.
- Commits: Conventional Commits with the Jira key: `feat(PROJ-123): add invoice export`. Small logical commits.
- Never force-push, reset --hard or skip hooks. Merging, tagging and releasing are done by humans.
- PRs use the project's `.github/pull_request_template.md`; the title follows the commit convention (squash merge).
- Jira and GitHub MCP reads are allowed; every Jira comment or transition needs the developer's approval of the exact text first.
