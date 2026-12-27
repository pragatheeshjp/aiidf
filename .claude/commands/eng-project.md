---
description: Add a product repository to the workspace. Clone or create it under repos/, register it and copy the project kit.
argument-hint: <name> [git-url] | <name> diff
allowed-tools: Read Glob Grep
disable-model-invocation: true
---

# /eng-project

Arguments: `$ARGUMENTS`

1. **Name.** A short folder name (`shop`, `billing-api`). Run `node .claude/hooks/eng-project.mjs list` to see what exists.
2. **Get the code** if `repos/<name>` is missing: with a URL, `git clone <url> repos/<name>`; for a brand-new product, `git init -b main repos/<name>`. Both ask for permission.
3. **Register:** `node .claude/hooks/eng-project.mjs add <name>`. A permission prompt appears. The script copies the missing files from `project-kit/` (project and module `CLAUDE.md` templates with pnpm and npm commands, CI workflows for pnpm or npm, PR template, CODEOWNERS, `.gitignore`, `.nvmrc`, `.gitleaks.toml`, an ADR folder, the knowledge page `project-kit/docs/knowledge.md`), never overwrites an existing file, and adds read-only git permissions for this repo to the developer's own `.claude/settings.local.json`. Each developer registers the projects they cloned; for an existing project nothing new is copied.
4. **Report** what was created and what the developer must do next: fill the placeholders in `repos/<name>/CLAUDE.md` (description, Jira key; delete the pnpm or npm command column the project does not use), commit the kit files in the project repo, and ask a GitHub admin to run the new-repository checklist in `docs/branch-protection.md`.
5. Scaffolding the application itself (Next.js, Express, Supabase) is product work: do it through a ticket with `/eng-start <KEY> <name>`.

**Kit drift** (`/eng-project <name> diff`): run `node .claude/hooks/eng-project.mjs diff <name>` and report missing files, kit-owned files that differ (a kit update the project does not have) and project-owned files that differ (expected). It changes nothing; bringing the project up to date is the developer's decision, done as a small ticket. `/eng-doctor` shows a one-line summary per project.

Do not edit files under `repos/<name>` in this command beyond what the script copies.
