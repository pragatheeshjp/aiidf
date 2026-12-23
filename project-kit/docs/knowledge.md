# Project knowledge

What the team has learned about this product that the code does not say. Claude reads this before planning; `/eng-pr` proposes 0–3 lines per ticket and they are reviewed in the same pull request. Keep it under about 150 lines: when a section grows, move it to its own page under `docs/` and leave a link here.

Each entry: one or two lines, the ticket key, and a link to the file, ADR or PR that shows it.

## Glossary
<!-- Domain terms and what they mean in this codebase. Example:
- **Settlement** — the nightly batch that moves captured payments to payouts (`apps/api/src/settlement/`). SMD-12 -->

## How it works
<!-- Facts that take time to find: data flow, where a feature really lives, which service owns what. -->

## Pitfalls
<!-- Things that broke or surprised us, and what to do instead. Example:
- Supabase RLS tests must run as the `authenticated` role, not `postgres`, or they pass when they should fail. SMD-31 -->

## Decisions
<!-- One line per lasting decision, linking to its ADR in docs/adr/. -->
