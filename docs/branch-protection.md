# New product repository: admin checklist and branch protection

One person with GitHub admin rights does this once per new product repository, right after `/eng-project` has added the kit files. About 15 minutes. Until it is done, several gates are only documented, not enforced.

## A. Repository set-up
- [ ] **CODEOWNERS:** replace the placeholder teams in `.github/CODEOWNERS` with real users or teams (placeholders are ignored by GitHub, so code-owner review would silently not apply).
- [ ] **Security (Settings > Code security):** dependency graph, Dependabot alerts and security updates, secret scanning with push protection. For private repositories some of these need GitHub code security.
- [ ] **Opt-in CI jobs (Settings > Variables > Actions):** `RUN_DEPENDENCY_REVIEW=true` once the dependency graph is on; `RUN_CODEQL=true` once code scanning is on. (Integration tests run locally only; end-to-end tests are manual checks the team runs.)
- [ ] **Actions (Settings > Actions):** default workflow permissions read-only; require approval for first-time contributors' workflows.
- [ ] **Branch protection:** section B below, after CI has run once so the check names exist.

## B. Branch protection for `main`

Apply this in GitHub to **each project repository** (and to the AIIDF repository itself, without the CI checks).

Configure as a repository **ruleset** (Settings > Rules) or classic branch protection. Apply to `main`; no bypass for anyone except the break-glass role named by the tech lead.

- [ ] Require a pull request before merging
  - [ ] Required approvals: **1** (HIGH risk changes need 2 reviewers by process; the PR description records the risk level)
  - [ ] Dismiss stale approvals when new commits are pushed
  - [ ] Require review from code owners
  - [ ] Require approval of the most recent push (the author cannot self-approve)
  - [ ] Require conversation resolution
- [ ] Require status checks to pass, branch up to date before merging. Required checks (names as shown after the first run; confirm them in the settings picker):
  - `CI result` (fails when any CI job failed or was cancelled, or when verify or the dependency audit was skipped in a repository that has a `package.json`: a skipped job never counts as passing)
  - `secret scan`
  - `dependency review` once `RUN_DEPENDENCY_REVIEW` is enabled
  - `analyze (javascript-typescript)` (CodeQL) once `RUN_CODEQL` is enabled
- [ ] Require linear history (squash merge only; disable merge commits and rebase merges)
- [ ] Block force pushes and deletions
- [ ] Restrict who can push to `main` (nobody directly; merges go through PRs)
- [ ] Require signed commits (recommended)
- [ ] Code scanning default setup disabled when `codeql.yml` is used
- [ ] Tags: protect `v*` tags so only the release role can create them

Merge by squash with the PR title (Conventional Commit + Jira key) as the commit message. Humans merge; AI never does.
