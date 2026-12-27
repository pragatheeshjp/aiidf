---
description: Ask how a product works, answered from product-knowledge/<project>/knowledge.md by the knowledge-keeper agent; "build" (re)builds it from the code, "refresh" catches up with commits made outside the framework, "check" shows if it is stale.
argument-hint: <project> <question | build | refresh | check>
allowed-tools: Read Glob Grep Agent Bash(node .claude/scripts/knowledge-check.mjs *)
disable-model-invocation: true
---

# /eng-ask

Arguments: `$ARGUMENTS`

**Purpose:** reach the product knowledge only when someone asks for it. The file stays out of every session's context: a hook blocks you from reading or searching `product-knowledge/`, and only the `knowledge-keeper` agent may open it, in its own context.

## Steps
1. **Parse.** The first word is the project (a folder under `repos/`); the rest is the question, or `build`, `refresh` or `check`. If the project is missing or unknown, run `node .claude/hooks/eng-project.mjs list` and ask which one.
2. **build:** delegate to `knowledge-keeper` in BUILD mode with the project, with the Agent tool's `model: "opus"` (a build reads the whole repo and sets the base every later answer relies on). Report the sections it filled and remind the developer to commit `product-knowledge/<project>/knowledge.md` to the AIIDF repository.
2a. **check:** run `node .claude/scripts/knowledge-check.mjs <project>` and show its report (status, commits not recorded, dead references). It prints no knowledge text.
2b. **refresh:** delegate to `knowledge-keeper` in REFRESH mode with the project (Sonnet: it reads only the uncovered commits). Report the sections changed and the new status, and remind the developer to commit the file to the AIIDF repository.
3. **A question:** run `node .claude/scripts/knowledge-check.mjs <project> --summary` first, then delegate to `knowledge-keeper` in ASK mode with the project and the question, word for word. Show its answer as it returns it; when the status is not FRESH, put one line above it: *"The knowledge may be out of date: <summary>. /eng-ask <project> refresh brings it up to date."* If it says "Not in the knowledge base", offer `/eng-ask <project> build`, or to record the answer the next time `/eng-pr` updates the file.
4. Do not read the file yourself, and do not repeat the whole knowledge base into the conversation: pass on only the answer.
