# {{PROJECT}}: product knowledge

What this product is and how it really works, kept by the `knowledge-keeper` agent. Read it only through `/eng-ask {{PROJECT}} <question>`: a hook keeps this file out of every other Claude session context. Build or refresh it with `/eng-ask {{PROJECT}} build`; `/eng-pr` updates it after every ticket.

Last built: {{DATE or "not yet"}} · Last updated by ticket: {{KEY or "none"}}
Synced: {{UTC time of the last build, update or refresh, e.g. 2026-12-28T10:15Z}}

## Overview
<!-- What the product does, for whom, main user journeys. -->

## Architecture and modules
<!-- Apps and packages, what each owns, how they call each other. Cite paths. -->

## Data model
<!-- Main tables or entities, ownership, RLS rules, migrations folder. -->

## APIs and contracts
<!-- Public endpoints, events, request and error shapes, versioning. -->

## Business rules
<!-- Rules a change must keep (limits, states, calculations), with the file that enforces each. -->

## Conventions and how-tos
<!-- How to add a route, a migration, a page, a test; commands that matter. -->

## Integration test setup
<!-- The project's one integration setup: path (tests/integration/), start and run commands, helpers, the ticket that built it. "none yet" until an AC needs it. -->

## Known issues and pitfalls
<!-- Bugs found and their root cause, traps, flaky areas. Ticket key on each line. -->

## Decisions
<!-- One line per lasting decision with its ADR link. -->

## Change history
<!-- Newest first: date · ticket or epic · one line on what changed in the product. -->
| Date | Ticket | Change |
|---|---|---|
