# Product knowledge

One folder per product under `repos/`: `product-knowledge/<project>/knowledge.md`. It holds what the team knows about how that product works (architecture, data, APIs, business rules, pitfalls, decisions, change history), built from the product's code and docs and kept current after every ticket.

- **Read it with** `/eng-ask <project> <question>`. The `knowledge-keeper` agent reads the file in its own context and returns only the answer.
- **Build or refresh it with** `/eng-ask <project> build` (from the repo's code and docs).
- **Kept current by** `/eng-pr`, which has the agent update it after each task, story, epic or bug fix.
- **Not in Claude's context otherwise.** A hook blocks every other read, search or edit of this folder, and `.ignore` keeps it out of code searches, so normal sessions stay small.
- **Shared through git:** changes are committed to the AIIDF repository like any framework change.
- A new project gets its folder from `/eng-project` (from `.claude/templates/knowledge-template.md`).
