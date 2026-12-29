# Changes on `feature/MANUAL-20261230-001-guardrail-fixes`

This document explains what changed on this branch compared with `main`, why, and what it means for the team.

## 1. Summary

| # | Change | Commit | Do developers notice? |
|---|---|---|---|
| 1 | Block faked plan approval | `dc4aed5` | No |
| 2 | Quick mode needs `approve quick <KEY>` and expires | `dc4aed5` | **Yes** |
| 3 | `retry <STORY>` for a story at its review limit | `2ece5c1` | Yes, only when a story is stuck |
| 4 | A blocked story is parked and others carry on | `2ece5c1` | Yes, in epics |
| 5 | Agent and skill descriptions quoted (valid YAML) | `3ed6573` | No |
| 6 | Four agents preload a missing skill | `3ed6573` | No |
| 7 | Rule for agents that stop at their turn limit | `da7f861` | Rarely |
| 8 | Report agents can edit files only under `artifacts/` | `f1a1f42` | No |

**Unchanged:** the ticket flow (`/eng-start`, `/eng-implement`, `/eng-review`, `/eng-pr`), the single approval for an epic, typing `approve` for a plan, and all product code.

## 2. Status of testing

| Check | Result |
|---|---|
| Hook and state tests (`node .claude/validation/test-hooks.mjs`) | 308 passed, 0 failed (232 before this branch) |
| Framework checker (`node .claude/validation/check-framework.mjs`) | 0 errors, 1 size warning, in the developer's folder |
| Framework checker on a fresh clone | 1 error, see section 6 |
| **Live run in Claude Code** | **Not done** |
| **Windows** | **Not tested** (tests were run on Linux) |

The tests prove the rules in the scripts. They do not prove that Claude follows the written instructions (changes 4 and 7). Section 5 lists the live tests to run before merging.

## 3. The changes in detail

### 3.1 Block faked plan approval

**Problem.** The approval hook records an approval when a message says `approve`. Claude could run that hook itself and pass it the word, or start a second headless Claude (`claude -p`) that "typed" it. A HIGH risk plan could be approved with no person involved.

**Change.** `block-destructive.mjs` now blocks running `approve-prompt.mjs` by hand and starting `claude -p`. Reading, editing in git and committing the hook file stay allowed.

**Pros**
- Closes the direct ways of faking the most important control.
- No change for developers.
- The epic runner starts its sessions from its own script, so this rule does not apply to it.

**Cons**
- It matches command text. A script written to a file and then run could still get round it.
- A harmless command that only mentions `claude -p` (for example a commit message) may be blocked. Reword it.

**Impact.** Approval is much harder to fake. It is not impossible, so human review of pull requests is still required.

### 3.2 Quick mode needs `approve quick <KEY>`

**Problem.** A plain `approve` granted any waiting quick-mode request first. A forgotten request could take an `approve` meant for a plan.

**Change.** Quick mode is granted only by `approve quick <KEY>`. The request expires after 30 minutes. A plain `approve` always means the plan.

| Before | After |
|---|---|
| Type `approve` | Type `approve quick PROJ-123` |
| Request never expired | Expires after 30 minutes |

**Pros**
- You say exactly which ticket you are granting.
- Old requests cannot surprise you.

**Cons**
- More typing.
- After 30 minutes Claude has to request quick mode again.

**Impact.** Tell every developer before merging. This is the main habit change.

### 3.3 `retry <STORY>` for a stuck story

**Problem.** A story has 3 review rounds, and the count never reset. At the limit, the developer's answer could not add a round. A story that failed a manual check after 3 rounds could be neither reviewed nor passed.

**Change.** The developer types `retry <STORY>` to allow 3 more rounds. Claude is blocked from doing this itself. A failed manual check also gives the story fresh rounds. The total number of rounds is still counted in the epic report.

**Pros**
- No more stories that can only be fixed by editing state files by hand.
- The developer still decides when to spend more effort.

**Cons**
- A story can be retried many times; nothing limits the number of retries.
- One more command to learn.

**Impact.** Epics can finish through the normal flow.

### 3.4 Park a blocked story

**Problem.** Only one story could be in progress, so one question stopped the whole epic, including stories that did not depend on it.

**Change.** A story with a question, at its round limit, or with an agent that stays unfinished is **parked**. Its uncommitted work is saved in a git stash. Independent stories carry on. All open questions are asked together when nothing else can start.

```mermaid
flowchart TD
  A[Story 1 has a question] --> B[Park story 1, stash its work]
  B --> C[Story 2 needs story 1: waits]
  B --> D[Story 3 is independent: carries on]
  D --> E[Nothing else can start: ask all questions]
  E --> F[Developer answers]
  F --> G[Story 1 starts again, work restored]
  G --> C
```

New details:
- `add-story` takes `--needs "<STORY,...>"` or `--needs none`.
- A story with no recorded `--needs` waits for any earlier parked story.
- `story-park` is allowed without a permission prompt (added to `settings.json`).
- The runner writes parked questions to `artifacts/<EPIC>/runner/parked.md`.

**Pros**
- Much less waiting on long or overnight epics.
- Questions come in one batch.
- Unfinished work cannot slip into the next story's commit.

**Cons**
- Dependencies come from the plan. If a story is wrongly marked independent, it may be built on something missing.
- Restored work can conflict with newer commits. Claude is told to resolve it, and that resolution should be reviewed.
- The stash is kept after restoring, so old entries build up (`git stash list`).
- The runner stops after two sessions in a row with no story passed, even if those sessions only parked stories.

**Impact.** This is the largest behaviour change on the branch and the one that most needs a live test.

### 3.5 Valid YAML descriptions

**Problem.** Two agents and six skills had a `: ` inside an unquoted description. A strict YAML parser rejects this, and the Claude Code subagent documentation says a file with YAML that does not parse is skipped.

**Change.** The descriptions are quoted. The wording is the same.

**Pros:** follows the standard; no dependence on a forgiving parser.
**Cons:** none expected.
**Impact:** none on the flow. The framework checker does not yet detect this mistake.

### 3.6 Missing skills preloaded

| Agent | Skill added |
|---|---|
| `developer` | `stack-patterns` |
| `code-reviewer` | `stack-patterns` |
| `documentation-agent` | `jira-update` |
| `planner` | `technical-design` |

**Problem.** These agents have no `Skill` tool, so they could not load these skills.

**Pros:** code, reviews, Jira drafts and design notes can follow your standards.
**Cons:** each run of these agents uses somewhat more tokens. Output may differ from before.
**Impact:** same agents, same order, same approvals.

### 3.7 Agents that stop at their turn limit

**Change.** A rule in `core-workflow.md`: resume the agent once; if it is still unfinished, ask the developer (in an epic, park the story). A partial review is never a pass. The turn limits themselves are unchanged.

**Pros:** half-finished work is not treated as finished.
**Cons:** it is an instruction, not an enforced check. One resume uses extra tokens.
**Impact:** only visible when an agent reaches its limit.

### 3.8 Report agents write only under `artifacts/`

**Change.** `planner`, `requirement-analyst`, `code-reviewer`, `bug-analyzer` and `release-agent` can use the file editing tools only under `artifacts/`. `developer`, `documentation-agent`, `knowledge-keeper` and the main session are unchanged.

**Pros:** the reviewer cannot use the editing tools to change the code it is judging.
**Cons:** these agents can still write through `Bash`, so this is not a full read-only guarantee. It relies on Claude Code telling the hook which agent is calling.
**Impact:** none expected, since these agents already only write reports.

## 4. Overall impact

| Area | Impact |
|---|---|
| Developers | New commands: `approve quick <KEY>`, `retry <STORY>` |
| Epics | Fewer stops; blocked stories are handled later |
| Security | Stronger approval and write controls, with the limits above |
| Token cost | Slightly higher for four agents and for resumed or retried work |
| Product code and projects | Not changed |
| Running epics | An epic already in progress has no `--needs` recorded, so later stories wait for earlier parked ones |

## 5. Before merging: live tests

1. **Quick fix.** Start `/eng-quick`. Type `approve`: it must not grant quick mode. Type `approve quick <KEY>`: it must.
2. **Small ticket.** Run the full flow. Agents load. Ask `code-reviewer` to edit a file in `repos/`: it must be blocked. It can still write its review.
3. **Small epic** (three stories, one needing a decision). The blocked story is parked, an independent one carries on, and the parked work returns after your answer.
4. Run tests 1 to 3 on Windows if the team uses Windows.

Have a second person review the changes under `.claude/`.

## 6. Still open (not changed on this branch)

- The framework tests do not run in CI.
- The framework checker fails on a fresh clone: `eng-project.md` references `.claude/settings.local.json`, which git ignores.
- Claude can still edit framework rules, config and scripts.
- A plan changed after approval does not need a new approval.
- Quick mode still allows some sensitive files (for example `auth.service.ts`, `package.json`, `Dockerfile`).
- A cancelled story cannot be dropped from an epic.
- A story can be marked passed without a review file.
- The epic branch is not synced with `main` during the epic.
- Stories added to the Jira epic after approval may be missed.
- The epic skill file is slightly over its size target.

## 7. Rollback

Before merging: do not merge the branch. After merging: revert the merge commit. To undo single changes, use `git revert <commit>`, newest first, because later commits build on earlier ones. Restart Claude Code afterwards. If an epic has parked stories, finish them or restore their stashes first.
