---
description: Ask how a product works, answered from its knowledge base (product-knowledge/<project>/knowledge.md) by the knowledge-keeper agent; "build" creates or refreshes the knowledge base from the repo's code and docs.
argument-hint: <project> <question | build>
allowed-tools: Read Glob Grep Agent
disable-model-invocation: true
---

# /eng-ask

Arguments: `$ARGUMENTS`

**Purpose:** reach the product knowledge only when someone asks for it. The file stays out of every session's context: a hook blocks you from reading or searching `product-knowledge/`, and only the `knowledge-keeper` agent may open it, in its own context.

## Steps
1. **Parse.** The first word is the project (a folder under `repos/`); the rest is the question, or `build`. If the project is missing or unknown, run `node .claude/hooks/eng-project.mjs list` and ask which one.
2. **build:** delegate to `knowledge-keeper` in BUILD mode with the project, with the Agent tool's `model: "opus"` (a build reads the whole repo and sets the base every later answer relies on). Report the sections it filled and remind the developer to commit `product-knowledge/<project>/knowledge.md` to the AIIDF repository.
3. **A question:** delegate to `knowledge-keeper` in ASK mode with the project and the question, word for word. Show its answer as it returns it. If it says "Not in the knowledge base", offer `/eng-ask <project> build`, or to record the answer the next time `/eng-pr` updates the file.
4. Do not read the file yourself, and do not repeat the whole knowledge base into the conversation: pass on only the answer.
