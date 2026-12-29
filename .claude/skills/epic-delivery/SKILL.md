---
name: epic-delivery
description: "Deliver a Jira epic: one epic plan and one approval for all stories, then one story at a time (implement, review until it passes, commit, push) on one epic branch, then a wrap-up and one PR. Use when /eng-start, /eng-implement, /eng-review or /eng-pr work on an epic."
---

# epic-delivery

The main session **coordinates**; agents do the work. Never paste a whole diff, test log or review. Limits: `epic` in `.claude/config/framework-config.json`.

## A. Epic plan (/eng-start)
1. Read the epic and its stories (`jira-read`; manual: the `--epic` text). `node .claude/hooks/eng-state.mjs init <EPIC> <project> --type epic`.
2. `planner` in EPIC mode writes `artifacts/<EPIC>/epic-plan.md` (order, dependencies, shared design, per story a short plan with AC proof and size check, oversized stories split into parts, manual checks table; the first story needing an integration test builds the setup).
3. Register each story in order: `add-story <STORY> --risk <LEVEL> --title "<title>" --needs "<STORY,...>|none"` (the stories it builds on) (split parts `<STORY>.1`, `.2`; no new Jira issues). Each manual check: `manual-add <STORY> --kind e2e --ac <AC> --title "..."`.
4. All open questions in **one** numbered batch with recommended answers; the planner revises. HIGH stories: Design notes in their section (`technical-design`).
5. `set-stage planned`, summarise (stories, order, risk, manual checks, approver) and end with: *Type **approve** (any HIGH story: **approve by <tech lead>**), or tell me what to change.* Then start the epic runner (`runner.md` here).

## B. Story loop (runner sessions; /eng-implement resumes it)
Branch `epic/<EPIC>-<short-desc>` off `main`, once. For each story not `passed`, in order:
1. `story-start <STORY> --sha <git -C repos/<project> rev-parse HEAD>`.
2. `developer` agent in STORY mode implements it, AC tests first, and returns a summary (real gate results, manual checks written) or a question (ask the developer, then resume the agent via SendMessage).
3. Stage it (`git -C repos/<project> add -A`), `story-review <STORY>` (refuses past the round limit). Round 1 only: `jira-read` step 5. One `code-reviewer` in STORY mode: start SHA, risk, "changes are staged" → `artifacts/<EPIC>/<STORY>/review.md`.
4. **Passed** = no open BLOCKER or MAJOR, gates green. Otherwise the same developer agent fixes the findings; back to 3. At the limit, park it (below); more rounds only after the developer types `retry <STORY>`.
5. Commit `<type>(<STORY>): ...`, push the epic branch (`-u origin`), `story-pass <STORY> --sha <last commit>`. List its pending manual checks (id, kind, steps file). Results: `manual-result`; a failed check reopens the story (B1).
6. **Story PR only if:** HIGH and the tech lead wants it, a migration, a diff over `storyPrChangedLines`, or the developer asks.
7. Plan proved wrong (or a Jira criterion missing from it): the planner revises that story, `story-replan <STORY>`, the developer types approve.
**Blocked story** (a question, the round limit, or an agent still partial after one resume): `story-park <STORY> --reason "..."` stashes its work; go on with stories that do not need it. When none can start, ask all the parked questions at once. After the answer, `story-start` it again (restores the work).
Stop only when no story can start, and for a hook block or a plan change. Between stories one line: story, rounds, gates, commit. Without the runner: every `clearEveryStories` passed stories, recommend `/clear` then `/eng-implement`; after the last, `/clear` then `/eng-review` (state is on disk).

## C. Wrap-up and one PR (/eng-review, /eng-pr; all stories passed)
1. `jira-read` step 5 for the epic, then `code-reviewer` in EPIC mode → `artifacts/<EPIC>/epic-review.md`. BLOCKER, MAJOR and small MINOR findings: `developer` in WRAPUP mode fixes them, runs the full verification and commits `fix(<EPIC>): ...`; one re-review; the rest are open items.
2. `knowledge-keeper` UPDATE once; learning step over the reviews and `blocks.log`.
3. `node .claude/scripts/epic-metrics.mjs <EPIC> --write`, then `documentation-agent` in EPIC-REPORT mode writes `epic-report.md` (0–3 lines for the repo knowledge file), the Jira drafts ("Manual test pending" per manual check) and `pr.md`.
4. The developer approves the Jira drafts once; one PR `feat(<EPIC>): ...` from `pr.md` (`gh pr create` asks).
