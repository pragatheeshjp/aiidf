---
description: After a ticket, turn repeated review findings, avoidable rework and false blocks into at most three proposed changes to the framework's rules, skills or templates, or the project's CLAUDE.md.
argument-hint: [JIRA-KEY]
allowed-tools: Read Glob Grep
disable-model-invocation: true
---

# /eng-learn

Arguments: `$ARGUMENTS` (optional ticket key; default is the active or most recently closed ticket)

**Purpose:** fix causes once in the framework instead of fixing the same finding on every ticket. Short. `/eng-pr` runs these steps itself when the ticket had a hook block, a BLOCKER or MAJOR, extra fix rounds or a repeated finding; the developer can also run it any time.

## Steps
1. **Read the ticket's evidence** in `artifacts/<KEY>/`: `review.md`, `epic-review.md` (if any), the plan's revisions and Log, `audit.log`, `blocks.log` (every hook block on the ticket: judge each as right or a false alarm), and the test evidence. Also grep the reviews of the last few tickets (`artifacts/*/review.md` and `artifacts/*/*/review.md`, including their Security sections) for the same kind of finding.
2. **Pick at most three learnings,** strongest evidence first. Look for:
   - a finding that appeared before (repeated) or that a rule could have prevented;
   - a plan revision or extra review round that a clearer template or skill step would have avoided;
   - a hook or permission that blocked legitimate work (false positive), or let something risky through;
   - a missing project command or convention that cost exploration (goes in the project's `CLAUDE.md`; domain facts and pitfalls go in `repos/<project>/docs/knowledge.md` through `/eng-pr`).
   - `repos/<project>/docs/knowledge.md` over about 150 lines: propose moving its largest section to its own page under `docs/`, linked from it.
   Ignore one-off mistakes with no pattern.
3. **Write `artifacts/<KEY>/learnings.md`:** for each learning the evidence (file and line), the target file (`.claude/rules/…`, a skill, a template, `repos/<project>/CLAUDE.md`, or for the size check `repos/<project>/docs/knowledge.md`), and the exact text to add or change (a few lines; replace rather than add where possible). Hooks, settings and config changes are described only: a person changes those.
4. **Ask** the developer which to apply. Apply only the approved ones (framework files are outside the project gate; the project's `CLAUDE.md` and `docs/` are exempt). Then run `node .claude/validation/check-framework.mjs`.
5. **Report:** what changed where, and that framework changes reach the team only through a pull request to the AIIDF repository; project changes go in the ticket's branch or a follow-up PR.

## Rules
- Never weaken a security rule, a gate or a test requirement to remove friction: propose a narrower fix or leave it to the tech lead.
- Keep rules short; the validator's size budgets apply.
