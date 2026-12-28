# Pull request review agents

`coordinator.md` runs the reviewers in `agents/`; `routing.json` says which run; `TEMPLATE.md` is the standard.
Shared rules for developers stay in `.claude/rules/` and `docs/coding-standards.md`: agents point to them, never copy them.

## Standard for an agent file

- Frontmatter: `name` (equals the file name, starts with `org-` so a product repository's agent cannot
  replace it by accident), `description`, `tools` (only Read, Glob, Grep, Bash), `model`, `maxTurns: 20`,
  and the `read-only-bash.mjs` hook (copy both from `TEMPLATE.md`).
- Headings in this order: Purpose, Standards to read, Responsibilities, Review rules, Severity classification, Expected output.
- The last three are identical in every agent. Edit them in `TEMPLATE.md`, then run the check with `--fix`.
- One clear area per agent, short checks in our own words, stack-neutral, under 5,000 bytes.

## Change or add an agent

1. Edit the file, or copy `TEMPLATE.md` to `agents/org-<name>.md`.
2. Add or update its entry in `routing.json`.
3. Run `node .github/pr-review/check-agents.mjs` (add `--fix` to copy the shared sections from the template).
4. Try it on a pull request with a planted problem (see the `aiidf_ref` note in the caller workflow).
5. Open a pull request; the tech lead reviews it (CODEOWNERS).
