# validation/
`check-framework.mjs` checks the framework itself: JSON validity, frontmatter, size budgets, cross-references and guard wiring (each guard under its event with a matcher that still covers its tools, `"shell": "bash"` on every hook, the core deny rules); `--inventory` prints counts generated from disk. Run `node .claude/validation/check-framework.mjs` before committing a framework change.

`test-hooks.mjs`: payload tests for `block-destructive`, `protect-files`, `stage-guard`, `approve-prompt`, `eng-state` and the PR review agents' `read-only-bash.mjs` (blocked and allowed cases), run in a temporary copy. Run it after any change to `.claude/hooks/` or `.claude/config/`.

CI: `.github/workflows/framework-checks.yml` runs both, plus `.github/pr-review/check-agents.mjs`, on every pull request and push to `main` (Ubuntu and Windows).
