# Token and context optimisation guide

How we keep Claude Code's token use and context window under control without lowering the quality of plans, code or reviews. Facts about Claude Code were checked against its documentation (code.claude.com/docs: `costs`, `context-window`, `prompt-caching`, `memory`, `skills`, `sub-agents`, `mcp`, `model-config`) for version 2.1.353. Numbers come from our proof of concept (POC): epic SMD-1, 8 tickets built from an empty repository with the full AIIDF workflow, measured from the session transcript with `.claude/scripts/session-metrics.mjs`.

**The rule above all others:** quality first. Never skip planning, tests or review to save tokens. In the POC the reviewers found defects the tests had missed, including three ways to get a falsely green secret scan; that alone is worth far more than their cost. Optimise *waste*, not *checks*.

## 1. How tokens are spent: what the POC showed

| | API calls | Cost (API list price) |
|---|---:|---:|
| Main session (Sonnet 5.5) | 264 | $10.98 |
| 34 subagent runs (Opus 5.5: planner, reviewers) | 265 | $14.86 |
| **Total for 8 tickets** | 529 | **$25.84** |

Per ticket: **about $2 for a STANDARD ticket**, **$5.65 and $8.30 for the two HIGH tickets** (design, architecture review, plan revision, second review round). About 128 active minutes in all. On a subscription plan these are not billed per token, but they show what uses up plan limits.

Where the money went:

| Component | Share | What it is |
|---|---:|---|
| Main session re-reading its own history | 24% | Every call re-sends the whole conversation; caching makes it cheap per token, but the history grew to 392k tokens |
| Subagent cache writes | 27% | Each agent loads its own context (rules, plan, diff) once |
| Subagent output | 26% | Plans and review reports, written by Opus |
| Main session cache writes, output | 18% | |
| Uncached input | ~0% | 97% of all input was served from the prompt cache |

Three lessons follow from this:
1. **Session length is the biggest lever.** The context grew from 44k at the start to **432k** at the end, because all 8 tickets ran in one session.
2. **Subagents are the second lever.** They cost more than the main session, but they also did the work that caught the defects.
3. **The fixed load is not the problem.** The workspace `CLAUDE.md`, the always-on rules, the skill descriptions and the agent list together are about 10k tokens; with the system prompt and tools about 40k, cached after the first call.

### Comparison of two workflows on the same work
Replaying the POC transcript as if each ticket had started in a fresh session (same calls, without the earlier tickets' history, plus the cost of rebuilding the cache once per ticket):

| | One session for the epic (what we did) | Fresh session per ticket |
|---|---:|---:|
| Peak context in the main session | 432k | 141k (SMD-8), most tickets 65k to 80k |
| Main session cost | $10.98 | about $8.08 |
| Saving | | **about $2.90 (11% of the epic)**, more for longer epics |

Nothing is lost by the fresh session: each ticket's plan, state, reviews and evidence are in `artifacts/<KEY>/`, which the commands read again.

## 2. The evaluation, topic by topic

| Topic | What Claude Code does | Our standard |
|---|---|---|
| **CLAUDE.md size and structure** | Every `CLAUDE.md` in the launch folder and its parents loads at launch and stays for the whole session; the docs advise under 200 lines per file. `@path` imports load with the file that imports them, so they do **not** save context. | Workspace `CLAUDE.md` holds only what every session needs (about 6 KB with the always-on rules). Detail goes into path-scoped rules, nested project `CLAUDE.md` files and skills. The validator enforces size budgets (`.claude/config/framework-config.json`). |
| **Avoiding unnecessary context loading** | Rules with `paths:` and nested `CLAUDE.md` files load only when a matching file is touched. Skills load only their name and description until used. | Seven standards rules are path-scoped (`repos/*/apps/web/**` and so on); commands use `disable-model-invocation: true`, which keeps them out of context until you run them. `docs/` and templates are never loaded automatically. |
| **Selective file reading** | Reading a file puts all of it in context for the rest of the session. | Search first (Grep/Glob), then read the part needed (offset/limit for big files). Never read lockfiles, build output, generated code or `node_modules`. Name the files in your prompt when you know them. |
| **Context management** | `/context` shows what fills the window, with suggestions. | Check `/context` when a session feels slow or before a large step. Above about 150k in the main session, finish the current step and start fresh. |
| **Session management** | `/clear` starts an empty conversation but keeps `CLAUDE.md` and the always-on rules, and keeps the old conversation for `/resume`. `claude --continue` reopens the last session; `/rename` names one. | **One ticket per session.** After `/eng-pr`, run `/clear` (or start a new session) before the next ticket. Resume the same ticket with `claude --continue` or `/resume`, not by re-explaining it. |
| **Conversation compaction** | `/compact [focus]` summarises the conversation, optionally around a focus. Auto-compaction triggers near the auto-compact window (about 400k by default on 1M-context models; adjustable). Compaction loses detail. | Prefer `/clear` at ticket boundaries over compaction. Use `/compact keep the plan, the open review findings and the failing tests` only in the middle of one long ticket. The POC reached 432k without compacting; do not rely on auto-compaction to manage cost. |
| **Subagent isolation** | A subagent works in its own context and returns only a summary. It pays its own start-up cost (rules, files it reads). | Use agents for work that reads a lot but returns a little: planning, review, root cause, verbose test runs. Each agent writes detail to `artifacts/<KEY>/` and returns a short summary. Do not spawn an agent for a task the main session can do in a few calls. |
| **Parallel agent execution** | Independent agents can run at the same time; the token cost is the same as running them one after another, only faster. | Run the code and security reviewers in parallel (`/eng-review` does). Never run two agents on overlapping files, and never parallelise for the sake of it: every agent costs about $0.25 to $0.60 on Opus. |
| **Reusable skills** | Only a skill's description (capped at 1,536 characters) is in context until the skill is used. | Procedures live in skills, not in `CLAUDE.md`. Keep descriptions short and specific (our 9 skill descriptions total about 2 KB). |
| **MCP tool efficiency** | MCP tools are deferred by default: only names and server instructions load at start, schemas load when needed (`ENABLE_TOOL_SEARCH`). In the POC the deferred MCP tools were 110k tokens that stayed out of context. | Keep tool search on. Connect only the servers you use (`/mcp` to disable others). Prefer a CLI (`gh`, `git`) where it does the job; ask MCP tools for only the fields you need (for example Jira `responseFields`). |
| **Model selection** | Main model via `/model` or `model` setting; each agent sets `model:` in its frontmatter; `CLAUDE_CODE_SUBAGENT_MODEL` sets a default. | Main session: **Sonnet** (workspace default). Opus for planner, code, security, architecture and bug analysis, where reasoning quality matters most. Sonnet for testing, developer, documentation, release and requirements agents. Do not move a reviewer to a cheaper model without the experiment in §4. |
| **Effort** | `/effort low…max`, `effortLevel` setting, `--effort`, and `effort:` in agent frontmatter. Lower effort means fewer, shorter steps. | Default effort for development. Lower effort is a candidate for re-reviews and documentation; it is not yet set in our agents (see §4). |
| **Avoiding repetitive instructions** | Anything typed again in each prompt is paid again. | Repeated guidance belongs in a rule, skill or template. If you say the same thing to Claude twice, open a PR to add it to the framework. In the POC, reviewers flagged the same test-quality problem on several tickets: the fix is one line in `.claude/rules/testing.md`, not one finding per ticket. |
| **Efficient prompt engineering** | Specific prompts need fewer turns; correcting late costs whole re-runs. | State the ticket key, the project, the file or area, and the expected result. Give a verification target ("`pnpm test` passes, coverage of changed lines ≥ 80%"). Stop and correct early (Esc, `/rewind`) instead of letting a wrong approach run. |
| **Git diff-based code reviews** | A reviewer that reads the diff reads only what changed. | Reviewers start from `git -C repos/<p> diff <base>...HEAD` and read whole files only where the diff needs context. A re-review should read only the fix commits and the findings they address. |
| **Selective test execution** | Full test output fills the context with passing lines. | During a slice run only the affected tests (`npx vitest run <path>`, `vitest related`); run the full suite once before review and PR. Report failures and counts, not full logs. |
| **Long-running sessions** | Context grows with every step; each call re-reads it. | Split at ticket boundaries; split a large ticket into slices with a commit each; keep running state in `artifacts/<KEY>/plan.md` (its Log section), not in the conversation. |

## 3. Recommendations

**Starting a new session**
- Launch from the AIIDF root, `claude`. One ticket per session; name it (`/rename PROJ-123`).
- Do not paste the ticket or the history: `/eng-start PROJ-123 shop` reads Jira and the artifacts. For an existing ticket, `/eng-status` tells Claude where things stand.
- Leave unused MCP servers disconnected.

**Working on large Jira stories**
- If the plan has more than about 5 slices or touches more than one area (web, API, database), split the story in Jira before starting.
- Otherwise: one slice, one commit, one short test run at a time; update the plan's Log after each slice. If the session grows past about 150k, start a fresh one: the state is on disk.

**Handling complex codebases**
- Keep each project's `CLAUDE.md` accurate (commands, layout, conventions) so Claude does not explore to find them.
- Ask for a targeted search ("where is the auth middleware applied") instead of "understand the codebase". Use an exploring agent when the answer needs many files; only its summary enters the main context.
- Write lasting findings into the project's `docs/` or an ADR, so the next session reads one page instead of repeating the analysis.

**Splitting tasks between agents**
- Main session: orchestration, implementation, small reads.
- Agents: planning, reviews, root-cause analysis, verbose runs. Parallel only when independent.
- Give each agent the ticket key, the project and the file paths it needs; it reads the rest from `artifacts/<KEY>/`.

**Reviewing large pull requests**
- Review the diff against the base branch, in parts (by directory or commit) when it is large; the code and security reviewers each produce one report.
- A PR too large to review in one pass is too large: split the ticket.
- Re-reviews check only the fixes and the findings they address.

**Managing context when switching tasks**
- Finish or park the current ticket (state is in `artifacts/<KEY>/state.json`), then `/clear` before the next one. Never mix two tickets in one conversation.
- To return later: `node .claude/hooks/eng-state.mjs switch <KEY>` then `/eng-status`.

**Avoiding repeated analysis**
- The plan, design, reviews and test evidence are files: commands read them instead of redoing the analysis.
- Durable knowledge goes into the project (`docs/`, ADRs, `CLAUDE.md`); recurring mistakes go into rules.

## 4. Experiments to run before changing the defaults
Each needs a comparable ticket measured with `session-metrics.mjs`, and a check that review findings did not get worse.

| Experiment | Expected effect | Risk to watch |
|---|---|---|
| Security reviewer on Sonnet for STANDARD tickets | Security reviews were 14% of the POC cost; Sonnet costs half per token | Missed security findings |
| Re-reviews (fix check only) on Sonnet or at lower effort | Re-reviews were 6.5% of the POC cost | Fix accepted that is incomplete |
| `effort: low` for the documentation and release agents | Fewer steps | Thin documentation |
| Test-quality rule in `testing.md` | Fewer repeat findings and re-review rounds | None expected |
| Fixed `/clear` after each `/eng-pr` | About 11% on an 8-ticket epic | None expected (state is on disk) |

## 5. Measuring
- **In the session:** `/context` (what fills the window) and `/usage` (session cost and plan limits; `/cost` is an alias).
- **After the session:** `node .claude/scripts/session-metrics.mjs` from the AIIDF root reports the latest session: tokens, cost per model, per ticket and per subagent, peak context, cache hit rate and active time. `list` shows recent sessions; pass a session id for an older one. It reads only local transcripts and sends nothing anywhere. Its prices are API list prices.
- Track per sprint: average cost per STANDARD and HIGH ticket, peak main-session context, review rounds per ticket. A rising trend usually means sessions spanning several tickets or a missing rule.

## 6. Checklist
- [ ] One ticket per session; `/clear` after `/eng-pr`.
- [ ] Main session on Sonnet; Opus only in the agents that need it.
- [ ] Specific prompts with key, project, files and a verification target.
- [ ] Search before reading; never read generated files or lockfiles.
- [ ] Targeted tests during a slice; the full suite once before review.
- [ ] Reviews start from the diff; re-reviews check only the fixes.
- [ ] `/context` above about 150k: finish the step and start fresh.
- [ ] Anything said twice goes into a rule, skill or template.
