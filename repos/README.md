# repos/

One folder per product, each its own git repository. Clone or create a project here, then register it:

```
git clone <url> repos/<name>          # or: git init -b main repos/<name>
node .claude/hooks/eng-project.mjs add <name>
```
Registration copies the missing files from `project-kit/` (CLAUDE.md templates, CI workflows, PR template, CODEOWNERS) and allows read-only git for that repo. The contents of this folder are ignored by the AIIDF repository; each project is committed in its own repo.
