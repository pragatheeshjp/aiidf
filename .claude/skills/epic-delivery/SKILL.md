---
name: epic-delivery
description: Deliver a Jira epic: one epic plan and one approval for all stories, then one story at a time (implement, review until it passes, commit, push) on one epic branch, then a wrap-up and one PR. Use when /eng-start, /eng-implement, /eng-review or /eng-pr work on an epic.
---

# epic-delivery

The main session **coordinates**; agents do the heavy work in their own context. Keep only short summaries here: never paste a whole diff, test log or review. Limits: `epic` in `.claude/config/framework-config.json`.

## A. Epic plan (/eng-start)
1. Read the epic and its child stories (`jira-read`; manual: the `--epic` text). `node .claude/hooks/eng-state.mjs init <EPIC> <project> --type epic`.
2. `planner` in EPIC mode writes `artifacts/<EPIC>/epic-plan.md` (order, dependencies, shared design, per story a short plan with AC proof and size check; oversized stories split into parts; the manual checks table).
3. Register each story in order: `add-story <STORY> --risk <LEVEL> --title "<title>"` (split parts: `<STORY>.1`, `<STORY>.2`; never new Jira issues). Record each manual check: `manual-add <STORY> --kind integration|e2e --ac <AC> --title "..."`.
4. Ask all open questions in **one** numbered batch with recommended answers; the planner revises if needed.
5. HIGH stories: Design notes in their plan section (`technical-design`).
6. `set-stage planned`, summarise (stories, order, risk, manual checks the developer will run, approver) and end with: *Type **approve** (any HIGH story: **approve by <tech lead>**), or tell me what to change.* After the approval hook reports it, continue with B.

## B. Story loop (/eng-implement; resumes at the current story)
Branch `epic/<EPIC>-<short-desc>` from `main`, once. For each story not `passed`, in order:
1. `story-start <STORY> --sha <git -C repos/<project> rev-parse HEAD>`.
2. `developer` agent in STORY mode implements it, one unit test per AC first, and returns a summary with real gate results and any manual checks written, or a question (ask the developer, then continue the same agent with SendMessage).
3. `story-review <STORY>` (counts the round, refuses past the limit), then one `code-reviewer` in STORY mode with base = the story's start SHA and the story's risk → `artifacts/<EPIC>/<STORY>/review.md`.
4. **Passed** = no open BLOCKER or MAJOR, gates green. Otherwise send the findings to the same developer agent and go back to 3. At the limit, stop and ask.
5. Commit `<type>(<STORY>): ...`, `git -C repos/<project> push -u origin <epic branch>`, then `story-pass <STORY> --sha <last commit>`. Tell the developer the story's manual checks now pending from them (id, kind, steps file). A result they report: `manual-result`; a failed check reopens the story: back to B1.
6. **Story PR only when necessary:** HIGH and the tech lead wants it alone, a migration or other irreversible change, a diff over `storyPrChangedLines`, or the developer asks.
7. A plan proved wrong: the planner revises that story, `story-replan <STORY>`, ask the developer to type approve.
Stop only for questions, the round limit, a hook block or a plan change. Between stories, one line: story, rounds, gates, commit.

## C. Wrap-up and one PR (/eng-review, /eng-pr; all stories passed)
1. `code-reviewer` in EPIC mode → `artifacts/<EPIC>/epic-review.md`; fix BLOCKER and MAJOR as in B4.
2. Full verification once: lint, typecheck, the whole unit suite, build.
3. `knowledge-keeper` UPDATE once for the epic; 0–3 lines for `repos/<project>/docs/knowledge.md`.
4. Learning step over all stories' reviews and `blocks.log`.
5. Jira drafts (`jira-update`): one per story, including a "Manual test pending" comment for each of its manual checks, and one for the epic; the developer approves them once.
6. `node .claude/scripts/session-metrics.mjs ticket <EPIC>`.
7. One PR, `feat(<EPIC>): ...`, body per story (what, AC proof, commits), the manual checks as checkboxes, then risk, gates, rollback. `gh pr create` asks.
