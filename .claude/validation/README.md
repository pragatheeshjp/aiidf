# validation/
`check-framework.mjs` checks the framework itself: JSON validity, frontmatter, size budgets, hook wiring and cross-references; `--inventory` prints counts generated from disk. Run `node .claude/validation/check-framework.mjs` before committing a framework change.

`test-hooks.mjs`: payload tests for `block-destructive`, `protect-files`, `stage-guard` and `eng-state` (blocked and allowed cases), run in a temporary copy. Run it after any change to `.claude/hooks/` or `.claude/config/`.
