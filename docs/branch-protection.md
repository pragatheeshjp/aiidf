# Branch protection checklist for `main`

Apply this in GitHub to **each project repository** (and to the AIIDF repository itself, without the CI checks).

Configure as a repository **ruleset** (Settings > Rules) or classic branch protection. Apply to `main`; no bypass for anyone except the break-glass role named by the tech lead.

- [ ] Require a pull request before merging
  - [ ] Required approvals: **1** (HIGH risk changes need 2 reviewers by process; the PR description records the risk level)
  - [ ] Dismiss stale approvals when new commits are pushed
  - [ ] Require review from code owners
  - [ ] Require approval of the most recent push (the author cannot self-approve)
  - [ ] Require conversation resolution
- [ ] Require status checks to pass, branch up to date before merging. Required checks (names as shown after the first run; confirm them in the settings picker):
  - `verify (lint, typecheck, test, build)`
  - `dependency audit`
  - `dependency review`
  - `analyze (javascript-typescript)` (CodeQL)
  - `integration (local Supabase)` once `RUN_INTEGRATION` is enabled
- [ ] Require linear history (squash merge only; disable merge commits and rebase merges)
- [ ] Block force pushes and deletions
- [ ] Restrict who can push to `main` (nobody directly; merges go through PRs)
- [ ] Require signed commits (recommended)
- [ ] Repository security settings: secret scanning and push protection on; Dependabot alerts and security updates on; code scanning default setup disabled when `codeql.yml` is used
- [ ] Actions settings: allow only actions pinned to full SHAs where the setting exists; default workflow permissions read-only; require approval for first-time contributors' workflows
- [ ] Tags: protect `v*` tags so only the release role can create them

Merge by squash with the PR title (Conventional Commit + Jira key) as the commit message. Humans merge; AI never does.
