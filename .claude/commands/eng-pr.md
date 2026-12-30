---
description: Prepare and open the pull request in the ticket's project with evidence, after the developer approves the title and body.
argument-hint: [JIRA-KEY]
allowed-tools: Read Glob Grep Skill
disable-model-invocation: true
---

# /eng-pr

Arguments: `$ARGUMENTS` (optional ticket key; default is the active ticket)

## Steps
0. **Epic:** when every story has passed and the wrap-up review is done, follow `epic-delivery` C3–C4 (the documentation agent writes the report, Jira drafts and `pr.md`): one PR for the whole epic (a story PR only when that part says so), then steps 6–12 below for the epic key.
1. **Precondition.** `node .claude/hooks/eng-state.mjs status` gives the project: stage `reviewing`, no open BLOCKER in `artifacts/<KEY>/review.md` (including its Security section), working tree committed (`git -C repos/<project> status --short` is empty). Otherwise say what is missing and stop.
2. **Prepare** with the `pr-preparation` skill: re-run lint, typecheck, the unit suite and build if anything changed since the last run; write `artifacts/<KEY>/pr.md` from `.claude/templates/pr-template.md` (what and why with the Jira link, how tested with real results, the AC → proof table and the manual checks pending from the team as checkboxes, risk level and gate status, data/contract changes, rollback, reviewer focus). Derive it from `git -C repos/<project> diff <base>...HEAD`, not from memory.
3. **Knowledge.** From the plan, design, reviews and what surprised you on this ticket, propose 0–3 lines for `repos/<project>/docs/knowledge.md` (glossary, how it works, pitfalls, decisions; each with the ticket key and a file, ADR or PR link). Only facts the code does not make obvious and the next developer would need; none is a fine answer. After the developer approves, add them (create the file from `project-kit/docs/knowledge.md` if it is missing) and commit them on the ticket branch as `docs(<KEY>): project knowledge`. Mention them in `pr.md` so the reviewer checks them too.
4. **Show** the PR title (Conventional Commit with the key) and body. Wait for the developer's approval or edits.
5. **Open it** after approval: `git -C repos/<project> push -u origin <branch>`, then `cd repos/<project> && gh pr create --title "<title>" --body-file ../../artifacts/<KEY>/pr.md`. Both ask for permission; if either is declined or fails (no remote, `gh` not signed in), report `[DEGRADED:source-unavailable:command.eng-pr]` and leave `pr.md` for the developer to use.
6. **Stage.** `node .claude/hooks/eng-state.mjs set-stage pr-open`.
7. **Jira:** write `artifacts/<KEY>/jira-draft.md` with the `jira-update` skill (summary, PR link, test evidence, transition, and a "Manual test pending" comment for each manual check, `testing` skill step 4), then offer to post it; post only after approval. Closing the ticket needs this draft or a posted comment.
8. **Product knowledge.** Delegate to the `knowledge-keeper` agent in UPDATE mode with the key, project, type and base branch (for the last ticket of an epic, say so: it adds an epic summary). It updates `product-knowledge/<project>/knowledge.md`, which you must not read yourself. Pass on its short summary and remind the developer to commit the file to the AIIDF repository.
9. **Usage.** Run `node .claude/scripts/session-metrics.mjs ticket <KEY>` and show its one line (API calls, tokens, cost at API list prices, sessions) in your final answer; it comes from the transcripts, never estimate it yourself. Note the line in `artifacts/<KEY>/pr.md` only if the developer asks; it does not go into the PR.
10. **Learn, when the ticket shows a reason.** Run the learning step if any of these holds: `artifacts/<KEY>/blocks.log` exists (a hook blocked something on this ticket); the reviews had a BLOCKER or MAJOR, or more than one fix round; or a finding of the same kind appears in an earlier ticket's `review.md` (search `artifacts/*/review.md`). Then read `.claude/commands/eng-learn.md` and follow its steps for this ticket (you cannot start the command itself): write `artifacts/<KEY>/learnings.md`, show it, apply only what the developer chooses. If none holds, say "No learning needed" in one line.
11. **CI.** When asked, read the checks with `cd repos/<project> && gh pr checks` and, for failures, the logs with `gh run view`; explain the cause and propose a fix (back to `/eng-implement`). Never re-run or bypass a required check to make it pass.
12. **After the human merge,** the developer closes the ticket: `node .claude/hooks/eng-state.mjs close` (add `--jira-posted` if the comment was posted; it refuses while manual checks are not passed, unless `--manual-open "<reason>"`). Then `/clear` before the next ticket.

## Rules
- Never merge, approve, tag, release or deploy. Never push to `main`. Never force-push.
