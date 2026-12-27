---
name: epic-delivery
description: Deliver a Jira epic: one epic plan and one approval for all stories, then one story at a time (implement, review until it passes, commit, push) on one epic branch, then a wrap-up and one PR. Use when /eng-start, /eng-implement, /eng-review or /eng-pr work on an epic.
---

# epic-delivery

The main session **coordinates**; agents do the work. Keep only short summaries here: never paste a whole diff, test log or review. Limits: `epic` in `.claude/config/framework-config.json`.

## A. Epic plan (/eng-start)
1. Read the epic and its stories (`jira-read`; manual: the `--epic` text). `node .claude/hooks/eng-state.mjs init <EPIC> <project> --type epic`.
2. `planner` in EPIC mode writes `artifacts/<EPIC>/epic-plan.md` (order, dependencies, shared design, per story a short plan with AC proof and size check, oversized stories split into parts, manual checks table; the first story needing an integration test builds the one setup).
3. Register each story in order: `add-story <STORY> --risk <LEVEL> --title "<title>"` (split parts `<STORY>.1`, `.2`; no new Jira issues). Record each manual check: `manual-add <STORY> --kind e2e --ac <AC> --title "..."`.
4. Ask all open questions in **one** numbered batch with recommended answers; the planner revises if needed.
5. HIGH stories: Design notes in their section (`technical-design`).
6. `set-stage planned`, summarise (stories, order, risk, manual checks, approver) and end with: *Type **approve** (any HIGH story: **approve by <tech lead>**), or tell me what to change.* After the approval hook reports it, continue with B.

## B. Story loop (/eng-implement; resumes at the current story)
Branch `epic/<EPIC>-<short-desc>` from `main`, once. For each story not `passed`, in order:
1. `story-start <STORY> --sha <git -C repos/<project> rev-parse HEAD>`.
2. `developer` agent in STORY mode implements it, AC tests first, and returns a summary (real gate results, manual checks written) or a question (ask the developer, then continue the same agent with SendMessage).
3. Stage the story: `git -C repos/<project> add -A`. `story-review <STORY>` (counts the round, refuses past the limit), then one `code-reviewer` in STORY mode: start SHA, risk, "changes are staged" → `artifacts/<EPIC>/<STORY>/review.md`.
4. **Passed** = no open BLOCKER or MAJOR, gates green. Otherwise the same developer agent fixes the findings; back to 3. At the limit, stop and ask.
5. Commit `<type>(<STORY>): ...`, `git -C repos/<project> push -u origin <epic branch>`, then `story-pass <STORY> --sha <last commit>`. Tell the developer its manual checks now pending from them (id, kind, steps file). A result they report: `manual-result`; a failed check reopens the story: back to B1.
6. **Story PR only if:** HIGH and the tech lead wants it, an irreversible change (migration), a diff over `storyPrChangedLines`, or the developer asks.
7. Plan proved wrong: the planner revises that story, `story-replan <STORY>`, the developer types approve.
Stop only for questions, the round limit, a hook block, a plan change. Between stories, one line: story, rounds, gates, commit.

## C. Wrap-up and one PR (/eng-review, /eng-pr; all stories passed)
1. `code-reviewer` in EPIC mode → `artifacts/<EPIC>/epic-review.md`. The gate allows edits now: fix BLOCKER, MAJOR and small MINOR findings, commit `fix(<EPIC>): ...`, one re-review of them; the rest are open items.
2. Full verification once: lint, typecheck, the unit suite, build; `test:integration` if any.
3. `knowledge-keeper` UPDATE once; 0–3 lines for `repos/<project>/docs/knowledge.md`.
4. Learning step over the reviews and `blocks.log`.
5. Jira drafts (`jira-update`): one per story (with a "Manual test pending" comment per manual check) and one for the epic; approved once.
6. `node .claude/scripts/session-metrics.mjs ticket <EPIC>`.
7. One PR, `feat(<EPIC>): ...`, per story (what, AC proof, commits), manual checks as checkboxes, risk, gates, rollback. `gh pr create` asks.
