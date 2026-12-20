# Product knowledge guide

`product-knowledge/docs/` is the curated, current description of the product that Claude consults before it assumes anything (rule: *knowledge first*, in `engineering-framework/.claude/rules/core-workflow.md`).

## Where it lives
`product-knowledge/` is its **own git repo**, pulled into the (otherwise empty) placeholder folder of the AIIDF workspace and never committed to AIIDF. Setup commands: `engineering-framework/SETUP.md` step 2. A new knowledge repo is seeded from `engineering-framework/tools/product-knowledge-starter/` (the folder layout below, with a README per area).

## Layout
| Folder | Holds |
|---|---|
| `architecture/` | cross-module architecture, call chains, traceability matrices |
| `contracts/` | API contracts per module |
| `databases/` | schema documentation per module |
| `journeys/` | end-to-end user journeys |
| `operations/` | error catalogues, playbooks, observability |
| `services/` | per-service/project documentation, **including project-specific instructions for Claude** (`CLAUDE.md` files inside `repos/*` are not loaded) |
| `ui/` | screen documentation and screenshots |

## Writing rules
- One topic per file, short, with links to neighbours rather than copies.
- Start each file with an *Owner* and *Last verified* date; stale facts are worse than missing ones.
- Describe what is true in the code/system now, and cite where to verify (repo path, endpoint, table).
- No secrets, no production data, no personal data.
- Raw material stays in `source-material/`; only curated results go here.

## Keeping it current
- A change that alters behaviour, a contract or a schema updates the matching doc in the same PR cycle.
- Review a doc whose *Last verified* date is older than 6 months before relying on it.
- Planned: validation scripts in `engineering-framework/.claude/validation/` to flag missing owners, stale dates and broken links.

## Building it the first time
Use `KNOWLEDGE-BOOTSTRAP-PROMPT.md`.
